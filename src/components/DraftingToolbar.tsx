import React, { useState, useEffect, useRef, useMemo } from "react";
import { useGridState } from "../store/useGridState";
import { ChartDisplayMode } from "../types/gann";
import { useActiveModuleTools } from "../ModuleRegistry";
import { GridBridge } from "../core-bridge/GridBridge";
import { DataDisplayCoordinator } from "../modules/data-display/DataDisplayCoordinator";
import { DisplayTimeframe } from "../modules/data-display/DisplayTypes";
import {
  TimeframeRegistry,
  useIntradayIntervals,
  formatIntervalDisplayLabel,
} from "../modules/data-display/TimeframeRegistry";
import { ScalingPopover } from "./ScalingPopover";
import { computeHarmonicResistanceStep } from "../modules/autoscale-v2/HarmonicBaseResistanceEngine";
import { TimeByDegreesPopover } from "../modules/time-by-degrees";
import {
  IMPORTANT_DATE_COLORS,
  ImportantDateCategory,
  XAxisTimeMode,
  MonthlyImportantMode,
  GANN_12_MONTH_CHANGE_TABLE,
  computeImportantDateMarkers,
  computeTimeCycleTableSummary,
  formatShortDate,
  sanitizeIsoAnchorDate,
} from "../modules/time-cycles";
import {
  OverlaySheetRegistry,
  DEFAULT_PERMANENT_SIZES,
  TransparentSheetPopover,
} from "../modules/transparent-overlay";
import {
  MenuBarController,
  MenuBarUISupport,
  useMenuBarLayout,
  LINE_TOOL_MENU_ITEMS,
  useMenuLabels,
  QuickRenameDialog,
  QuickRenameTarget,
  RenameMenuManagerModal,
  MenuLabelDefinition,
} from "../modules/menu-bar";
import {
  MeasurementScaleMode,
  isLineVisibleOnTimeframe,
  safeNonNeg,
  formatInrPrice,
  formatCoordDateTime,
  formatAnchorCoordinate,
  formatTrendlineSpan,
} from "../modules/line-tools";
import { resolveAngleDisplayCol } from "../modules/custom-angles";
import { SeedPopover, isSeedVisibleOnTimeframe } from "../modules/manual-seeds";

const LineDrawingsPopoverList: React.FC<{
  selectedLineId: string | null;
  measurementScaleMode: MeasurementScaleMode;
}> = ({ selectedLineId, measurementScaleMode }) => {
  const lineDrawings = useGridState((s) => s.lineDrawings);
  const candles = useGridState((s) => s.candles);
  const timePerUnit = useGridState((s) => s.timePerUnit);
  const activeTf = timePerUnit || "1D";
  const visibleLines = lineDrawings.filter((ln) => isLineVisibleOnTimeframe(ln, activeTf));
  if (visibleLines.length === 0) return null;
  return (
    <div
      style={{
        maxHeight: "136px",
        overflowY: "auto",
        display: "flex",
        flexDirection: "column",
        gap: "3px",
      }}
    >
      {visibleLines.map((ln, idx) => {
        const isSel = ln.id === selectedLineId;
        const icon =
          ln.type === "HORIZONTAL"
            ? "─"
            : ln.type === "VERTICAL"
            ? "│"
            : ln.type === "RAY"
            ? "↗"
            : ln.type === "EXTENDED"
            ? "⤢"
            : "╱";
        const name =
          ln.type === "HORIZONTAL"
            ? "Horizontal"
            : ln.type === "VERTICAL"
            ? "Vertical"
            : ln.type === "RAY"
            ? "Ray"
            : ln.type === "EXTENDED"
            ? "Extended"
            : "Trendline";
        const resolveCol = (dateStr: string | undefined, fallbackCol: number): number =>
          candles.length > 0 && dateStr
            ? safeNonNeg(resolveAngleDisplayCol(dateStr, safeNonNeg(fallbackCol), candles, activeTf))
            : safeNonNeg(fallbackCol);
        const sCol = resolveCol(ln.startDate, ln.startCol);
        const eCol = resolveCol(ln.endDate, ln.endCol);
        let coordSummary = "";
        if (ln.type === "HORIZONTAL") {
          coordSummary = formatInrPrice(ln.startPrice);
        } else if (ln.type === "VERTICAL") {
          coordSummary = formatCoordDateTime(ln.startDate, sCol, candles, activeTf);
        } else {
          const lineMode = ln.measurementMode ?? measurementScaleMode;
          const sCoord = formatAnchorCoordinate(
            ln.startDate,
            sCol,
            ln.startPrice,
            candles,
            activeTf,
            lineMode
          );
          const eCoord = formatAnchorCoordinate(
            ln.endDate,
            eCol,
            ln.endPrice,
            candles,
            activeTf,
            lineMode
          );
          const span = formatTrendlineSpan(
            sCol,
            ln.startPrice,
            eCol,
            ln.endPrice,
            activeTf,
            lineMode
          );
          coordSummary = `${sCoord} → ${eCoord} · ${span}`;
        }
        return (
          <div
            key={ln.id}
            role="button"
            tabIndex={0}
            aria-pressed={isSel}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                useGridState.getState().setSelectedLineId(isSel ? null : ln.id);
              }
            }}
            onClick={() => useGridState.getState().setSelectedLineId(isSel ? null : ln.id)}
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: "4px",
              padding: "3px 5px",
              borderRadius: "3px",
              fontSize: "8.5px",
              backgroundColor: isSel ? "#EEF2FF" : "#FFFFFF",
              border: `1px solid ${isSel ? ln.color : "rgba(15, 118, 110, 0.22)"}`,
              cursor: "pointer",
            }}
            title="Click to select/highlight on chart"
          >
            <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
              <span style={{ color: "#1E2A24", fontWeight: isSel ? "bold" : "normal" }}>
                <span style={{ color: ln.color, fontWeight: "bold", marginRight: "4px" }}>{icon}</span>
                {name} #{idx + 1}
                {ln.type !== "HORIZONTAL" && ln.type !== "VERTICAL" && (
                  <span
                    title="Measurement scale captured for this line"
                    style={{
                      marginLeft: "5px",
                      fontSize: "7.5px",
                      fontWeight: "bold",
                      color: "#0F766E",
                      padding: "0 3px",
                      borderRadius: "3px",
                      backgroundColor: "rgba(15, 118, 110, 0.12)",
                    }}
                  >
                    {(ln.measurementMode ?? measurementScaleMode) === "PRICE"
                      ? "₹"
                      : (ln.measurementMode ?? measurementScaleMode) === "TIME"
                      ? "⏱"
                      : "₹+⏱"}
                  </span>
                )}
              </span>
              <span
                style={{
                  color: "#475569",
                  fontSize: "8px",
                  lineHeight: 1.25,
                  wordBreak: "break-word",
                }}
              >
                {coordSummary}
              </span>
            </div>
            <button
              type="button"
              aria-label={`Delete ${name} #${idx + 1}`}
              onClick={(e) => {
                e.stopPropagation();
                useGridState.getState().deleteLineDrawing(ln.id);
                MenuBarController.showToast(`🗑 Removed ${name} #${idx + 1}`);
              }}
              title={`Delete ${name} #${idx + 1} (undoable with Ctrl+Z)`}
              style={{
                border: "none",
                background: "transparent",
                color: "#DC2626",
                cursor: "pointer",
                fontWeight: "bold",
                fontSize: "9.5px",
                padding: "0 4px",
              }}
            >
              ✕
            </button>
          </div>
        );
      })}
    </div>
  );
};

const TimeCycleMasterTableSection: React.FC<{
  activeSymbol: string;
  xAxisTimeMode: XAxisTimeMode;
  activeTimeCyclesCount: number;
  onSwitchToCalendar: () => void;
  buttonStyle: React.CSSProperties;
  getLabel: (key: string, fallback?: string) => string;
  onRenameContext: (
    key: string,
    fallbackDefault?: string,
    contextTitle?: string
  ) => (e: React.MouseEvent) => void;
}> = ({
  activeSymbol,
  xAxisTimeMode,
  activeTimeCyclesCount,
  onSwitchToCalendar,
  buttonStyle,
  getLabel,
  onRenameContext,
}) => {
  const candles = useGridState((s) => s.candles);
  const lowestSeed = useGridState((s) => s.lowestSeed);
  const highestSeed = useGridState((s) => s.highestSeed);
  const tieredSeeds = useGridState((s) => s.tieredSeeds);
  const timePerUnit = useGridState((s) => s.timePerUnit);
  const importantDateToggles = useGridState((s) => s.importantDateToggles);
  const toggleImportantDateCategory = useGridState((s) => s.toggleImportantDateCategory);
  const circleDegreeAnchorDate = useGridState((s) => s.circleDegreeAnchorDate);
  const setCircleDegreeAnchorDate = useGridState((s) => s.setCircleDegreeAnchorDate);
  const [circleAnchorDraft, setCircleAnchorDraft] = useState<string>(circleDegreeAnchorDate || "");
  const [circleAnchorError, setCircleAnchorError] = useState<string | null>(null);

  useEffect(() => {
    setCircleAnchorDraft(circleDegreeAnchorDate || "");
    setCircleAnchorError(null);
  }, [circleDegreeAnchorDate, activeSymbol]);

  const visibleActiveSeeds = useMemo(
    () =>
      tieredSeeds.filter(
        (sd) => sd.active && sd.date && isSeedVisibleOnTimeframe(sd, timePerUnit || "1D")
      ),
    [tieredSeeds, timePerUnit]
  );

  const timeCycleSummary = useMemo(() => {
    if (candles.length === 0) {
      return computeTimeCycleTableSummary([]);
    }
    const markers = computeImportantDateMarkers({
      candles,
      lowestSeed,
      highestSeed,
      tieredSeeds,
      toggles: {
        SEASONAL: true,
        ANNIVERSARY: true,
        LONG_DURATION: true,
      },
      timePerUnit,
      activeSymbol,
      circleDegreeAnchorDate,
    });
    return computeTimeCycleTableSummary(markers);
  }, [candles, lowestSeed, highestSeed, tieredSeeds, timePerUnit, activeSymbol, circleDegreeAnchorDate]);

  return (
    <>
      {xAxisTimeMode === "T_PLUS_ONLY" && activeTimeCyclesCount > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "6px",
            padding: "4px 6px",
            backgroundColor: "#FFFBEB",
            border: "1px solid rgba(217, 119, 6, 0.35)",
            borderRadius: "4px",
            fontSize: "8.5px",
            color: "#92400E",
          }}
        >
          <span>X-axis date pills hidden in T+no Only</span>
          <button
            type="button"
            onClick={onSwitchToCalendar}
            style={{
              border: "1px solid #047857",
              backgroundColor: "#ECFDF5",
              color: "#047857",
              borderRadius: "3px",
              padding: "1px 5px",
              fontSize: "8px",
              fontWeight: "bold",
              cursor: "pointer",
              whiteSpace: "nowrap",
              fontFamily: "'Courier New', Courier, monospace",
            }}
          >
            Switch to Calendar
          </button>
        </div>
      )}

      <div
        onContextMenu={onRenameContext("cycles.sec.MASTER_TABLE", "TIME-CYCLE MASTER TABLE", "Time-Cycle Master Table Header")}
        title="Right-click to rename"
        style={{
          fontSize: "9.5px",
          fontWeight: "bold",
          color: "#4A7866",
          borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
          paddingBottom: "3px",
          marginTop: "3px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span>{getLabel("cycles.sec.MASTER_TABLE", "TIME-CYCLE MASTER TABLE")}</span>
        <span
          style={{ fontSize: "8.5px", fontWeight: "normal", color: "#546E7A" }}
          title={
            visibleActiveSeeds.length > 0
              ? `Anchored to ${visibleActiveSeeds.length} active 3-Tier seed(s): ${visibleActiveSeeds.map((sd) => sd.date).join(", ")}`
              : lowestSeed || highestSeed
              ? "Anchored to manual seed"
              : "No active manual seed — anchored to chart origin bar"
          }
        >
          {visibleActiveSeeds.length > 0
            ? `Manual Seed (${visibleActiveSeeds.length})`
            : lowestSeed || highestSeed
            ? "Manual Seed"
            : "Origin Base"}
        </span>
      </div>
      {(
        ["SEASONAL", "LONG_DURATION", "ANNIVERSARY"] as ImportantDateCategory[]
      ).map((cat) => {
        const info = IMPORTANT_DATE_COLORS[cat];
        const isOn = importantDateToggles[cat];
        const summary = timeCycleSummary[cat];
        const matchCount = summary?.count ?? 0;
        const nextDateStr = summary?.nextDate || "—";
        const catKey = `cycles.cat.${cat}`;
        const applyUserCircleDate = () => {
          const trimmed = circleAnchorDraft.trim();
          if (!trimmed) {
            setCircleAnchorError(null);
            if (circleDegreeAnchorDate) {
              setCircleDegreeAnchorDate(null);
            }
            return;
          }
          const clean = sanitizeIsoAnchorDate(trimmed);
          if (!clean) {
            setCircleAnchorError("Use valid YYYY-MM-DD");
            return;
          }
          setCircleAnchorError(null);
          setCircleDegreeAnchorDate(clean);
        };
        return (
          <React.Fragment key={cat}>
            <button
              type="button"
              aria-pressed={isOn}
              onClick={() => toggleImportantDateCategory(cat)}
              onContextMenu={onRenameContext(catKey, info.label, `Time-Cycle Layer: ${info.label}`)}
              title={`${info.desc} (Right-click to rename)`}
              style={{
                ...buttonStyle,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "6px",
                width: "100%",
                padding: "5px 8px",
                backgroundColor: isOn ? `${info.color}16` : "#FFFFFF",
                borderColor: isOn ? info.color : "rgba(74, 120, 102, 0.30)",
                color: isOn ? info.color : "#555",
                fontWeight: isOn ? "bold" : "normal",
                fontSize: "9.5px",
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0, overflow: "hidden" }}>
                <span
                  style={{
                    width: "8px",
                    height: "8px",
                    borderRadius: "50%",
                    backgroundColor: info.color,
                    display: "inline-block",
                    flexShrink: 0,
                  }}
                />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {getLabel(catKey, info.label)}
                </span>
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: "5px", flexShrink: 0, whiteSpace: "nowrap" }}>
                <span style={{ fontSize: "8.5px", opacity: 0.78 }}>{nextDateStr} · ({matchCount})</span>
                <span>{isOn ? "✓ ON" : "OFF"}</span>
              </span>
            </button>
            {cat === "LONG_DURATION" && (
              <div
                style={{
                  marginTop: "-2px",
                  marginBottom: "2px",
                  padding: "4px 6px",
                  backgroundColor: circleDegreeAnchorDate ? "#F5F3FF" : "#FAF9F5",
                  border: `1px solid ${circleDegreeAnchorDate ? "rgba(124, 58, 237, 0.45)" : "rgba(124, 58, 237, 0.22)"}`,
                  borderRadius: "4px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "3px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "4px",
                    fontSize: "8px",
                    color: "#5B21B6",
                  }}
                >
                  <span style={{ fontWeight: "bold" }}>User-Defined Date</span>
                  <span style={{ opacity: 0.85 }}>
                    {circleDegreeAnchorDate
                      ? `Anchor: ${formatShortDate(circleDegreeAnchorDate)} (U)`
                      : "Auto: Seed / Origin"}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                  <input
                    type="date"
                    value={circleAnchorDraft}
                    onChange={(e) => {
                      setCircleAnchorDraft(e.target.value);
                      if (circleAnchorError) setCircleAnchorError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        applyUserCircleDate();
                      }
                    }}
                    title="Pick or type a custom anchor date (YYYY-MM-DD) for Circle Degree Dates"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      padding: "2px 4px",
                      fontSize: "8.5px",
                      fontFamily: "'Courier New', Courier, monospace",
                      border: "1px solid rgba(124, 58, 237, 0.40)",
                      borderRadius: "3px",
                      backgroundColor: "#FFFFFF",
                      color: "#2C3E35",
                    }}
                  />
                  <button
                    type="button"
                    onClick={applyUserCircleDate}
                    style={{
                      ...buttonStyle,
                      padding: "2px 6px",
                      fontSize: "8.5px",
                      fontWeight: "bold",
                      backgroundColor: "#7C3AED",
                      borderColor: "#6D28D9",
                      color: "#FFFFFF",
                    }}
                    title="Project repeating 360° Circle Degree Dates from this date"
                  >
                    Apply
                  </button>
                  {circleDegreeAnchorDate && (
                    <button
                      type="button"
                      onClick={() => {
                        setCircleAnchorDraft("");
                        setCircleAnchorError(null);
                        setCircleDegreeAnchorDate(null);
                      }}
                      style={{
                        ...buttonStyle,
                        padding: "2px 5px",
                        fontSize: "8.5px",
                        backgroundColor: "#FFFFFF",
                        borderColor: "rgba(124, 58, 237, 0.40)",
                        color: "#5B21B6",
                      }}
                      title="Clear user-defined date and return to automatic Seed / Origin anchor"
                    >
                      Auto
                    </button>
                  )}
                </div>
                {circleAnchorError && (
                  <div style={{ fontSize: "8px", color: "#B91C1C" }}>{circleAnchorError}</div>
                )}
              </div>
            )}
          </React.Fragment>
        );
      })}
    </>
  );
};

interface MonthlyTimePeriodZoneSectionProps {
  activeSymbol: string;
  timePerUnit: string;
  buttonStyle: React.CSSProperties;
  getLabel: (key: string, fallback: string) => string;
  onRenameContext: (
    key: string,
    defaultLabel: string,
    description: string
  ) => (e: React.MouseEvent) => void;
}

/**
 * Isolated child component for Monthly Time Period Zone (1D) — keeps draft input & 12-Mo Ref
 * local so keystrokes/toggles never re-render the top-level DraftingToolbar (P1-17, P2-10, P2-11).
 */
const MonthlyTimePeriodZoneSection: React.FC<MonthlyTimePeriodZoneSectionProps> = ({
  activeSymbol,
  timePerUnit,
  buttonStyle,
  getLabel,
  onRenameContext,
}) => {
  const monthlyImportantLookbackMonths = useGridState((s) => s.monthlyImportantLookbackMonths);
  const monthlyZoneToggles = useGridState((s) => s.monthlyZoneToggles);
  const setMonthlyImportantLookbackMonths = useGridState((s) => s.setMonthlyImportantLookbackMonths);
  const toggleMonthlyZoneMode = useGridState((s) => s.toggleMonthlyZoneMode);
  const [monthlyLookbackDraft, setMonthlyLookbackDraft] = useState<string>(
    String(monthlyImportantLookbackMonths)
  );
  const [show12MoRefTable, setShow12MoRefTable] = useState(false);

  useEffect(() => {
    setMonthlyLookbackDraft(String(monthlyImportantLookbackMonths));
  }, [monthlyImportantLookbackMonths, activeSymbol]);

  const activeMonthlyZoneCount = Object.values(monthlyZoneToggles).filter(Boolean).length;

  const commitMonthlyLookback = () => {
    const trimmed = monthlyLookbackDraft.trim();
    if (!trimmed) {
      setMonthlyLookbackDraft(String(monthlyImportantLookbackMonths));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setMonthlyLookbackDraft(String(monthlyImportantLookbackMonths));
      return;
    }
    const clamped = Math.max(0, Math.min(120, Math.round(parsed)));
    setMonthlyLookbackDraft(String(clamped));
    if (clamped !== monthlyImportantLookbackMonths) {
      setMonthlyImportantLookbackMonths(clamped);
    }
  };

  return (
    <div
      style={{
        marginTop: "3px",
        paddingTop: "5px",
        borderTop: "1px solid rgba(217, 119, 6, 0.25)",
        display: "flex",
        flexDirection: "column",
        gap: "4px",
      }}
    >
      <div
        onContextMenu={onRenameContext("cycles.sec.MONTHLY_IMPORTANT", "MONTHLY TIME PERIOD ZONE (1D)", "Monthly Time Period Zone Header")}
        title="Right-click to rename"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: "8.5px",
          fontWeight: "bold",
          color: "#B45309",
        }}
      >
        <span>{getLabel("cycles.sec.MONTHLY_IMPORTANT", "MONTHLY TIME PERIOD ZONE (1D)")}</span>
        <span style={{ fontWeight: "normal", opacity: 0.85 }}>
          {timePerUnit === "1D" ? "Shaded · +1 Yr" : "1D Chart Only"}
        </span>
      </div>

      {/* Three Dedicated Independent Push Buttons (1D Chart Only) */}
      <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
        {(
          [
            {
              id: "CORE_10" as MonthlyImportantMode,
              key: "cycles.monthly.CORE_10",
              label: "Core 10 Seasonal",
              sub: "Jan 5–6 … Dec 21",
              color: "#047857",
              bgOn: "#ECFDF5",
              tip: "Gann's 10 Core Seasonal Turning Windows (Jan 5–6, Feb 5, Mar 21, May 6, Jun 21, Jul 7, Aug 8, Sep 23, Nov 8, Dec 21) — shaded on 1D chart",
            },
            {
              id: "FIXED_MONTHLY" as MonthlyImportantMode,
              key: "cycles.monthly.FIXED_MONTHLY",
              label: "Monthly 1–15–EOM",
              sub: "1–3 · 14–16 · 28–EOM",
              color: "#D97706",
              bgOn: "#FEF3C7",
              tip: "Classic Monthly Important Days (1st–3rd, 14th–16th, 28th–End of Month) — shaded on 1D chart",
            },
            {
              id: "FULL_12_MONTH" as MonthlyImportantMode,
              key: "cycles.monthly.FULL_12_MONTH",
              label: "Complete 12-Mo Table",
              sub: "24 Windows Jan–Dec",
              color: "#4F46E5",
              bgOn: "#EEF2FF",
              tip: "Complete 12-Month Gann Seasonal Periods of Change (all 24 monthly turning windows Jan–Dec) — shaded on 1D chart",
            },
          ]
        ).map((btn) => {
          const isOn = Boolean(monthlyZoneToggles[btn.id]);
          return (
            <button
              key={btn.id}
              type="button"
              aria-pressed={isOn}
              onClick={() => toggleMonthlyZoneMode(btn.id)}
              onContextMenu={onRenameContext(btn.key, btn.label, `Monthly Zone Button: ${btn.label}`)}
              title={`${btn.tip} (Right-click to rename)`}
              style={{
                ...buttonStyle,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "6px",
                width: "100%",
                padding: "4px 7px",
                fontSize: "9px",
                backgroundColor: isOn ? btn.bgOn : "#FFFFFF",
                borderColor: isOn ? btn.color : "rgba(74, 120, 102, 0.30)",
                color: isOn ? btn.color : "#374151",
                fontWeight: isOn ? "bold" : "normal",
                boxShadow: isOn ? `inset 0 0 0 1px ${btn.color}33` : "none",
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: "5px", minWidth: 0, overflow: "hidden" }}>
                <span
                  style={{
                    width: "7px",
                    height: "7px",
                    borderRadius: "50%",
                    backgroundColor: btn.color,
                    flexShrink: 0,
                  }}
                />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {getLabel(btn.key, btn.label)}
                </span>
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: "5px", flexShrink: 0, whiteSpace: "nowrap" }}>
                <span style={{ fontSize: "7.5px", opacity: 0.78 }}>{btn.sub}</span>
                <span>{isOn ? "✓ ON" : "OFF"}</span>
              </span>
            </button>
          );
        })}
      </div>

      {timePerUnit !== "1D" && activeMonthlyZoneCount > 0 && (
        <div style={{ fontSize: "8px", color: "#B45309", opacity: 0.9 }}>
          Active on 1D chart only (current: {timePerUnit})
        </div>
      )}

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "4px",
          fontSize: "8px",
          color: "#78350F",
        }}
      >
        <span style={{ fontWeight: "bold" }}>Look-Back (Mo):</span>
        <div style={{ display: "flex", alignItems: "center", gap: "3px" }}>
          {[
            { label: "0M", val: 0 },
            { label: "3M", val: 3 },
            { label: "6M", val: 6 },
            { label: "1Y", val: 12 },
            { label: "2Y", val: 24 },
          ].map((preset) => {
            const active = monthlyImportantLookbackMonths === preset.val;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => setMonthlyImportantLookbackMonths(preset.val)}
                title={
                  preset.val === 0
                    ? "0 months look-back (Upcoming +1 Year only)"
                    : `Look back ${preset.val} months + 1 Year upcoming`
                }
                style={{
                  ...buttonStyle,
                  padding: "1px 4px",
                  fontSize: "8px",
                  backgroundColor: active ? "#D97706" : "#FFFFFF",
                  borderColor: active ? "#B45309" : "rgba(217, 119, 6, 0.35)",
                  color: active ? "#FFFFFF" : "#78350F",
                  fontWeight: active ? "bold" : "normal",
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
        <input
          type="number"
          min={0}
          max={120}
          step={1}
          value={monthlyLookbackDraft}
          onChange={(e) => setMonthlyLookbackDraft(e.target.value)}
          onBlur={commitMonthlyLookback}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitMonthlyLookback();
            }
          }}
          title="Custom look-back period in months (0 = Upcoming only, up to 120 months)"
          style={{
            width: "50px",
            padding: "2px 4px",
            fontSize: "8.5px",
            fontFamily: "'Courier New', Courier, monospace",
            border: "1px solid rgba(217, 119, 6, 0.45)",
            borderRadius: "3px",
            backgroundColor: "#FFFFFF",
            color: "#2C3E35",
          }}
        />
        <button
          type="button"
          onClick={commitMonthlyLookback}
          style={{
            ...buttonStyle,
            padding: "2px 5px",
            fontSize: "8px",
            fontWeight: "bold",
            backgroundColor: "#FEF3C7",
            borderColor: "#D97706",
            color: "#92400E",
          }}
        >
          Set Mo
        </button>
        <button
          type="button"
          onClick={() => setShow12MoRefTable((v) => !v)}
          title="Expand or hide the Complete 12-Month Gann Change Table reference"
          style={{
            ...buttonStyle,
            padding: "2px 5px",
            fontSize: "8px",
            backgroundColor: show12MoRefTable ? "#ECFDF5" : "#FFFFFF",
            borderColor: show12MoRefTable ? "#047857" : "rgba(217, 119, 6, 0.35)",
            color: show12MoRefTable ? "#065F46" : "#78350F",
            fontWeight: show12MoRefTable ? "bold" : "normal",
          }}
        >
          {show12MoRefTable ? "Hide Table" : "12-Mo Ref"}
        </button>
        <span
          style={{
            marginLeft: "auto",
            fontSize: "8px",
            color: "#92400E",
            fontWeight: "bold",
            whiteSpace: "nowrap",
          }}
        >
          +1 Yr
        </span>
      </div>

      {show12MoRefTable && (
        <div
          style={{
            marginTop: "2px",
            maxHeight: "132px",
            overflowY: "auto",
            backgroundColor: "#FAF9F5",
            border: "1px solid rgba(217, 119, 6, 0.30)",
            borderRadius: "4px",
            padding: "4px 6px",
            display: "flex",
            flexDirection: "column",
            gap: "2px",
            fontSize: "8px",
            fontFamily: "'Courier New', Courier, monospace",
          }}
        >
          {GANN_12_MONTH_CHANGE_TABLE.map((row) => (
            <div
              key={row.month}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "6px",
                borderBottom: "1px dashed rgba(217, 119, 6, 0.16)",
                paddingBottom: "1px",
              }}
            >
              <span
                style={{
                  fontWeight: "bold",
                  color: row.priority === "MAJOR" ? "#047857" : "#92400E",
                  minWidth: "26px",
                }}
              >
                {row.monthName}
              </span>
              <span style={{ color: "#2C3E35", flex: 1 }}>
                {row.windows.map((w) => w.shortLabel).join("  |  ")}
              </span>
              <span
                title={row.priority === "MAJOR" ? "Major Seasonal Cardinal Month" : "Secondary Seasonal Month"}
                style={{
                  fontSize: "7.5px",
                  color: row.priority === "MAJOR" ? "#047857" : "#B45309",
                  opacity: 0.85,
                }}
              >
                {row.priority === "MAJOR" ? "★" : "•"}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface DraftingToolbarProps {
  onOpenVaultBackup?: () => void;
  onToggleZenMode?: () => void;
  isBarCollapsed?: boolean;
  onSetBarCollapsed?: (collapsed: boolean) => void;
}

export const DraftingToolbar: React.FC<DraftingToolbarProps> = ({
  onOpenVaultBackup,
  onToggleZenMode,
  isBarCollapsed: controlledCollapsed,
  onSetBarCollapsed,
}) => {
  // Granular Isolated Zustand Selectors (DELTA-P0-02 Remediation)
  const zoomAt = useGridState((s) => s.zoomAt);
  const jumpToLatest = useGridState((s) => s.jumpToLatest);
  const chartMode = useGridState((s) => s.chartMode);
  const setChartMode = useGridState((s) => s.setChartMode);
  const showSwingVisualizer = useGridState((s) => s.showSwingVisualizer);
  const showMechanicalTrend1D = useGridState((s) => s.showMechanicalTrend1D);
  const setShowMechanicalTrend1D = useGridState((s) => s.setShowMechanicalTrend1D);
  const showMechanicalTrend2D = useGridState((s) => s.showMechanicalTrend2D);
  const setShowMechanicalTrend2D = useGridState((s) => s.setShowMechanicalTrend2D);
  const showMechanicalTrend3D = useGridState((s) => s.showMechanicalTrend3D);
  const setShowMechanicalTrend3D = useGridState((s) => s.setShowMechanicalTrend3D);
  const showSwingBalanceLabels = useGridState((s) => s.showSwingBalanceLabels);
  const setShowSwingBalanceLabels = useGridState((s) => s.setShowSwingBalanceLabels);
  const swingBalanceDisplayMode = useGridState((s) => s.swingBalanceDisplayMode);
  const setSwingBalanceDisplayMode = useGridState((s) => s.setSwingBalanceDisplayMode);
  const showHarmonicResistance = useGridState((s) => s.showHarmonicResistance);
  const harmonicResistanceConfig = useGridState((s) => s.harmonicResistanceConfig);
  const isHarmonicResistancePickArmed = useGridState((s) => s.isHarmonicResistancePickArmed);
  const setHarmonicResistanceConfig = useGridState((s) => s.setHarmonicResistanceConfig);
  const setHarmonicResistancePickArmed = useGridState((s) => s.setHarmonicResistancePickArmed);
  const [hrAnchorDraft, setHrAnchorDraft] = useState<string>("");
  useEffect(() => {
    setHrAnchorDraft(
      harmonicResistanceConfig.anchorPrice !== null && Number.isFinite(harmonicResistanceConfig.anchorPrice)
        ? String(harmonicResistanceConfig.anchorPrice)
        : ""
    );
  }, [harmonicResistanceConfig.anchorPrice]);
  const showTopAxis = useGridState((s) => s.showTopAxis);
  const showBottomAxis = useGridState((s) => s.showBottomAxis);
  const showLeftAxis = useGridState((s) => s.showLeftAxis);
  const showRightAxis = useGridState((s) => s.showRightAxis);
  const isAxisTransparent = useGridState((s) => s.isAxisTransparent);
  const showCrosshair = useGridState((s) => s.showCrosshair);
  const toggleTopAxis = useGridState((s) => s.toggleTopAxis);
  const toggleBottomAxis = useGridState((s) => s.toggleBottomAxis);
  const toggleLeftAxis = useGridState((s) => s.toggleLeftAxis);
  const toggleRightAxis = useGridState((s) => s.toggleRightAxis);
  const toggleAxisTransparency = useGridState((s) => s.toggleAxisTransparency);
  const toggleCrosshair = useGridState((s) => s.toggleCrosshair);
  const clearAllData = useGridState((s) => s.clearAllData);
  const tieredSeedsCount = useGridState((s) => s.tieredSeeds.length);
  const isTieredSeedPickArmed = useGridState((s) => Boolean(s.activeTieredSeedPick));
  const setActiveSymbolInStore = useGridState((s) => s.setActiveSymbol);
  const hydrateTieredSeedsFromDisk = useGridState((s) => s.hydrateTieredSeedsFromDisk);
  const undoStack = useGridState((s) => s.undoStack);
  const redoStack = useGridState((s) => s.redoStack);
  const hasCandles = useGridState((s) => s.candles.length > 0);
  const autoFitY = useGridState((s) => s.autoFitY);
  const pricePerUnit = useGridState((s) => s.pricePerUnit);
  const customScaleLocked = useGridState((s) => s.customScaleLocked);
  const scaleLockMode = useGridState((s) => s.scaleLockMode);
  const isAnglePanelOpen = useGridState((s) => s.isAnglePanelOpen);
  const setAnglePanelOpen = useGridState((s) => s.setAnglePanelOpen);
  const activeToolbarPanel = useGridState((s) => s.activeToolbarPanel);
  const closeAllToolbarPanels = useGridState((s) => s.closeAllToolbarPanels);
  const isAngleDrawMode = useGridState((s) => s.isAngleDrawMode);
  const customAnglesCount = useGridState((s) => s.customAngles.length);
  const xAxisTimeMode = useGridState((s) => s.xAxisTimeMode);
  const setXAxisTimeMode = useGridState((s) => s.setXAxisTimeMode);
  const importantDateToggles = useGridState((s) => s.importantDateToggles);
  const monthlyZoneToggles = useGridState((s) => s.monthlyZoneToggles);
  const timePerUnit = useGridState((s) => s.timePerUnit);
  const isTransparentOverlayEnabled = useGridState((s) => s.transparentOverlay.enabled);
  const isMaster360Enabled = useGridState((s) => s.master360Circle.enabled);
  const lineDrawingsCount = useGridState((s) =>
    s.lineDrawings.filter((l) => isLineVisibleOnTimeframe(l, s.timePerUnit || "1D")).length
  );
  const activeLineTool = useGridState((s) => s.activeLineTool);
  const selectedLineId = useGridState((s) => s.selectedLineId);
  const measurementScaleMode = useGridState((s) => s.measurementScaleMode);

  const [customTfInput, setCustomTfInput] = useState("");
  const [customTfError, setCustomTfError] = useState<string | null>(null);
  const {
    intervals: intradayIntervals,
    hasHiddenPresets: hasHiddenIntradayPresets,
    isCustomInterval,
  } = useIntradayIntervals();
  type DropdownMenuKey = "NONE" | "TIMEFRAME" | "TOOLS" | "LINES" | "OVERLAYS" | "SHEETS" | "TIME_CYCLES" | "TIME_BY_DEGREES" | "SCALING";
  const timeByDegreesEnabled = useGridState((s) => s.timeByDegrees.enabled);
  const isSeedModalOpen = activeToolbarPanel === "SEEDS";
  const openMenu: DropdownMenuKey =
    activeToolbarPanel === "TIMEFRAME" ||
    activeToolbarPanel === "TOOLS" ||
    activeToolbarPanel === "LINES" ||
    activeToolbarPanel === "OVERLAYS" ||
    activeToolbarPanel === "SHEETS" ||
    activeToolbarPanel === "TIME_CYCLES" ||
    activeToolbarPanel === "TIME_BY_DEGREES" ||
    activeToolbarPanel === "SCALING"
      ? activeToolbarPanel
      : "NONE";


  const [localBarCollapsed, setLocalBarCollapsed] = useState(false);
  const isBarCollapsed = controlledCollapsed !== undefined ? controlledCollapsed : localBarCollapsed;
  const setIsBarCollapsed = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === "function" ? next(isBarCollapsed) : next;
    setLocalBarCollapsed(resolved);
    onSetBarCollapsed?.(resolved);
  };
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isRenameManagerOpen, setIsRenameManagerOpen] = useState(false);
  const [quickRenameTarget, setQuickRenameTarget] = useState<QuickRenameTarget | null>(null);
  const [, setOverlayVersion] = useState(0);

  // Re-render toolbar immediately whenever any modular overlay toggles ON/OFF
  useEffect(() => {
    return GridBridge.onOverlayChange(() => {
      setOverlayVersion((v) => v + 1);
    });
  }, []);

  const { getLabel, getDefaultLabel, hasCustomLabel, customCount: customLabelCount } = useMenuLabels();

  const onRenameContext = (key: string, fallbackDefault?: string, contextTitle?: string) => (
    e: React.MouseEvent
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setIsMoreMenuOpen(false);
    const def = getDefaultLabel(key, fallbackDefault);
    const cur = getLabel(key, def);
    setQuickRenameTarget({
      key,
      defaultLabel: def,
      currentLabel: cur,
      contextTitle: contextTitle || def,
    });
  };

  const setOpenMenu = (next: DropdownMenuKey | ((prev: DropdownMenuKey) => DropdownMenuKey)) => {
    const resolved = typeof next === "function" ? next(openMenu) : next;
    setIsMoreMenuOpen(false);
    MenuBarController.openPanel(resolved);
  };
  const setIsSeedModalOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === "function" ? next(isSeedModalOpen) : next;
    setIsMoreMenuOpen(false);
    MenuBarController.openPanel(resolved ? "SEEDS" : "NONE");
  };
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  // Dedicated UI Support Team layout observer: broadcasts live --gann-toolbar-bottom / --gann-toolbar-left
  const barLayout = useMenuBarLayout(toolbarRef, showTopAxis, showLeftAxis, isBarCollapsed);

  // Close tiny utility popover (More) on outside click (More-scoped ref) or Escape (capture phase — P0-3, P1-4)
  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest?.("[data-rename-dialog]")) return;
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
        e.preventDefault();
        e.stopPropagation();
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [isMoreMenuOpen]);

  // Centralized outside-click & Escape dismissal managed by MenuBarController
  useEffect(() => {
    return MenuBarController.attachDismissListeners(menuContainerRef);
  }, []);

  // Dynamic Modular Plugin Tools partitioned cleanly into Overlays vs Tools
  const moduleTools = useActiveModuleTools();
  const OVERLAY_TOOL_IDS = new Set([
    "toggle-gann-swings-v2",
  ]);
  const HIDDEN_DUPLICATE_TOOL_IDS = new Set([
    "tool-toggle-timeframe",
  ]);
  const overlayModuleTools = moduleTools.filter((t) => OVERLAY_TOOL_IDS.has(t.id));
  const actionModuleTools = moduleTools.filter(
    (t) => !OVERLAY_TOOL_IDS.has(t.id) && !HIDDEN_DUPLICATE_TOOL_IDS.has(t.id)
  );

  // Count active visual overlays for quick badge readout (reactively tracks showSwingVisualizer + Mechanical Trend toggles)
  const activeOverlayCount =
    (showSwingVisualizer ? 1 : 0) +
    (showMechanicalTrend1D ? 1 : 0) +
    (showMechanicalTrend2D ? 1 : 0) +
    (showMechanicalTrend3D ? 1 : 0) +
    (showSwingBalanceLabels ? 1 : 0) +
    (showHarmonicResistance ? 1 : 0) +
    overlayModuleTools.filter(
      (t) => t.id !== "toggle-gann-swings-v2" && (t.isActive ? t.isActive(GridBridge) : false)
    ).length;

  const activeImportantDatesCount = Object.values(importantDateToggles).filter(Boolean).length;
  const activeMonthlyZoneCount = Object.values(monthlyZoneToggles).filter(Boolean).length;
  const visibleMonthlyZoneCount = timePerUnit === "1D" ? activeMonthlyZoneCount : 0;
  const activeTimeCyclesCount = activeImportantDatesCount + visibleMonthlyZoneCount;

  const [coordinatorState, setCoordinatorState] = useState(DataDisplayCoordinator.getState());

  useEffect(() => {
    // Store lightweight UI metadata snapshot only (never pin heavy rawBars/displayCandles arrays in React Fiber — P0-4)
    return DataDisplayCoordinator.subscribe((s) =>
      setCoordinatorState({
        ...s,
        rawBars: [],
        displayCandles: [],
        displaySwings: [],
      })
    );
  }, []);

  // Keep useGridState.activeSymbol in sync and hydrate disk seeds on startup & script switch (skip on 0-record charts — P2-1)
  useEffect(() => {
    const sym = (coordinatorState.activeSymbol || "NIFTY 50").trim().toUpperCase();
    setActiveSymbolInStore(sym);
    setIsMoreMenuOpen(false);
    const st0 = useGridState.getState();
    if (st0.candles.length > 0 && !st0.isScriptSwitchInFlight) {
      hydrateTieredSeedsFromDisk(sym);
    }
    const t = setTimeout(() => {
      const st1 = useGridState.getState();
      if (st1.candles.length > 0 && !st1.isScriptSwitchInFlight) {
        hydrateTieredSeedsFromDisk(sym);
      }
    }, 120);
    return () => clearTimeout(t);
  }, [coordinatorState.activeSymbol, setActiveSymbolInStore, hydrateTieredSeedsFromDisk]);

  const isVaultLoading = coordinatorState.isLoading;

  const handleZoomIn = () => {
    const center = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    zoomAt(center.x, center.y, 1.25);
  };

  const handleZoomOut = () => {
    const center = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    zoomAt(center.x, center.y, 0.8);
  };

  const modes: { id: ChartDisplayMode; label: string; icon: string }[] = [
    { id: "HYBRID_CANDLE_SWING", label: "Hybrid (Candle + Swing)", icon: "⚡" },
    { id: "CANDLESTICK", label: "Candlesticks", icon: "🕯️" },
    { id: "OHLC_BAR", label: "OHLC Bars", icon: "📊" },
    { id: "SWING_STEP", label: "Swing Steps", icon: "📐" },
  ];

  return (
    <>
    <div
      id="gann-drafting-toolbar"
      ref={toolbarRef}
      style={MenuBarUISupport.getFloatingBarStyle({
        showTopAxis,
        showLeftAxis,
        showRightAxis,
        isCollapsed: isBarCollapsed,
      })}
    >
      {/* 1-Click Collapse / Expand Capsule (Figma UI3 Canvas-Priority) */}
      <button
        onClick={() => {
          MenuBarController.closeAll();
          setIsMoreMenuOpen(false);
          setIsBarCollapsed((prev) => !prev);
        }}
        style={{
          ...MenuBarUISupport.getFrontlinePillStyle({
            active: isBarCollapsed,
            iconOnly: !isBarCollapsed,
          }),
          width: isBarCollapsed ? "auto" : "24px",
          minWidth: isBarCollapsed ? undefined : "24px",
          maxWidth: isBarCollapsed ? undefined : "24px",
          flex: isBarCollapsed ? "0 0 auto" : "0 0 24px",
          padding: isBarCollapsed ? "0 7px" : "0",
          fontWeight: "bold",
          color: "#1E332A",
        }}
        title={
          isBarCollapsed
            ? "Expand K&E 8×8 Menu Bar"
            : "Collapse Menu Bar into a tiny corner pill for maximum graph visibility"
        }
      >
        <span>{isBarCollapsed ? "K&E 8×8 ▸" : "◂"}</span>
      </button>

      {!isBarCollapsed && (
      <>
      {/* Fixed-Position & Fixed-Dimension (46px × 26px each) Undo & Redo — pinned before variable-width controls so they NEVER shift or resize */}
      <div
        role="group"
        aria-label="Chart drafting history controls"
        style={MenuBarUISupport.getHistoryGroupStyle()}
      >
        <button
          type="button"
          aria-label={
            undoStack.length > 0
              ? `Undo ${undoStack[undoStack.length - 1].label} (${undoStack.length} available, Ctrl+Z)`
              : "Undo (nothing to undo, Ctrl+Z)"
          }
          disabled={undoStack.length === 0}
          onClick={() => {
            setIsMoreMenuOpen(false);
            MenuBarController.executeUndo();
          }}
          style={MenuBarUISupport.getHistoryPillStyle({
            active: undoStack.length > 0,
            accentColor: "#92400E",
            activeBg: "#FFFBEB",
          })}
          title={
            undoStack.length > 0
              ? `Undo: ${undoStack[undoStack.length - 1].label} (Ctrl+Z)`
              : "Nothing to undo (Ctrl+Z)"
          }
        >
          <span style={MenuBarUISupport.getHistoryIconStyle()}>↩</span>
          <span style={MenuBarUISupport.getHistoryCountBadgeStyle(undoStack.length > 0, "#D97706")}>
            {undoStack.length}
          </span>
        </button>

        <button
          type="button"
          aria-label={
            redoStack.length > 0
              ? `Redo ${redoStack[redoStack.length - 1].label} (${redoStack.length} available, Ctrl+Y)`
              : "Redo (nothing to redo, Ctrl+Y)"
          }
          disabled={redoStack.length === 0}
          onClick={() => {
            setIsMoreMenuOpen(false);
            MenuBarController.executeRedo();
          }}
          style={MenuBarUISupport.getHistoryPillStyle({
            active: redoStack.length > 0,
            accentColor: "#0F766E",
            activeBg: "#F0FDFA",
          })}
          title={
            redoStack.length > 0
              ? `Redo: ${redoStack[redoStack.length - 1].label} (Ctrl+Y / Ctrl+Shift+Z)`
              : "Nothing to redo (Ctrl+Y / Ctrl+Shift+Z)"
          }
        >
          <span style={MenuBarUISupport.getHistoryIconStyle()}>↪</span>
          <span style={MenuBarUISupport.getHistoryCountBadgeStyle(redoStack.length > 0, "#0F766E")}>
            {redoStack.length}
          </span>
        </button>
      </div>

      <span style={MenuBarUISupport.getHairlineDividerStyle()} />
      {/* Compact Symbol & Timeframe Capsule (TradingView Supercharts Style) */}
      <div style={{ display: "flex", alignItems: "center", gap: "3px", flexShrink: 0 }}>
        <select
          aria-label="Active financial script"
          aria-busy={isVaultLoading}
          value={coordinatorState.activeSymbol}
          onChange={async (e) => {
            const sym = e.target.value;
            // Blur immediately so Arrow keys & Ctrl+Z/Ctrl+Y return to canvas drafting (P2-1)
            e.currentTarget.blur();
            setIsMoreMenuOpen(false);
            if (sym) {
              const res = await DataDisplayCoordinator.setSeries(sym);
              if (res && !res.success && !res.superseded) {
                MenuBarController.showToast(`⚠️ ${res.message}`);
              }
            }
          }}
          style={{
            maxWidth: barLayout.isCompactViewport ? "118px" : "148px",
            height: "26px",
            padding: "0 5px",
            fontSize: "10.5px",
            fontFamily: MenuBarUISupport.theme.fontMono,
            fontWeight: "bold",
            backgroundColor: isVaultLoading ? "#EEF2FF" : "rgba(255, 255, 255, 0.88)",
            color: "#1B5E20",
            border: isVaultLoading ? "1px solid #1967D2" : "1px solid rgba(74, 120, 102, 0.42)",
            borderRadius: "5px",
            cursor: "pointer",
            outline: "none",
          }}
          title={
            isVaultLoading
              ? `Loading ${coordinatorState.activeSymbol} from vault...`
              : coordinatorState.metadata
              ? `${coordinatorState.metadata.symbol} · ${coordinatorState.metadata.timeframe} · ${coordinatorState.metadata.totalBars.toLocaleString()} bars (${coordinatorState.metadata.startDate} to ${coordinatorState.metadata.endDate})`
              : "Select active financial series from master DuckDB vault (NSE Index, MCX Energy, MCX Base Metals; Bullion excluded)"
          }
        >
          {coordinatorState.availableSeries.length > 0 ? (
            coordinatorState.availableSeries.map((s) => (
              <option key={s.seriesId || s.symbol} value={s.symbol}>
                {s.symbol} [{s.exchange}]
              </option>
            ))
          ) : (
            <option value="NIFTY 50">NIFTY 50 [NSE]</option>
          )}
        </select>

      </div>

      <div style={MenuBarUISupport.getHairlineDividerStyle()} />

      {/* TIER 1 FRONTLINE SHELVES (Ultra-Compact Single Row) */}
      <div
        ref={menuContainerRef}
        style={{ position: "relative", display: "flex", alignItems: "center", gap: "3px" }}
      >
        {/* 0. FRONTLINE TIMEFRAME MENU (Driven by MenuBarController + Renameable) */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setIsMoreMenuOpen(false);
              MenuBarController.toggleFrontline("TIMEFRAME");
            }}
            onContextMenu={onRenameContext("frontline.TIMEFRAME", "TF", "Frontline Timeframe Menu")}
            style={MenuBarUISupport.getFrontlinePillStyle({
              active: openMenu === "TIMEFRAME",
              accentColor: "#1B5E20",
              activeBg: "#E8F5E9",
            })}
            title={`Active Timeframe: ${getLabel(`timeframe.${coordinatorState.activeTimeframe}`, formatIntervalDisplayLabel(coordinatorState.activeTimeframe))} — Click to switch, add, or delete intervals (Right-click to rename)`}
          >
            {!barLayout.isCompactViewport && (
              <span style={{ opacity: 0.78 }}>{getLabel("frontline.TIMEFRAME", "TF")}</span>
            )}
            <span>
              {getLabel(
                `timeframe.${coordinatorState.activeTimeframe}`,
                formatIntervalDisplayLabel(coordinatorState.activeTimeframe)
              )}
            </span>
            <span style={{ fontSize: "8px", opacity: 0.75 }}>▾</span>
          </button>

          {openMenu === "TIMEFRAME" && (
            <div
              style={{
                ...MenuBarUISupport.getPopoverStyle({ width: "228px" }),
                gap: "5px",
                padding: "7px",
              }}
            >
              <div
                onContextMenu={onRenameContext("timeframe.HEADER", "TIMEFRAME", "Timeframe Shelf Header")}
                title="Right-click to rename"
                style={{
                  fontSize: "8.5px",
                  fontWeight: "bold",
                  color: "#1B5E20",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.25)",
                  paddingBottom: "3px",
                  letterSpacing: "0.4px",
                }}
              >
                {getLabel("timeframe.HEADER", "TIMEFRAME")}
              </div>

              {/* Higher Timeframes (HTF Lane) */}
              <div style={{ fontSize: "8px", fontWeight: "bold", color: "#546E7A", letterSpacing: "0.3px" }}>
                HTF (NATURAL CALENDAR)
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "4px" }}>
                {(["1M", "1W", "1D"] as DisplayTimeframe[]).map((tf) => {
                  const isActive = coordinatorState.activeTimeframe === tf;
                  const tfKey = `timeframe.${tf}`;
                  return (
                    <button
                      key={tf}
                      onClick={() => {
                        DataDisplayCoordinator.setTimeframe(tf);
                        MenuBarController.closeAll();
                      }}
                      onContextMenu={onRenameContext(tfKey, tf, `Timeframe Option: ${tf}`)}
                      title={`Switch to ${tf} (Right-click to rename)`}
                      style={{
                        ...buttonStyle,
                        justifyContent: "center",
                        width: "100%",
                        padding: "4px 4px",
                        fontSize: "10px",
                        backgroundColor: isActive ? "#1B5E20" : "#FFFFFF",
                        color: isActive ? "#FFFFFF" : "#1E2A24",
                        borderColor: isActive ? "#0D3311" : "rgba(74, 120, 102, 0.30)",
                        fontWeight: isActive ? "bold" : "normal",
                      }}
                    >
                      {getLabel(tfKey, tf)}
                    </button>
                  );
                })}
              </div>

              {/* Intraday Timeframes (User-Editable: Add / Delete / Reset) */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginTop: "2px",
                }}
              >
                <span style={{ fontSize: "8px", fontWeight: "bold", color: "#546E7A", letterSpacing: "0.3px" }}>
                  INTRADAY (CLICK × TO DELETE)
                </span>
                {hasHiddenIntradayPresets && (
                  <button
                    onClick={() => {
                      TimeframeRegistry.resetDefaultPresets();
                      setCustomTfError(null);
                    }}
                    style={{
                      background: "none",
                      border: "none",
                      padding: "0 2px",
                      fontSize: "8px",
                      fontWeight: "bold",
                      fontFamily: "'Courier New', Courier, monospace",
                      color: "#1B5E20",
                      cursor: "pointer",
                      textDecoration: "underline",
                    }}
                    title="Restore deleted default intraday intervals"
                  >
                    ↺ Reset
                  </button>
                )}
              </div>

              {intradayIntervals.length > 0 ? (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(3, 1fr)",
                    gap: "4px",
                    maxHeight: "152px",
                    overflowY: "auto",
                  }}
                >
                  {intradayIntervals.map((tf) => {
                    const isActive = coordinatorState.activeTimeframe === tf;
                    const isCustom = isCustomInterval(tf);
                    const tfKey = `timeframe.${tf}`;
                    const defaultText = formatIntervalDisplayLabel(tf);
                    return (
                      <div
                        key={tf}
                        style={{
                          display: "flex",
                          alignItems: "stretch",
                          borderRadius: "4px",
                          overflow: "hidden",
                          border: isActive
                            ? "1px solid #0D3311"
                            : isCustom
                            ? "1px solid rgba(15, 118, 110, 0.45)"
                            : "1px solid rgba(74, 120, 102, 0.30)",
                          backgroundColor: isActive ? "#1B5E20" : isCustom ? "#F0FDFA" : "#FFFFFF",
                        }}
                      >
                        <button
                          onClick={() => {
                            DataDisplayCoordinator.setTimeframe(tf);
                            setCustomTfError(null);
                            MenuBarController.closeAll();
                          }}
                          onContextMenu={onRenameContext(tfKey, defaultText, `Timeframe Option: ${defaultText}`)}
                          title={`Switch to ${defaultText} (${tf}) (Right-click to rename)`}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            border: "none",
                            background: "transparent",
                            padding: "4px 2px 4px 4px",
                            fontSize: "9.5px",
                            fontFamily: "'Courier New', Courier, monospace",
                            color: isActive ? "#FFFFFF" : isCustom ? "#0F766E" : "#1E2A24",
                            fontWeight: isActive || isCustom ? "bold" : "normal",
                            cursor: "pointer",
                            textAlign: "center",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {getLabel(tfKey, defaultText)}
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            TimeframeRegistry.deleteInterval(tf);
                            setCustomTfError(null);
                            if (coordinatorState.activeTimeframe === tf) {
                              DataDisplayCoordinator.setTimeframe("1D");
                            }
                          }}
                          title={`Delete ${defaultText} interval`}
                          style={{
                            border: "none",
                            borderLeft: isActive
                              ? "1px solid rgba(255,255,255,0.25)"
                              : "1px solid rgba(74, 120, 102, 0.18)",
                            background: "transparent",
                            padding: "0 4px",
                            fontSize: "9px",
                            fontWeight: "bold",
                            color: isActive ? "rgba(255,255,255,0.85)" : "#94A3B8",
                            cursor: "pointer",
                            lineHeight: 1,
                          }}
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div style={{ fontSize: "8.5px", color: "#64748B", padding: "4px 2px", textAlign: "center" }}>
                  No intraday intervals. Add one below or click ↺ Reset.
                </div>
              )}

              {/* Add Custom Intraday Interval (Persistent) */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "3px",
                  borderTop: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingTop: "5px",
                  marginTop: "2px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                  <input
                    type="text"
                    value={customTfInput}
                    onChange={(e) => {
                      setCustomTfInput(e.target.value);
                      if (customTfError) setCustomTfError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        const res = TimeframeRegistry.addInterval(customTfInput);
                        if (res.ok && res.timeframe) {
                          setCustomTfInput("");
                          setCustomTfError(null);
                          DataDisplayCoordinator.setTimeframe(res.timeframe);
                        } else {
                          setCustomTfError(res.error || "Invalid interval");
                        }
                      }
                    }}
                    placeholder="Add e.g. 3m, 12m, 30m, 2H"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      padding: "3px 5px",
                      fontSize: "9px",
                      fontFamily: "'Courier New', Courier, monospace",
                      border: customTfError
                        ? "1px solid #DC2626"
                        : "1px solid rgba(74, 120, 102, 0.40)",
                      borderRadius: "3px",
                      backgroundColor: "#FFFFFF",
                      color: "#1E2A24",
                    }}
                  />
                  <button
                    onClick={() => {
                      const res = TimeframeRegistry.addInterval(customTfInput);
                      if (res.ok && res.timeframe) {
                        setCustomTfInput("");
                        setCustomTfError(null);
                        DataDisplayCoordinator.setTimeframe(res.timeframe);
                      } else {
                        setCustomTfError(res.error || "Invalid interval");
                      }
                    }}
                    style={{
                      ...buttonStyle,
                      padding: "3px 7px",
                      fontSize: "9px",
                      fontWeight: "bold",
                      backgroundColor: "#1B5E20",
                      borderColor: "#0D3311",
                      color: "#FFFFFF",
                      whiteSpace: "nowrap",
                    }}
                    title="Add and save custom intraday interval (1m–1439m or 1H–23H)"
                  >
                    + Add
                  </button>
                </div>
                {customTfError && (
                  <div style={{ fontSize: "8px", color: "#DC2626", lineHeight: 1.25 }}>
                    {customTfError}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        {/* 1. DEDICATED TOOLS SECTION */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setIsMoreMenuOpen(false);
              MenuBarController.toggleFrontline("TOOLS");
            }}
            onContextMenu={onRenameContext("frontline.TOOLS", "Tools", "Frontline Tools Menu")}
            style={MenuBarUISupport.getFrontlinePillStyle({
              active: openMenu === "TOOLS" || isAnglePanelOpen,
              armed: isAngleDrawMode,
            })}
            title="Tools Shelf: Gann Angles (8*1–1*8) & Analysis Tools (Right-click to rename)"
          >
            🛠{!barLayout.isCompactViewport ? ` ${getLabel("frontline.TOOLS", "Tools")}` : ""}
            {customAnglesCount > 0 ? ` (${customAnglesCount})` : ""}
            {isAngleDrawMode ? " ●" : ""} ▾
          </button>

          {openMenu === "TOOLS" && (
            <div
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                marginTop: "6px",
                width: "296px",
                maxHeight: "calc(100vh - var(--gann-toolbar-bottom, 96px) - 48px)",
                overflowY: "auto",
                backgroundColor: "#FAF9F5",
                border: "1.5px solid #2E7D32",
                borderRadius: "6px",
                padding: "8px",
                boxShadow: "0 8px 24px rgba(30, 42, 36, 0.20)",
                zIndex: 1000,
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              {/* Sub-Shelf (a): Drawing & Anchor Tools */}
              <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                <div
                  onContextMenu={onRenameContext("tools.sub.DRAWING_ANCHOR", "(a) Drawing & Anchor Tools", "Tools Sub-Shelf (a) Header")}
                  title="Right-click to rename"
                  style={{ fontSize: "8.5px", fontWeight: "bold", color: "#2E7D32", letterSpacing: "0.4px", textTransform: "uppercase" }}
                >
                  {getLabel("tools.sub.DRAWING_ANCHOR", "(a) Drawing & Anchor Tools")}
                </div>
                <button
                  onClick={() => {
                    setAnglePanelOpen(!isAnglePanelOpen);
                  }}
                  onContextMenu={onRenameContext("tools.GANN_ANGLES", "Gann Angles (8*1 – 1*8)", "Gann Angles Tool")}
                  title="Right-click to rename"
                  style={{
                    ...buttonStyle,
                    display: "flex",
                    alignItems: "center",
                    width: "100%",
                    justifyContent: "space-between",
                    padding: "6px 8px",
                    backgroundColor: isAngleDrawMode ? "#FEE2E2" : isAnglePanelOpen ? "#E8F5E9" : "#FFFFFF",
                    borderColor: isAngleDrawMode ? "#DC2626" : isAnglePanelOpen ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: isAngleDrawMode ? "#991B1B" : "#1E2A24",
                    fontWeight: "bold",
                  }}
                >
                  <span>📐 {getLabel("tools.GANN_ANGLES", "Gann Angles (8*1 – 1*8)")}</span>
                  <span style={{ fontSize: "9.5px", opacity: 0.85 }}>
                    {isAngleDrawMode ? "ARMED" : customAnglesCount > 0 ? `${customAnglesCount} drawn` : isAnglePanelOpen ? "Open" : "Off"}
                  </span>
                </button>
              </div>

              {/* Sub-Shelf (b): Analysis Tools */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "5px",
                  borderTop: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingTop: "6px",
                }}
              >
                <div
                  onContextMenu={onRenameContext("tools.sub.ANALYSIS", "(b) Analysis Tools", "Tools Sub-Shelf (b) Header")}
                  title="Right-click to rename"
                  style={{ fontSize: "8.5px", fontWeight: "bold", color: "#37474F", letterSpacing: "0.4px", textTransform: "uppercase" }}
                >
                  {getLabel("tools.sub.ANALYSIS", "(b) Analysis Tools")}
                </div>
                {actionModuleTools.length > 0 ? (
                  actionModuleTools.map((tool) => {
                    const isActive = tool.isActive ? tool.isActive(GridBridge) : false;
                    const toolKey = `tools.module.${tool.id}`;
                    return (
                      <button
                        key={`${tool.moduleId}-${tool.id}`}
                        onClick={() => {
                          tool.onClick(GridBridge);
                          MenuBarController.closeAll();
                        }}
                        onContextMenu={onRenameContext(toolKey, tool.label, `Analysis Tool: ${tool.label}`)}
                        style={{
                          ...buttonStyle,
                          display: "flex",
                          alignItems: "center",
                          width: "100%",
                          justifyContent: "space-between",
                          padding: "6px 8px",
                          backgroundColor: isActive ? "#E8F5E9" : "#FFFFFF",
                          borderColor: isActive ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                          color: isActive ? "#1B5E20" : "#2C3E35",
                          fontWeight: isActive ? "bold" : "normal",
                        }}
                        title={`${tool.title || tool.label} (Right-click to rename)`}
                      >
                        <span>
                          {tool.icon && <span style={{ marginRight: 5 }}>{tool.icon}</span>}
                          {getLabel(toolKey, tool.label)}
                        </span>
                        <span style={{ fontSize: "9px", opacity: 0.7 }}>Run</span>
                      </button>
                    );
                  })
                ) : (
                  <div style={{ fontSize: "9px", color: "#64748B", padding: "4px 2px" }}>
                    No additional analysis plugins active.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 1b. DEDICATED FRONTLINE LINE TOOLS MENU (Driven by MenuBarController + LineToolsEngine) */}
        <div style={{ position: "relative" }}>
          <button
            type="button"
            aria-expanded={openMenu === "LINES"}
            aria-haspopup="menu"
            aria-label="Line Tools menu"
            onClick={() => {
              setIsMoreMenuOpen(false);
              MenuBarController.toggleFrontline("LINES");
            }}
            onContextMenu={onRenameContext("frontline.LINES", "Lines", "Frontline Lines Menu")}
            style={MenuBarUISupport.getFrontlinePillStyle({
              active: openMenu === "LINES" || lineDrawingsCount > 0,
              armed: activeLineTool !== "NONE",
              accentColor: "#0F766E",
              activeBg: "#CCFBF1",
            })}
            title="Independent Line Tools: Trendline, Ray, Extended Line, Horizontal, Vertical & Precision Crosshair (Right-click to rename)"
          >
            <span>╱</span>
            {!barLayout.isCompactViewport && <span>{getLabel("frontline.LINES", "Lines")}</span>}
            {measurementScaleMode !== "PRICE_TIME" && (
              <span
                style={{
                  fontSize: "8.5px",
                  fontWeight: "bold",
                  color: "#0F766E",
                  padding: "0 3px",
                  borderRadius: "3px",
                  backgroundColor: "rgba(15, 118, 110, 0.14)",
                }}
                title={
                  measurementScaleMode === "PRICE"
                    ? "Active Measurement Scale: Pure Price (₹)"
                    : "Active Measurement Scale: Pure Time"
                }
              >
                {measurementScaleMode === "PRICE" ? "₹" : "⏱"}
              </span>
            )}
            {lineDrawingsCount > 0 && (
              <span style={MenuBarUISupport.getBadgeStyle("#0F766E", "#FFFFFF")}>
                {lineDrawingsCount}
              </span>
            )}
            {activeLineTool !== "NONE" ? " ●" : ""}
          </button>

          {openMenu === "LINES" && (
            <div
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                marginTop: "6px",
                width: "242px",
                maxWidth: "calc(100vw - 24px)",
                maxHeight: "calc(100vh - var(--gann-toolbar-bottom, 96px) - 48px)",
                overflowY: "auto",
                backgroundColor: "#FAF9F5",
                border: "1.5px solid #0F766E",
                borderRadius: "6px",
                padding: "8px",
                boxShadow: "0 8px 24px rgba(30, 42, 36, 0.22)",
                zIndex: 1000,
                display: "flex",
                flexDirection: "column",
                gap: "5px",
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              <div
                onContextMenu={onRenameContext("lines.HEADER", "LINE TOOLS", "Lines Shelf Header")}
                title="Right-click to rename"
                style={{
                  fontSize: "9px",
                  fontWeight: "bold",
                  color: "#0F766E",
                  borderBottom: "1px solid rgba(15, 118, 110, 0.25)",
                  paddingBottom: "3px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span>{getLabel("lines.HEADER", "LINE TOOLS")}</span>
                <span style={{ fontSize: "8.5px", fontWeight: "normal", color: "#546E7A" }}>
                  {activeLineTool !== "NONE"
                    ? "ARMED"
                    : lineDrawingsCount > 0
                    ? `${lineDrawingsCount} drawn`
                    : "OFF"}
                </span>
              </div>

              {/* 3-Mode Measurement Scale Selector: Pure Price (₹) | Pure Time | Price + Time */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "3px",
                  paddingBottom: "4px",
                  borderBottom: "1px solid rgba(15, 118, 110, 0.18)",
                }}
              >
                <span
                  onContextMenu={onRenameContext("lines.MEASUREMENT_SCALE", "MEASUREMENT SCALE", "Measurement Scale Header")}
                  title="Right-click to rename (1D Horizontal/Vertical lines retain their intrinsic ₹/Time axis)"
                  style={{ fontSize: "8px", fontWeight: "bold", color: "#546E7A", letterSpacing: "0.3px" }}
                >
                  {getLabel("lines.MEASUREMENT_SCALE", "MEASUREMENT SCALE")}
                </span>
                <div
                  role="radiogroup"
                  aria-label="Measurement Scale Mode"
                  onKeyDown={(e) => {
                    const order: MeasurementScaleMode[] = ["PRICE", "TIME", "PRICE_TIME"];
                    const idx = order.indexOf(measurementScaleMode);
                    let nextIdx = idx;
                    if (e.key === "ArrowRight" || e.key === "ArrowDown") nextIdx = (idx + 1) % order.length;
                    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") nextIdx = (idx - 1 + order.length) % order.length;
                    else return;
                    e.preventDefault();
                    const nextMode = order[nextIdx];
                    useGridState.getState().setMeasurementScaleMode(nextMode);
                    const el = e.currentTarget.querySelector<HTMLButtonElement>(`[data-scale-mode="${nextMode}"]`);
                    el?.focus();
                  }}
                  style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "3px" }}
                >
                  {(
                    [
                      {
                        id: "PRICE",
                        labelKey: "lines.SCALE_PRICE",
                        defaultLabel: "₹ Price",
                        title: "1. Pure Price in Rupee (₹) & Δ₹ (Horizontal/Vertical keep intrinsic axis; right-click to rename)",
                      },
                      {
                        id: "TIME",
                        labelKey: "lines.SCALE_TIME",
                        defaultLabel: "⏱ Time",
                        title: "2. Pure Time (Date/Time & elapsed span; Horizontal/Vertical keep intrinsic axis; right-click to rename)",
                      },
                      {
                        id: "PRICE_TIME",
                        labelKey: "lines.SCALE_PRICE_TIME",
                        defaultLabel: "₹+⏱ Both",
                        title: "3. Combination of Price (₹) and Time with ₹/unit slope (right-click to rename)",
                      },
                    ] as const
                  ).map((opt) => {
                    const isSelectedMode = measurementScaleMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelectedMode}
                        data-scale-mode={opt.id}
                        tabIndex={isSelectedMode ? 0 : -1}
                        onClick={() => MenuBarController.selectMeasurementScale(opt.id)}
                        onContextMenu={onRenameContext(opt.labelKey, opt.defaultLabel, `Measurement Mode: ${opt.defaultLabel}`)}
                        title={`${opt.title} — Click to arm measurement line`}
                        style={{
                          ...buttonStyle,
                          justifyContent: "center",
                          padding: "3px 3px",
                          fontSize: "8.5px",
                          fontWeight: isSelectedMode ? "bold" : "normal",
                          backgroundColor: isSelectedMode ? "#0F766E" : "#FFFFFF",
                          borderColor: isSelectedMode ? "#115E59" : "rgba(15, 118, 110, 0.30)",
                          color: isSelectedMode ? "#FFFFFF" : "#1E2A24",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {getLabel(opt.labelKey, opt.defaultLabel)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {LINE_TOOL_MENU_ITEMS.map((lt) => {
                const isArmed = activeLineTool === lt.id;
                const ltKey = `lines.${lt.id}`;
                return (
                  <button
                    key={`menu-${lt.id}`}
                    type="button"
                    aria-pressed={isArmed}
                    onClick={() => MenuBarController.toggleLineTool(lt.id)}
                    onContextMenu={onRenameContext(ltKey, lt.label, `Line Tool: ${lt.label}`)}
                    title={`${lt.desc} (Right-click to rename)`}
                    style={{
                      ...buttonStyle,
                      display: "flex",
                      alignItems: "center",
                      width: "100%",
                      justifyContent: "space-between",
                      padding: "6px 9px",
                      fontSize: "10px",
                      backgroundColor: isArmed ? lt.activeBg : "#FFFFFF",
                      borderColor: isArmed ? lt.color : "rgba(15, 118, 110, 0.35)",
                      color: isArmed ? lt.color : "#1E2A24",
                      fontWeight: isArmed ? "bold" : "normal",
                    }}
                  >
                    <span>
                      <span style={{ marginRight: "6px", fontWeight: "bold", color: lt.color }}>
                        {lt.icon}
                      </span>
                      {getLabel(ltKey, lt.label)}
                    </span>
                    <span style={{ fontSize: "9px", opacity: isArmed ? 1 : 0.72 }}>
                      {isArmed ? "● ARMED" : "Draw"}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                aria-pressed={showCrosshair}
                onClick={() => toggleCrosshair()}
                onContextMenu={onRenameContext("lines.CROSSHAIR", "Precision Crosshair", "Precision Crosshair Tool")}
                title="Toggle Precision Crosshair reticle on chart (Right-click to rename)"
                style={{
                  ...buttonStyle,
                  display: "flex",
                  alignItems: "center",
                  width: "100%",
                  justifyContent: "space-between",
                  padding: "6px 9px",
                  fontSize: "10px",
                  backgroundColor: showCrosshair ? "#E0F2F1" : "#FFFFFF",
                  borderColor: showCrosshair ? "#00796B" : "rgba(15, 118, 110, 0.35)",
                  color: showCrosshair ? "#004D40" : "#555",
                  fontWeight: showCrosshair ? "bold" : "normal",
                }}
              >
                <span>🎯 {getLabel("lines.CROSSHAIR", "Precision Crosshair")}</span>
                <span style={{ fontSize: "9px" }}>{showCrosshair ? "✓ ON" : "OFF"}</span>
              </button>

              {(selectedLineId || lineDrawingsCount > 0) && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                    paddingTop: "4px",
                    borderTop: "1px solid rgba(15, 118, 110, 0.20)",
                  }}
                >
                  {lineDrawingsCount > 0 && (
                    <LineDrawingsPopoverList
                      selectedLineId={selectedLineId}
                      measurementScaleMode={measurementScaleMode}
                    />
                  )}
                  <div style={{ display: "flex", gap: "4px" }}>
                    {selectedLineId && (
                      <button
                        type="button"
                        onClick={() => MenuBarController.removeSelectedLine()}
                        onContextMenu={onRenameContext("lines.DELETE_SELECTED", "Delete Selected", "Delete Selected Line Button")}
                        title="Delete the currently selected line (or press Delete; right-click to rename)"
                        style={{
                          ...buttonStyle,
                          flex: 1,
                          justifyContent: "center",
                          padding: "4px 6px",
                          fontSize: "8.5px",
                          backgroundColor: "#FEF2F2",
                          borderColor: "#DC2626",
                          color: "#B91C1C",
                          fontWeight: "bold",
                        }}
                      >
                        🗑 {getLabel("lines.DELETE_SELECTED", "Delete Selected")}
                      </button>
                    )}
                    {lineDrawingsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => MenuBarController.clearAllLines()}
                        onContextMenu={onRenameContext("lines.DELETE_ALL", "Delete All", "Delete All Lines Button")}
                        title="Delete all independent lines in this timeframe lane (undoable with Ctrl+Z; right-click to rename)"
                        style={{
                          ...buttonStyle,
                          flex: 1,
                          justifyContent: "center",
                          padding: "4px 6px",
                          fontSize: "8.5px",
                          backgroundColor: "#FFFFFF",
                          borderColor: "rgba(185, 28, 28, 0.45)",
                          color: "#991B1B",
                        }}
                      >
                        {getLabel("lines.DELETE_ALL", "Delete All")} ({lineDrawingsCount})
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Compact Top-Bar 3-Tier Manual Seeds Button */}
        <button
          type="button"
          aria-expanded={isSeedModalOpen}
          aria-haspopup="dialog"
          onClick={() => {
            setIsMoreMenuOpen(false);
            MenuBarController.toggleFrontline("SEEDS");
          }}
          onContextMenu={onRenameContext("frontline.SEEDS", "Seeds", "Frontline Seeds Menu")}
          style={MenuBarUISupport.getFrontlinePillStyle({
            active: isSeedModalOpen || tieredSeedsCount > 0,
            armed: isTieredSeedPickArmed,
            accentColor: "#1B5E20",
            activeBg: "#E8F5E9",
          })}
          title="3-Tier Manual Seeds: Historic (1M→1D), Intermediate (1W→1D) & Intraday (→1m) (Right-click to rename)"
        >
          <span>📍</span>
          {!barLayout.isCompactViewport && <span>{getLabel("frontline.SEEDS", "Seeds")}</span>}
          {tieredSeedsCount > 0 && (
            <span style={MenuBarUISupport.getBadgeStyle("#1B5E20", "#FFFFFF")}>
              {tieredSeedsCount}
            </span>
          )}
          {isTieredSeedPickArmed ? " ●" : ""}
        </button>

        {/* 2. DEDICATED OVERLAYS SECTION */}
        <div style={{ position: "relative" }}>
          <button
            type="button"
            aria-expanded={openMenu === "OVERLAYS"}
            aria-haspopup="true"
            aria-label={getLabel("frontline.OVERLAYS", "Overlays")}
            onClick={() => {
              setIsMoreMenuOpen(false);
              MenuBarController.toggleFrontline("OVERLAYS");
            }}
            onContextMenu={onRenameContext("frontline.OVERLAYS", "Overlays", "Frontline Overlays Menu")}
            style={MenuBarUISupport.getFrontlinePillStyle({
              active: openMenu === "OVERLAYS" || activeOverlayCount > 0,
            })}
            title="Overlays Shelf: Hybrid, Candlesticks, OHLC Bars, Swing Steps, 3-Day Swings & Axis Rulers (Right-click to rename)"
          >
            <span>🗂</span>
            {!barLayout.isCompactViewport && <span>{getLabel("frontline.OVERLAYS", "Overlays")}</span>}
            {activeOverlayCount > 0 && (
              <span style={MenuBarUISupport.getBadgeStyle("#1B5E20", "#FFFFFF")}>
                {activeOverlayCount}
              </span>
            )}
          </button>

          {openMenu === "OVERLAYS" && (
            <div
              style={{
                ...MenuBarUISupport.getPopoverStyle({
                  width: "312px",
                  borderColor: "#2E7D32",
                  alignRight: barLayout.isCompactViewport,
                }),
                padding: "9px",
                gap: "7px",
              }}
            >
              {/* Sub-group A: Chart Display Style */}
              <div
                onContextMenu={onRenameContext("overlays.sec.CHART_MODE", "CHART DISPLAY MODE", "Chart Display Mode Header")}
                title="Right-click to rename"
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#4A7866",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingBottom: "3px",
                }}
              >
                {getLabel("overlays.sec.CHART_MODE", "CHART DISPLAY MODE")}
              </div>
              <div
                role="radiogroup"
                aria-label="Chart Display Mode"
                onKeyDown={(e) => {
                  const idx = modes.findIndex((item) => item.id === chartMode);
                  if (idx < 0) return;
                  let nextIdx = idx;
                  if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                    nextIdx = (idx + 1) % modes.length;
                  } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                    nextIdx = (idx - 1 + modes.length) % modes.length;
                  } else {
                    return;
                  }
                  e.preventDefault();
                  const nextId = modes[nextIdx].id;
                  if (chartMode !== nextId) setChartMode(nextId);
                  const el = e.currentTarget.querySelector<HTMLButtonElement>(`[data-chart-mode="${nextId}"]`);
                  el?.focus();
                }}
                style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px" }}
              >
                {modes.map((m) => {
                  const isActive = chartMode === m.id;
                  const modeKey = `overlays.mode.${m.id}`;
                  const defaultLabel = m.id === "HYBRID_CANDLE_SWING" ? "Hybrid" : m.label;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      data-chart-mode={m.id}
                      tabIndex={isActive ? 0 : -1}
                      onClick={() => {
                        if (chartMode !== m.id) setChartMode(m.id);
                      }}
                      onContextMenu={onRenameContext(modeKey, defaultLabel, `Chart Display Mode: ${m.label}`)}
                      title={`Switch chart display to ${m.label} (Right-click to rename)`}
                      style={{
                        ...buttonStyle,
                        padding: "4px 6px",
                        fontSize: "9.5px",
                        justifyContent: "flex-start",
                        backgroundColor: isActive ? "#2E7D32" : "#FFFFFF",
                        color: isActive ? "#FFFFFF" : "#2C3E35",
                        fontWeight: isActive ? "bold" : "normal",
                        borderColor: isActive ? "#1B5E20" : "rgba(74, 120, 102, 0.35)",
                      }}
                    >
                      <span style={{ marginRight: 4 }}>{m.icon}</span>
                      {getLabel(modeKey, defaultLabel)}
                    </button>
                  );
                })}
              </div>

              {/* Sub-group B: Visual Price & Gann Overlays */}
              <div
                onContextMenu={onRenameContext("overlays.sec.GANN_OVERLAYS", "GANN & CHART OVERLAYS", "Gann & Chart Overlays Header")}
                title="Right-click to rename"
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#4A7866",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingBottom: "3px",
                  marginTop: "2px",
                }}
              >
                {getLabel("overlays.sec.GANN_OVERLAYS", "GANN & CHART OVERLAYS")}
              </div>

              {/* Modular Gann Visual Overlays (3-Day Swings) */}
              {overlayModuleTools.map((tool) => {
                const isActive = tool.isActive ? tool.isActive(GridBridge) : false;
                const ovKey = `overlays.module.${tool.id}`;
                return (
                  <button
                    key={`${tool.moduleId}-${tool.id}`}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      tool.onClick(GridBridge);
                      setOverlayVersion((v) => v + 1);
                    }}
                    onContextMenu={onRenameContext(ovKey, tool.label, `Overlay: ${tool.label}`)}
                    style={{
                      ...buttonStyle,
                      display: "flex",
                      alignItems: "center",
                      width: "100%",
                      justifyContent: "space-between",
                      padding: "5px 8px",
                      backgroundColor: isActive ? "#E8F5E9" : "#FFFFFF",
                      borderColor: isActive ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                      color: isActive ? "#1B5E20" : "#555",
                      fontWeight: isActive ? "bold" : "normal",
                    }}
                    title={`${tool.title || tool.label} (Right-click to rename)`}
                  >
                    <span>
                      {tool.icon && <span style={{ marginRight: 5 }}>{tool.icon}</span>}
                      {getLabel(ovKey, tool.label)}
                    </span>
                    <span>{isActive ? "✓ ON" : "OFF"}</span>
                  </button>
                );
              })}

              {/* Sub-group B2: Trend line (Standalone W.D. Gann 1-Day Mechanical Trend Line) */}
              <div
                onContextMenu={onRenameContext("overlays.sec.TREND_LINE", "Trend line", "Trend line Section Header")}
                title="Right-click to rename"
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#4A7866",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingBottom: "3px",
                  marginTop: "4px",
                }}
              >
                {getLabel("overlays.sec.TREND_LINE", "Trend line")}
              </div>

              <button
                type="button"
                aria-pressed={showMechanicalTrend1D}
                aria-label="Toggle 1-Day Mechanical Trend Line"
                onClick={() => {
                  const next = !showMechanicalTrend1D;
                  setShowMechanicalTrend1D(next);
                  MenuBarController.showToast(
                    next ? "📈 1-Day Mechanical Trend ON" : "📈 1-Day Mechanical Trend OFF"
                  );
                }}
                onContextMenu={onRenameContext(
                  "overlays.trend.MECHANICAL_1D",
                  "1-Day Mechanical Trend",
                  "1-Day Mechanical Trend Line Toggle"
                )}
                style={{
                  ...buttonStyle,
                  display: "flex",
                  alignItems: "center",
                  width: "100%",
                  justifyContent: "space-between",
                  padding: "5px 8px",
                  backgroundColor: showMechanicalTrend1D ? "#E8F5E9" : "#FFFFFF",
                  borderColor: showMechanicalTrend1D ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                  color: showMechanicalTrend1D ? "#1B5E20" : "#555",
                  fontWeight: showMechanicalTrend1D ? "bold" : "normal",
                }}
                title="W.D. Gann 1-Day Mechanical Trend Line: continuous high/low-hugging single-bar polyline (Right-click to rename)"
              >
                <span>
                  <span style={{ marginRight: 5 }}>〰</span>
                  {getLabel("overlays.trend.MECHANICAL_1D", "1-Day Mechanical Trend")}
                </span>
                <span>{showMechanicalTrend1D ? "✓ ON" : "OFF"}</span>
              </button>

              <button
                type="button"
                aria-pressed={showMechanicalTrend2D}
                aria-label="2-Day Mechanical Trend Line"
                onClick={() => {
                  const next = !showMechanicalTrend2D;
                  setShowMechanicalTrend2D(next);
                  MenuBarController.showToast(
                    next ? "📏 2-Day Mechanical Trend active" : "📏 2-Day Mechanical Trend OFF"
                  );
                }}
                onContextMenu={onRenameContext(
                  "overlays.trend.MECHANICAL_2D",
                  "2-Day Mechanical Trend",
                  "2-Day Mechanical Trend Line Toggle"
                )}
                style={{
                  ...buttonStyle,
                  display: "flex",
                  alignItems: "center",
                  width: "100%",
                  justifyContent: "space-between",
                  padding: "5px 8px",
                  backgroundColor: showMechanicalTrend2D ? "#EFF6FF" : "#FFFFFF",
                  borderColor: showMechanicalTrend2D ? "#1D4ED8" : "rgba(74, 120, 102, 0.35)",
                  color: showMechanicalTrend2D ? "#1E40AF" : "#555",
                  fontWeight: showMechanicalTrend2D ? "bold" : "normal",
                }}
                title="W.D. Gann 2-Day Mechanical Trend Line: 2 consecutive qualifying bars trigger reversal (Right-click to rename)"
              >
                <span>
                  <span style={{ marginRight: 5 }}>📐</span>
                  {getLabel("overlays.trend.MECHANICAL_2D", "2-Day Mechanical Trend")}
                </span>
                <span>{showMechanicalTrend2D ? "✓ ON" : "OFF"}</span>
              </button>

              <button
                type="button"
                aria-pressed={showMechanicalTrend3D}
                aria-label="3-Day Mechanical Trend Line"
                onClick={() => {
                  const next = !showMechanicalTrend3D;
                  setShowMechanicalTrend3D(next);
                  MenuBarController.showToast(
                    next ? "📏 3-Day Mechanical Trend active" : "📏 3-Day Mechanical Trend OFF"
                  );
                }}
                onContextMenu={onRenameContext(
                  "overlays.trend.MECHANICAL_3D",
                  "3-Day Mechanical Trend",
                  "3-Day Mechanical Trend Line Toggle"
                )}
                style={{
                  ...buttonStyle,
                  display: "flex",
                  alignItems: "center",
                  width: "100%",
                  justifyContent: "space-between",
                  padding: "5px 8px",
                  backgroundColor: showMechanicalTrend3D ? "#E8F5E9" : "#FFFFFF",
                  borderColor: showMechanicalTrend3D ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                  color: showMechanicalTrend3D ? "#1B5E20" : "#555",
                  fontWeight: showMechanicalTrend3D ? "bold" : "normal",
                }}
                title="W.D. Gann 3-Day Mechanical Trend Line: 3 consecutive qualifying bars trigger reversal (Right-click to rename)"
              >
                <span>
                  <span style={{ marginRight: 5 }}>📏</span>
                  {getLabel("overlays.trend.MECHANICAL_3D", "3-Day Mechanical Trend")}
                </span>
                <span>{showMechanicalTrend3D ? "✓ ON" : "OFF"}</span>
              </button>

              <button
                type="button"
                aria-pressed={showSwingBalanceLabels}
                aria-label="Swing Balance Time and Price Counts"
                onClick={() => {
                  const next = !showSwingBalanceLabels;
                  setShowSwingBalanceLabels(next);
                  const hasActiveTrend =
                    showMechanicalTrend1D || showMechanicalTrend2D || showMechanicalTrend3D;
                  if (next && !hasActiveTrend) {
                    MenuBarController.showToast(
                      "⚖ Swing Balance ON — enable a 1D/2D/3D Trend line to display counts"
                    );
                  } else {
                    MenuBarController.showToast(
                      next ? "⚖ Swing Balance counts active" : "⚖ Swing Balance counts OFF"
                    );
                  }
                }}
                onContextMenu={onRenameContext(
                  "overlays.trend.SWING_BALANCE",
                  "Swing Balance (Time & ₹)",
                  "Swing Balance Time & Price Overlay Toggle"
                )}
                style={{
                  ...buttonStyle,
                  display: "flex",
                  alignItems: "center",
                  width: "100%",
                  justifyContent: "space-between",
                  padding: "5px 8px",
                  backgroundColor: showSwingBalanceLabels ? "#FFFBEB" : "#FFFFFF",
                  borderColor: showSwingBalanceLabels ? "#D97706" : "rgba(74, 120, 102, 0.35)",
                  color: showSwingBalanceLabels ? "#92400E" : "#555",
                  fontWeight: showSwingBalanceLabels ? "bold" : "normal",
                }}
                title="W.D. Gann Swing Balancing: Time (+bars/-bars) & Price (₹) counts with 1:1 and Overbalance highlights (Right-click to rename)"
              >
                <span>
                  <span style={{ marginRight: 5 }}>⚖</span>
                  {getLabel("overlays.trend.SWING_BALANCE", "Swing Balance (Time & ₹)")}
                </span>
                <span>{showSwingBalanceLabels ? "✓ ON" : "OFF"}</span>
              </button>

              {showSwingBalanceLabels && (
                <div
                  role="group"
                  aria-label="Swing Balance Display Mode"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr 1fr",
                    gap: "4px",
                    marginTop: "-2px",
                    marginBottom: "2px",
                  }}
                >
                  {(
                    [
                      ["COMPACT", "Compact"],
                      ["FULL", "Full"],
                      ["ALERTS_ONLY", "Alerts"],
                    ] as const
                  ).map(([modeKey, modeLabel]) => {
                    const active = swingBalanceDisplayMode === modeKey;
                    return (
                      <button
                        key={modeKey}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setSwingBalanceDisplayMode(modeKey);
                          MenuBarController.showToast(`⚖ Swing Balance: ${modeLabel}`);
                        }}
                        style={{
                          ...buttonStyle,
                          justifyContent: "center",
                          padding: "3px 4px",
                          fontSize: "9px",
                          backgroundColor: active ? "#FEF3C7" : "#FFFFFF",
                          borderColor: active ? "#D97706" : "rgba(74, 120, 102, 0.3)",
                          color: active ? "#92400E" : "#555",
                          fontWeight: active ? "bold" : "normal",
                        }}
                      >
                        {modeLabel}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Sub-group B3: Resistance & Support Line (Harmonic & Multiple Base Levels) */}
              <button
                type="button"
                aria-pressed={showHarmonicResistance}
                aria-label="Resistance and Support Line"
                onClick={() => {
                  MenuBarController.toggleHarmonicResistance();
                }}
                onContextMenu={onRenameContext(
                  "overlays.levels.RESISTANCE_SUPPORT",
                  "Resistance & Support Line",
                  "Resistance & Support Line Toggle"
                )}
                style={{
                  ...buttonStyle,
                  display: "flex",
                  alignItems: "center",
                  width: "100%",
                  justifyContent: "space-between",
                  padding: "5px 8px",
                  marginTop: "2px",
                  backgroundColor: showHarmonicResistance ? "#EFF6FF" : "#FFFFFF",
                  borderColor: showHarmonicResistance ? "#1D4ED8" : "rgba(74, 120, 102, 0.35)",
                  color: showHarmonicResistance ? "#1E3A8A" : "#555",
                  fontWeight: showHarmonicResistance ? "bold" : "normal",
                }}
                title="W.D. Gann Harmonic & Multiple Base Resistance & Support Lines (Right-click to rename)"
              >
                <span>
                  <span style={{ marginRight: 5 }}>📏</span>
                  {getLabel("overlays.levels.RESISTANCE_SUPPORT", "Resistance & Support Line")}
                </span>
                <span>{showHarmonicResistance ? "✓ ON" : "OFF"}</span>
              </button>

              {showHarmonicResistance && (() => {
                const hrStep =
                  harmonicResistanceConfig.anchorPrice !== null
                    ? computeHarmonicResistanceStep(harmonicResistanceConfig.anchorPrice, harmonicResistanceConfig)
                    : null;
                return (
                  <div
                    role="region"
                    aria-label="Resistance and Support Line settings"
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "5px",
                      padding: "6px",
                      borderRadius: "5px",
                      backgroundColor: "#F8FAFC",
                      border: "1px solid rgba(29, 78, 216, 0.28)",
                      fontSize: "9px",
                      color: "#1E293B",
                    }}
                  >
                    {/* Anchor Price & Magnet Pick */}
                    <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                      <input
                        type="number"
                        step="any"
                        min="0.01"
                        aria-label="Anchor price in INR"
                        placeholder="Anchor ₹"
                        value={hrAnchorDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setHrAnchorDraft(raw);
                          const val = Number(raw);
                          if (Number.isFinite(val) && val > 0) {
                            setHarmonicResistanceConfig({
                              anchorPrice: val,
                              anchorSource: "MANUAL",
                              anchorKind: "CUSTOM",
                              anchorGridCol: null,
                              anchorLane: null,
                            });
                          }
                        }}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          height: "22px",
                          padding: "0 5px",
                          fontSize: "9.5px",
                          fontFamily: "'Courier New', Courier, monospace",
                          border: "1px solid rgba(74, 120, 102, 0.4)",
                          borderRadius: "4px",
                          backgroundColor: "#FFFFFF",
                          color: "#1E293B",
                        }}
                      />
                      <button
                        type="button"
                        aria-pressed={isHarmonicResistancePickArmed}
                        aria-label="Pick Anchor on chart"
                        onClick={() => {
                          if (isHarmonicResistancePickArmed) {
                            setHarmonicResistancePickArmed(false);
                          } else {
                            MenuBarController.armHarmonicResistancePicker();
                          }
                        }}
                        style={{
                          ...buttonStyle,
                          padding: "2px 6px",
                          height: "22px",
                          fontSize: "9px",
                          backgroundColor: isHarmonicResistancePickArmed ? "#DBEAFE" : "#FFFFFF",
                          borderColor: isHarmonicResistancePickArmed ? "#1D4ED8" : "rgba(29, 78, 216, 0.45)",
                          color: "#1E3A8A",
                          fontWeight: "bold",
                        }}
                        title="Arm chart Magnet Picker to snap anchor to nearest High/Low or Trend Line vertex"
                      >
                        {isHarmonicResistancePickArmed ? "🧲 Armed" : "🧲 Pick"}
                      </button>
                    </div>

                    {/* Mode Selector */}
                    <div role="group" aria-label="Step Calculation Mode" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "3px" }}>
                      {(
                        [
                          ["HARMONIC", "Harmonic"],
                          ["MULTIPLE", "Multiple"],
                          ["COMPOUND", "Compound"],
                          ["SQUARE", "Square"],
                        ] as const
                      ).map(([mKey, mLabel]) => {
                        const active = harmonicResistanceConfig.mode === mKey;
                        return (
                          <button
                            key={mKey}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setHarmonicResistanceConfig({ mode: mKey })}
                            style={{
                              ...buttonStyle,
                              justifyContent: "center",
                              padding: "2px 3px",
                              fontSize: "8px",
                              backgroundColor: active ? "#DBEAFE" : "#FFFFFF",
                              borderColor: active ? "#1D4ED8" : "rgba(74, 120, 102, 0.3)",
                              color: active ? "#1E3A8A" : "#475569",
                              fontWeight: active ? "bold" : "normal",
                            }}
                          >
                            {mLabel}
                          </button>
                        );
                      })}
                    </div>

                    {harmonicResistanceConfig.mode === "SQUARE" ? (
                      <>
                        {/* SQUARE Mode: Separate Resistance & Support Line Counts (0..12) */}
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px" }}>
                          <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3px" }}>
                            <span>Res (▲)</span>
                            <input
                              type="number"
                              step="1"
                              min="0"
                              max="12"
                              aria-label="Square resistance line count"
                              value={harmonicResistanceConfig.resistanceCount}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (Number.isFinite(val) && val >= 0) {
                                  setHarmonicResistanceConfig({ resistanceCount: Math.min(12, Math.round(val)) });
                                }
                              }}
                              style={{
                                width: "44px",
                                height: "20px",
                                padding: "0 4px",
                                fontSize: "9px",
                                fontFamily: "'Courier New', Courier, monospace",
                                border: "1px solid rgba(185, 28, 28, 0.4)",
                                borderRadius: "4px",
                              }}
                            />
                          </label>
                          <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3px" }}>
                            <span>Sup (▼)</span>
                            <input
                              type="number"
                              step="1"
                              min="0"
                              max="12"
                              aria-label="Square support line count"
                              value={harmonicResistanceConfig.supportCount}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (Number.isFinite(val) && val >= 0) {
                                  setHarmonicResistanceConfig({ supportCount: Math.min(12, Math.round(val)) });
                                }
                              }}
                              style={{
                                width: "44px",
                                height: "20px",
                                padding: "0 4px",
                                fontSize: "9px",
                                fontFamily: "'Courier New', Courier, monospace",
                                border: "1px solid rgba(21, 128, 61, 0.4)",
                                borderRadius: "4px",
                              }}
                            />
                          </label>
                        </div>

                        {/* Optional Midpoint Toggle & Kind Selector */}
                        <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                          <button
                            type="button"
                            aria-pressed={harmonicResistanceConfig.includeSquareMidpoint}
                            aria-label="Include Square Midpoint lines"
                            onClick={() =>
                              setHarmonicResistanceConfig({
                                includeSquareMidpoint: !harmonicResistanceConfig.includeSquareMidpoint,
                              })
                            }
                            style={{
                              ...buttonStyle,
                              flex: 1,
                              justifyContent: "space-between",
                              padding: "2px 6px",
                              fontSize: "8.5px",
                              backgroundColor: harmonicResistanceConfig.includeSquareMidpoint ? "#EFF6FF" : "#FFFFFF",
                              borderColor: harmonicResistanceConfig.includeSquareMidpoint ? "#1D4ED8" : "rgba(74, 120, 102, 0.3)",
                              color: harmonicResistanceConfig.includeSquareMidpoint ? "#1E3A8A" : "#475569",
                              fontWeight: harmonicResistanceConfig.includeSquareMidpoint ? "bold" : "normal",
                            }}
                          >
                            <span>½ Midpoints</span>
                            <span>{harmonicResistanceConfig.includeSquareMidpoint ? "ON" : "OFF"}</span>
                          </button>
                          {harmonicResistanceConfig.includeSquareMidpoint && (
                            <div role="group" aria-label="Square Midpoint Formula" style={{ display: "flex", gap: "2px" }}>
                              {(
                                [
                                  ["ARITHMETIC", "Avg"],
                                  ["SQRT_HALF", "√±½"],
                                ] as const
                              ).map(([kKey, kLabel]) => {
                                const active = harmonicResistanceConfig.squareMidpointKind === kKey;
                                return (
                                  <button
                                    key={kKey}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setHarmonicResistanceConfig({ squareMidpointKind: kKey })}
                                    style={{
                                      ...buttonStyle,
                                      padding: "2px 5px",
                                      fontSize: "8px",
                                      backgroundColor: active ? "#DBEAFE" : "#FFFFFF",
                                      borderColor: active ? "#1D4ED8" : "rgba(74, 120, 102, 0.3)",
                                      color: active ? "#1E3A8A" : "#475569",
                                      fontWeight: active ? "bold" : "normal",
                                    }}
                                    title={
                                      kKey === "ARITHMETIC"
                                        ? "Arithmetic midpoint: (prev + curr) / 2"
                                        : "Square-root half: (⌊√P⌋ ± (k - 0.5))²"
                                    }
                                  >
                                    {kLabel}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        {/* Base % & Level Count */}
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px" }}>
                          <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3px" }}>
                            <span>Base %</span>
                            <input
                              type="number"
                              step="0.25"
                              min="0.01"
                              max="100"
                              value={harmonicResistanceConfig.basePercent}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (Number.isFinite(val) && val > 0) {
                                  setHarmonicResistanceConfig({ basePercent: val });
                                }
                              }}
                              style={{
                                width: "54px",
                                height: "20px",
                                padding: "0 4px",
                                fontSize: "9px",
                                fontFamily: "'Courier New', Courier, monospace",
                                border: "1px solid rgba(74, 120, 102, 0.4)",
                                borderRadius: "4px",
                              }}
                            />
                          </label>
                          <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3px" }}>
                            <span>Levels</span>
                            <input
                              type="number"
                              step="1"
                              min="1"
                              max="12"
                              value={harmonicResistanceConfig.levelCount}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (Number.isFinite(val) && val >= 1) {
                                  setHarmonicResistanceConfig({ levelCount: Math.round(val) });
                                }
                              }}
                              style={{
                                width: "46px",
                                height: "20px",
                                padding: "0 4px",
                                fontSize: "9px",
                                fontFamily: "'Courier New', Courier, monospace",
                                border: "1px solid rgba(74, 120, 102, 0.4)",
                                borderRadius: "4px",
                              }}
                            />
                          </label>
                        </div>

                        {/* Mode Parameters: Eighths & Multiple */}
                        <div style={{ display: "grid", gridTemplateColumns: harmonicResistanceConfig.mode === "COMPOUND" ? "1fr 1fr" : "1fr", gap: "4px" }}>
                          {(harmonicResistanceConfig.mode === "HARMONIC" || harmonicResistanceConfig.mode === "COMPOUND") && (
                            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3px" }}>
                              <span>1/8ths</span>
                              <select
                                aria-label="Harmonic eighths"
                                value={harmonicResistanceConfig.harmonicEighths}
                                onChange={(e) => setHarmonicResistanceConfig({ harmonicEighths: Number(e.target.value) })}
                                style={{
                                  height: "20px",
                                  fontSize: "9px",
                                  fontFamily: "'Courier New', Courier, monospace",
                                  border: "1px solid rgba(74, 120, 102, 0.4)",
                                  borderRadius: "4px",
                                  backgroundColor: "#FFFFFF",
                                }}
                              >
                                {(harmonicResistanceConfig.mode === "COMPOUND"
                                  ? [0, 1, 2, 3, 4, 5, 6, 7, 8]
                                  : [1, 2, 3, 4, 5, 6, 7, 8]
                                ).map((k) => (
                                  <option key={k} value={k}>
                                    {k}/8
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                          {(harmonicResistanceConfig.mode === "MULTIPLE" || harmonicResistanceConfig.mode === "COMPOUND") && (
                            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3px" }}>
                              <span>Mult ×</span>
                              <input
                                type="number"
                                step="0.5"
                                min={harmonicResistanceConfig.mode === "MULTIPLE" ? "0.1" : "0"}
                                max="100"
                                value={harmonicResistanceConfig.multiple}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  if (Number.isFinite(val) && val >= 0) {
                                    setHarmonicResistanceConfig({ multiple: val });
                                  }
                                }}
                                style={{
                                  width: "52px",
                                  height: "20px",
                                  padding: "0 4px",
                                  fontSize: "9px",
                                  fontFamily: "'Courier New', Courier, monospace",
                                  border: "1px solid rgba(74, 120, 102, 0.4)",
                                  borderRadius: "4px",
                                }}
                              />
                            </label>
                          )}
                        </div>
                      </>
                    )}

                    {/* Direction Selector */}
                    <div role="group" aria-label="Level Direction" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "3px" }}>
                      {(
                        [
                          ["ABOVE", "▲ Above"],
                          ["BELOW", "▼ Below"],
                          ["BOTH", "⇅ Both"],
                        ] as const
                      ).map(([dKey, dLabel]) => {
                        const active = harmonicResistanceConfig.direction === dKey;
                        return (
                          <button
                            key={dKey}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setHarmonicResistanceConfig({ direction: dKey })}
                            style={{
                              ...buttonStyle,
                              justifyContent: "center",
                              padding: "2px 4px",
                              fontSize: "8.5px",
                              backgroundColor: active ? "#DBEAFE" : "#FFFFFF",
                              borderColor: active ? "#1D4ED8" : "rgba(74, 120, 102, 0.3)",
                              color: active ? "#1E3A8A" : "#475569",
                              fontWeight: active ? "bold" : "normal",
                            }}
                          >
                            {dLabel}
                          </button>
                        );
                      })}
                    </div>

                    {/* Live Step Preview */}
                    <div
                      style={{
                        fontSize: "8.5px",
                        color: hrStep?.valid ? "#0F766E" : "#B45309",
                        fontWeight: "bold",
                        borderTop: "1px solid rgba(74, 120, 102, 0.18)",
                        paddingTop: "3px",
                      }}
                    >
                      {harmonicResistanceConfig.anchorPrice !== null
                        ? `${harmonicResistanceConfig.anchorKind === "HIGH" ? "H" : harmonicResistanceConfig.anchorKind === "LOW" ? "L" : "Manual"}: ${hrStep?.stepLabel ?? ""}`
                        : "Enter anchor ₹ or click 🧲 Pick"}
                    </div>
                  </div>
                );
              })()}

              {activeOverlayCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    for (const tool of overlayModuleTools) {
                      if (tool.isActive && tool.isActive(GridBridge)) {
                        tool.onClick(GridBridge);
                      }
                    }
                    if (showMechanicalTrend1D) {
                      setShowMechanicalTrend1D(false);
                    }
                    if (showMechanicalTrend2D) {
                      setShowMechanicalTrend2D(false);
                    }
                    if (showMechanicalTrend3D) {
                      setShowMechanicalTrend3D(false);
                    }
                    if (showSwingBalanceLabels) {
                      setShowSwingBalanceLabels(false);
                    }
                    if (showHarmonicResistance) {
                      useGridState.getState().setShowHarmonicResistance(false);
                    }
                    setOverlayVersion((v) => v + 1);
                    MenuBarController.showToast("🧹 Cleared active overlays");
                  }}
                  onContextMenu={onRenameContext("overlays.DELETE_ALL", "Delete All Overlays", "Delete All Overlays Button")}
                  title="Delete / clear all active overlays at once (Right-click to rename)"
                  style={{
                    ...buttonStyle,
                    width: "100%",
                    justifyContent: "center",
                    padding: "5px 8px",
                    marginTop: "2px",
                    fontSize: "9.5px",
                    backgroundColor: "#FEF2F2",
                    borderColor: "#DC2626",
                    color: "#B91C1C",
                    fontWeight: "bold",
                  }}
                >
                  🗑 {getLabel("overlays.DELETE_ALL", "Delete All Overlays")}
                </button>
              )}

              {/* Sub-group C: Four-Sided Axis Rulers */}
              <div
                onContextMenu={onRenameContext("overlays.sec.AXIS_RULERS", "AXIS RULERS", "Axis Rulers Header")}
                title="Right-click to rename"
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#4A7866",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingBottom: "3px",
                  marginTop: "2px",
                }}
              >
                {getLabel("overlays.sec.AXIS_RULERS", "AXIS RULERS")}
              </div>
              <div
                role="group"
                aria-label="Axis Rulers"
                style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "4px" }}
              >
                <button
                  type="button"
                  aria-pressed={showTopAxis}
                  aria-label="Top Axis Ruler"
                  onClick={toggleTopAxis}
                  onContextMenu={onRenameContext("overlays.axis.TOP", "Top", "Top Axis Ruler Toggle")}
                  title="Toggle Top Axis Ruler (Right-click to rename)"
                  style={{
                    ...buttonStyle,
                    padding: "4px 4px",
                    fontSize: "9.5px",
                    justifyContent: "center",
                    minWidth: 0,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    backgroundColor: showTopAxis ? "#E8F5E9" : "#FFFFFF",
                    borderColor: showTopAxis ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: showTopAxis ? "#1B5E20" : "#777",
                    fontWeight: showTopAxis ? "bold" : "normal",
                  }}
                >
                  {getLabel("overlays.axis.TOP", "Top")}
                </button>
                <button
                  type="button"
                  aria-pressed={showBottomAxis}
                  aria-label="Bottom Axis Ruler"
                  onClick={toggleBottomAxis}
                  onContextMenu={onRenameContext("overlays.axis.BTM", "Btm", "Bottom Axis Ruler Toggle")}
                  title="Toggle Bottom Axis Ruler (Right-click to rename)"
                  style={{
                    ...buttonStyle,
                    padding: "4px 4px",
                    fontSize: "9.5px",
                    justifyContent: "center",
                    minWidth: 0,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    backgroundColor: showBottomAxis ? "#E8F5E9" : "#FFFFFF",
                    borderColor: showBottomAxis ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: showBottomAxis ? "#1B5E20" : "#777",
                    fontWeight: showBottomAxis ? "bold" : "normal",
                  }}
                >
                  {getLabel("overlays.axis.BTM", "Btm")}
                </button>
                <button
                  type="button"
                  aria-pressed={showLeftAxis}
                  aria-label="Left Axis Ruler"
                  onClick={toggleLeftAxis}
                  onContextMenu={onRenameContext("overlays.axis.LEFT", "Left", "Left Axis Ruler Toggle")}
                  title="Toggle Left Axis Ruler (Right-click to rename)"
                  style={{
                    ...buttonStyle,
                    padding: "4px 4px",
                    fontSize: "9.5px",
                    justifyContent: "center",
                    minWidth: 0,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    backgroundColor: showLeftAxis ? "#E8F5E9" : "#FFFFFF",
                    borderColor: showLeftAxis ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: showLeftAxis ? "#1B5E20" : "#777",
                    fontWeight: showLeftAxis ? "bold" : "normal",
                  }}
                >
                  {getLabel("overlays.axis.LEFT", "Left")}
                </button>
                <button
                  type="button"
                  aria-pressed={showRightAxis}
                  aria-label="Right Axis Ruler"
                  onClick={toggleRightAxis}
                  onContextMenu={onRenameContext("overlays.axis.RIGHT", "Right", "Right Axis Ruler Toggle")}
                  title="Toggle Right Axis Ruler (Right-click to rename)"
                  style={{
                    ...buttonStyle,
                    padding: "4px 4px",
                    fontSize: "9.5px",
                    justifyContent: "center",
                    minWidth: 0,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    backgroundColor: showRightAxis ? "#E8F5E9" : "#FFFFFF",
                    borderColor: showRightAxis ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: showRightAxis ? "#1B5E20" : "#777",
                    fontWeight: showRightAxis ? "bold" : "normal",
                  }}
                >
                  {getLabel("overlays.axis.RIGHT", "Right")}
                </button>
              </div>
              {(() => {
                const anyAxisVisible = showTopAxis || showBottomAxis || showLeftAxis || showRightAxis;
                return (
                  <button
                    type="button"
                    disabled={!anyAxisVisible}
                    aria-pressed={isAxisTransparent}
                    aria-label="Toggle Transparent Axis Rulers"
                    onClick={toggleAxisTransparency}
                    onContextMenu={onRenameContext(
                      isAxisTransparent ? "overlays.axis.TRANSPARENT" : "overlays.axis.SOLID",
                      isAxisTransparent ? "Transparent Axes" : "Solid Axes",
                      isAxisTransparent ? "Transparent Axes Label" : "Solid Axes Label"
                    )}
                    title={
                      anyAxisVisible
                        ? "Toggle Solid / Transparent Axis Rulers (Right-click to rename)"
                        : "All 4 axis rulers are currently hidden — enable at least one ruler to toggle transparency"
                    }
                    style={{
                      ...buttonStyle,
                      display: "flex",
                      alignItems: "center",
                      width: "100%",
                      justifyContent: "space-between",
                      padding: "4px 8px",
                      fontSize: "9.5px",
                      opacity: anyAxisVisible ? 1 : 0.55,
                      cursor: anyAxisVisible ? "pointer" : "not-allowed",
                      backgroundColor: isAxisTransparent && anyAxisVisible ? "#E8F5E9" : "#FFFFFF",
                      borderColor: isAxisTransparent && anyAxisVisible ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                      color: isAxisTransparent && anyAxisVisible ? "#1B5E20" : "#555",
                      fontWeight: isAxisTransparent && anyAxisVisible ? "bold" : "normal",
                    }}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <span aria-hidden="true">{isAxisTransparent ? "🌓 " : "🌔 "}</span>
                      {isAxisTransparent
                        ? getLabel("overlays.axis.TRANSPARENT", "Transparent Axes")
                        : getLabel("overlays.axis.SOLID", "Solid Axes")}
                    </span>
                    <span style={{ flexShrink: 0 }}>{anyAxisVisible ? "Toggle" : "Hidden"}</span>
                  </button>
                );
              })()}

            </div>
          )}
        </div>

        {/* 2.5. DEDICATED TRANSPARENT OVERLAY SHEET MENU */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setIsMoreMenuOpen(false);
              MenuBarController.toggleFrontline("SHEETS");
            }}
            onContextMenu={onRenameContext("frontline.SHEETS", "Sheet", "Frontline Transparent Sheet Menu")}
            style={MenuBarUISupport.getFrontlinePillStyle({
              active: openMenu === "SHEETS" || isTransparentOverlayEnabled || isMaster360Enabled,
              accentColor: "#0F766E",
              activeBg: "#CCFBF1",
            })}
            title="Transparent Sheet Overlay: General (Sq 52/90/144/Circle 360), Permanent Charts (8–19), Master 360° Circle Chart (Right-click to rename)"
          >
            <span>🪟</span>
            {!barLayout.isCompactViewport && <span>{getLabel("frontline.SHEETS", "Sheet")}</span>}
            {(isTransparentOverlayEnabled || isMaster360Enabled) && (
              <span style={MenuBarUISupport.getBadgeStyle("#0F766E", "#FFFFFF")}>
                {isTransparentOverlayEnabled && isMaster360Enabled
                  ? "2"
                  : isMaster360Enabled
                  ? "360°"
                  : "ON"}
              </span>
            )}
          </button>

          {openMenu === "SHEETS" && (
            <TransparentSheetPopover
              buttonStyle={buttonStyle}
              getLabel={getLabel}
              onRenameContext={onRenameContext}
            />
          )}
        </div>

        {/* 2.6. DEDICATED TIME PERIOD & SEASONAL CYCLES MENU */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setIsMoreMenuOpen(false);
              MenuBarController.toggleFrontline("TIME_CYCLES");
            }}
            onContextMenu={onRenameContext("frontline.TIME_CYCLES", "Cycles", "Frontline Time Cycles Menu")}
            style={MenuBarUISupport.getFrontlinePillStyle({
              active: openMenu === "TIME_CYCLES" || activeTimeCyclesCount > 0,
              accentColor: "#6D28D9",
              activeBg: "#F3E8FF",
            })}
            title="Time Period & Seasonal Cycles: X-Axis Time Mode, Solar/Seasonal, Short-Term Day-Range Shading & Custom Dates (Right-click to rename)"
          >
            <span>🗓</span>
            {!barLayout.isCompactViewport && <span>{getLabel("frontline.TIME_CYCLES", "Cycles")}</span>}
            {activeTimeCyclesCount > 0 && (
              <span style={MenuBarUISupport.getBadgeStyle("#6D28D9", "#FFFFFF")}>
                {activeTimeCyclesCount}
              </span>
            )}
          </button>

          {openMenu === "TIME_CYCLES" && (
            <div
              style={{
                ...MenuBarUISupport.getPopoverStyle({
                  width: "312px",
                  borderColor: "#2E7D32",
                  alignRight: barLayout.isCompactViewport,
                }),
                maxWidth: "calc(100vw - 24px)",
                padding: "9px",
                gap: "7px",
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              {/* Sub-group D: Dual X-Axis Time Display Mode */}
              <div
                onContextMenu={onRenameContext("cycles.sec.XAXIS_MODE", "X-AXIS TIME DISPLAY", "X-Axis Time Display Header")}
                title="Right-click to rename"
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#4A7866",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingBottom: "3px",
                  marginTop: "3px",
                }}
              >
                {getLabel("cycles.sec.XAXIS_MODE", "X-AXIS TIME DISPLAY")}
              </div>
              <div
                role="radiogroup"
                aria-label="X-Axis Time Display"
                style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "4px" }}
              >
                {(
                  [
                    {
                      id: "T_PLUS_ONLY",
                      key: "cycles.xaxis.T_PLUS_ONLY",
                      label: "T+no Only",
                      tooltip: "Display pure K&E inch and T+bar column numbers on the X-axis (Right-click to rename)",
                    },
                    {
                      id: "CALENDAR_DATES",
                      key: "cycles.xaxis.CALENDAR_DATES",
                      label: "Calendar",
                      tooltip: "Display calendar dates / intraday HH:MM times plus active Time-Cycle Key Date pills (Right-click to rename)",
                    },
                  ] as { id: XAxisTimeMode; key: string; label: string; tooltip: string }[]
                ).map((mode) => {
                  const isActive = xAxisTimeMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      onClick={() => setXAxisTimeMode(mode.id)}
                      onContextMenu={onRenameContext(mode.key, mode.label, `X-Axis Time Mode: ${mode.label}`)}
                      title={mode.tooltip}
                      style={{
                        ...buttonStyle,
                        padding: "4px 3px",
                        fontSize: "9px",
                        justifyContent: "center",
                        backgroundColor: isActive ? "#2E7D32" : "#FFFFFF",
                        color: isActive ? "#FFFFFF" : "#2C3E35",
                        borderColor: isActive ? "#1B5E20" : "rgba(74, 120, 102, 0.35)",
                        fontWeight: isActive ? "bold" : "normal",
                      }}
                    >
                      {getLabel(mode.key, mode.label)}
                    </button>
                  );
                })}
              </div>

              {/* Sub-group E: Color-Coded Important Date Highlights (isolated child avoids top-level candles re-renders — P1-11) */}
              <TimeCycleMasterTableSection
                activeSymbol={coordinatorState.activeSymbol}
                xAxisTimeMode={xAxisTimeMode}
                activeTimeCyclesCount={activeImportantDatesCount}
                onSwitchToCalendar={() => setXAxisTimeMode("CALENDAR_DATES")}
                buttonStyle={buttonStyle}
                getLabel={getLabel}
                onRenameContext={onRenameContext}
              />

              {/* Unified Monthly Time Period Zone (isolated child component — P1-17, P2-10, P2-11) */}
              <MonthlyTimePeriodZoneSection
                activeSymbol={coordinatorState.activeSymbol}
                timePerUnit={timePerUnit}
                buttonStyle={buttonStyle}
                getLabel={getLabel}
                onRenameContext={onRenameContext}
              />
            </div>
          )}
        </div>

        {/* 2.7. STANDALONE TIME BY DEGREES (TBD) MENU */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setIsMoreMenuOpen(false);
              MenuBarController.toggleFrontline("TIME_BY_DEGREES");
            }}
            onContextMenu={onRenameContext("frontline.TIME_BY_DEGREES", "TBD", "Frontline Time by Degrees Menu")}
            style={MenuBarUISupport.getFrontlinePillStyle({
              active: openMenu === "TIME_BY_DEGREES" || timeByDegreesEnabled,
              accentColor: "#0369A1",
              activeBg: "#E0F2FE",
            })}
            title="Time by Degrees (Standalone): Solar Ecliptic 360° & 1-Day=1° Time Projections from Birth or Swing Anchors (Right-click to rename)"
          >
            <span>☉</span>
            {!barLayout.isCompactViewport && <span>{getLabel("frontline.TIME_BY_DEGREES", "TBD")}</span>}
            {timeByDegreesEnabled && (
              <span style={MenuBarUISupport.getBadgeStyle("#0369A1", "#FFFFFF")}>
                ON
              </span>
            )}
          </button>

          {openMenu === "TIME_BY_DEGREES" && (
            <TimeByDegreesPopover
              onClose={() => useGridState.getState().setActiveToolbarPanel("NONE")}
              getLabel={getLabel}
              onRenameContext={onRenameContext}
            />
          )}
        </div>

        {/* 3. DEDICATED SCALING CONTROL & POPOVER (⚖ ₹/sq) */}
        <div style={{ position: "relative" }}>
          <button
            type="button"
            aria-expanded={openMenu === "SCALING"}
            aria-haspopup="dialog"
            onClick={() => {
              setIsMoreMenuOpen(false);
              MenuBarController.toggleFrontline("SCALING");
            }}
            onContextMenu={onRenameContext("frontline.SCALING", "Scale", "Frontline Scaling Menu")}
            style={{
              ...MenuBarUISupport.getFrontlinePillStyle({
                active: openMenu === "SCALING" || customScaleLocked || scaleLockMode === "CUSTOM" || !autoFitY,
                accentColor: customScaleLocked || scaleLockMode === "CUSTOM" || !autoFitY ? "#B45309" : "#1B5E20",
                activeBg: customScaleLocked || scaleLockMode === "CUSTOM" || !autoFitY ? "#FEF3C7" : "#E8F5E9",
              }),
              minWidth: "112px",
              maxWidth: "152px",
              overflow: "hidden",
              fontVariantNumeric: "tabular-nums",
              justifyContent: "center",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
            title={`Scaling (${customScaleLocked || scaleLockMode === "CUSTOM" || !autoFitY ? "CUSTOM LOCKED" : "Auto-Fit"}): Direct ₹/sq scale, step adjustments, Custom vs Auto-Fit lock & Gann harmonic presets (Right-click to rename)`}
          >
            <span>⚖</span>
            {hasCustomLabel("frontline.SCALING") && !barLayout.isCompactViewport && (
              <span>{getLabel("frontline.SCALING", "Scale")}</span>
            )}
            <span>
              ₹{Number((Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25).toFixed(4))}/sq
            </span>
            <span
              style={{
                fontSize: "8px",
                fontWeight: "bold",
                padding: "1px 3px",
                minWidth: "30px",
                textAlign: "center",
                borderRadius: "3px",
                backgroundColor:
                  customScaleLocked || scaleLockMode === "CUSTOM" || !autoFitY
                    ? "rgba(217, 119, 6, 0.18)"
                    : "rgba(46, 125, 50, 0.14)",
                color:
                  customScaleLocked || scaleLockMode === "CUSTOM" || !autoFitY
                    ? "#92400E"
                    : "#1B5E20",
              }}
            >
              {customScaleLocked || scaleLockMode === "CUSTOM" || !autoFitY ? "🔒" : "AUTO"}
            </span>
          </button>

          {openMenu === "SCALING" && (
            <ScalingPopover
              onClose={() => setOpenMenu("NONE")}
              onZoomIn={handleZoomIn}
              onZoomOut={handleZoomOut}
              getLabel={getLabel}
              onRenameContext={onRenameContext}
            />
          )}
        </div>

        {/* 3-Tier Manual Seeds Popover (src/modules/manual-seeds/SeedPopover.tsx) */}
        {isSeedModalOpen && (
          <SeedPopover
            onClose={() => setIsSeedModalOpen(false)}
            activeSymbol={coordinatorState.activeSymbol}
            currentTimeframe={coordinatorState.activeTimeframe}
            getLabel={getLabel}
            onRenameContext={onRenameContext}
          />
        )}
      </div>

      <div style={MenuBarUISupport.getHairlineDividerStyle()} />

      {/* Ultra-Compact Right Utility Cluster: ▶ Latest | ⛶ Zen | ⋯ Workspace More */}
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: "3px", flexShrink: 0 }}>
        <button
          onClick={() => jumpToLatest(window.innerWidth, window.innerHeight)}
          style={MenuBarUISupport.getFrontlinePillStyle({
            active: true,
            iconOnly: true,
          })}
          title="Jump to Latest Bar (Auto-Center with Future Space Buffer)"
        >
          ▶
        </button>

        {onToggleZenMode && (
          <button
            type="button"
            onClick={() => {
              setIsMoreMenuOpen(false);
              MenuBarController.closeAll();
              onToggleZenMode();
            }}
            style={MenuBarUISupport.getFrontlinePillStyle({
              iconOnly: true,
            })}
            title="Zen / Full-Canvas Focus Mode: hides toolbar & secondary strips (Esc to exit)"
          >
            ⛶
          </button>
        )}

        <div ref={moreMenuRef} style={{ position: "relative", display: "inline-flex" }}>
        <button
          type="button"
          aria-expanded={isMoreMenuOpen}
          aria-haspopup="menu"
          aria-label="Workspace and Vault actions"
          onClick={() => {
            MenuBarController.closeAll();
            setIsMoreMenuOpen((prev) => !prev);
          }}
          style={MenuBarUISupport.getFrontlinePillStyle({
            active: isMoreMenuOpen,
            iconOnly: true,
          })}
          title="Workspace & Vault Actions (Vault Backup, Reload Vault, Reset Scale, Clear Data)"
        >
          ⋯
        </button>

        {isMoreMenuOpen && (
          <div style={MenuBarUISupport.getPopoverStyle({ width: "240px", alignRight: true })}>
            <div style={{ fontSize: "8.5px", fontWeight: "bold", color: "#546E7A", letterSpacing: "0.4px", textTransform: "uppercase" }}>
              Workspace &amp; Vault
            </div>

            <button
              onClick={() => {
                setIsMoreMenuOpen(false);
                closeAllToolbarPanels();
                setIsRenameManagerOpen(true);
              }}
              style={{
                ...buttonStyle,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                padding: "6px 8px",
                backgroundColor: "#ECFDF5",
                borderColor: "#047857",
                color: "#047857",
                fontWeight: "bold",
              }}
              title="Rename frontline menu buttons and any shelf component (asks for confirmation before saving)"
            >
              <span>✏️ Rename Menus &amp; Items</span>
              <span style={{ fontSize: "9px", opacity: 0.8 }}>
                {customLabelCount > 0 ? `${customLabelCount} custom` : "Edit"}
              </span>
            </button>

            {onOpenVaultBackup && (
              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  closeAllToolbarPanels();
                  onOpenVaultBackup();
                }}
                style={{
                  ...buttonStyle,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  width: "100%",
                  padding: "6px 8px",
                  backgroundColor: "#E8F5E9",
                  borderColor: "#2E7D32",
                  color: "#1B5E20",
                  fontWeight: "bold",
                }}
              >
                <span>🛡️ Vault Backup</span>
                <span style={{ fontSize: "9px", opacity: 0.75 }}>Open</span>
              </button>
            )}

            <button
              onClick={async () => {
                setIsMoreMenuOpen(false);
                // Preserve unsaved workspace & Undo/Redo history across same-symbol vault refresh (P1-8)
                const before = useGridState.getState();
                const prevSym = before.activeSymbol;
                const savedUndo = [...before.undoStack];
                const savedRedo = [...before.redoStack];
                DataDisplayCoordinator.saveActiveWorkspaceIfLoaded();
                let inboxMsg = "";
                try {
                  if (typeof window !== "undefined" && typeof window.pywebview?.api?.process_drop_inbox === "function") {
                    const syncRes = await window.pywebview.api.process_drop_inbox();
                    if (syncRes?.rows > 0) {
                      inboxMsg = `⚡ Ingested ${syncRes.rows} new bars from inbox`;
                    }
                  }
                } catch (syncErr) {
                  console.warn("[Reload Vault] process_drop_inbox warning:", syncErr);
                }
                const reloadRes = await DataDisplayCoordinator.initializeStartupData();
                if (inboxMsg) {
                  MenuBarController.showToast(inboxMsg);
                }
                const after = useGridState.getState();
                if (
                  reloadRes?.success &&
                  !reloadRes.superseded &&
                  after.activeSymbol === prevSym &&
                  after.candles.length > 0 &&
                  after.undoStack.length === 0 &&
                  after.redoStack.length === 0 &&
                  (savedUndo.length > 0 || savedRedo.length > 0)
                ) {
                  useGridState.setState({ undoStack: savedUndo, redoStack: savedRedo });
                }
              }}
              disabled={isVaultLoading}
              style={{
                ...buttonStyle,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                padding: "6px 8px",
                backgroundColor: isVaultLoading ? "#EEE" : "#E8F0FE",
                borderColor: "#1967D2",
                color: "#1967D2",
                fontWeight: "bold",
              }}
            >
              <span>🏛️ {isVaultLoading ? "Loading..." : "Reload Vault"}</span>
              <span style={{ fontSize: "9px", opacity: 0.75 }}>Sync</span>
            </button>

            <button
              onClick={() => {
                setIsMoreMenuOpen(false);
                MenuBarController.resetActiveScriptToPureBarGraph(coordinatorState.activeSymbol);
              }}
              style={{
                ...buttonStyle,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                padding: "6px 8px",
                backgroundColor: "#FFFBEB",
                borderColor: "#D97706",
                color: "#92400E",
                fontWeight: "bold",
              }}
              title={`Reset only ${coordinatorState.activeSymbol} back to a pure bar graph (all tools/overlays/seeds OFF) without affecting other scripts`}
            >
              <span>🧼 Reset Script to Pure Bar</span>
              <span style={{ fontSize: "9px", opacity: 0.75 }}>Fresh</span>
            </button>

            <button
              onClick={() => {
                setIsMoreMenuOpen(false);
                try {
                  localStorage.removeItem("grid-state-storage");
                  localStorage.removeItem("gann-grid-state");
                } catch {
                  // ignore
                }
                useGridState.getState().resetScale();
              }}
              style={{
                ...buttonStyle,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                padding: "6px 8px",
                backgroundColor: "#FFF5F5",
                borderColor: "#E57373",
                color: "#C62828",
                fontWeight: "bold",
              }}
            >
              <span>🧹 Reset Scale</span>
              <span style={{ fontSize: "9px", opacity: 0.75 }}>Reset</span>
            </button>

            {hasCandles && (
              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  DataDisplayCoordinator.clearAll();
                  clearAllData();
                  useGridState.getState().setCandles([]);
                  useGridState.getState().setSwingPoints([]);
                }}
                style={{
                  ...buttonStyle,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  width: "100%",
                  padding: "6px 8px",
                  backgroundColor: "#FFFFFF",
                  borderColor: "rgba(198, 40, 40, 0.40)",
                  color: "#C62828",
                }}
              >
                <span>🗑 Clear Chart Data</span>
                <span style={{ fontSize: "9px", opacity: 0.75 }}>Clear</span>
              </button>
            )}
          </div>
        )}
        </div>
      </div>
      </>
      )}

      {/* Quick Rename Dialog (Right-Click any frontline menu or shelf component) */}
      <QuickRenameDialog
        target={quickRenameTarget}
        onClose={() => setQuickRenameTarget(null)}
        onConfirmed={(msg) => MenuBarController.showToast(msg)}
      />

      {/* Full Rename Menus & Components Manager Modal */}
      <RenameMenuManagerModal
        isOpen={isRenameManagerOpen}
        onClose={() => setIsRenameManagerOpen(false)}
        extraItems={[
          ...actionModuleTools.map(
            (t): MenuLabelDefinition => ({
              key: `tools.module.${t.id}`,
              group: "TOOLS",
              defaultLabel: t.label,
              description: `Analysis Tool (${t.moduleId})`,
            })
          ),
          ...overlayModuleTools
            .filter((t) => t.id !== "toggle-gann-swings-v2")
            .map(
              (t): MenuLabelDefinition => ({
                key: `overlays.module.${t.id}`,
                group: "OVERLAYS",
                defaultLabel: t.label,
                description: `Overlay Plugin (${t.moduleId})`,
              })
            ),
          ...OverlaySheetRegistry.getState().generalSheets
            .filter((g) => g.isCustom)
            .map(
              (g): MenuLabelDefinition => ({
                key: `sheets.${g.id}`,
                group: "SHEETS",
                defaultLabel: g.label,
                description: `Custom General Overlay Sheet (${g.units}×${g.units})`,
              })
            ),
          ...OverlaySheetRegistry.getState().permanentSizes
            .filter((n) => !DEFAULT_PERMANENT_SIZES.includes(n))
            .map(
              (n): MenuLabelDefinition => ({
                key: `sheets.PERM_${n}`,
                group: "SHEETS",
                defaultLabel: String(n),
                description: `Custom Permanent Chart Overlay (${n}×${n})`,
              })
            ),
          ...TimeframeRegistry.getIntradayIntervals()
            .filter((tf) => TimeframeRegistry.isCustomInterval(tf))
            .map(
              (tf): MenuLabelDefinition => ({
                key: `timeframe.${tf}`,
                group: "TIMEFRAME",
                defaultLabel: formatIntervalDisplayLabel(tf),
                description: `Custom User Intraday Timeframe (${tf})`,
              })
            ),
        ]}
        onConfirmed={(msg) => MenuBarController.showToast(msg)}
      />
    </div>

    {/* Floating Action Toast hoisted to App.tsx so Undo/Redo & Vault Sync remain visible in Zen Mode (Phase B) */}
    </>
  );
};

const buttonStyle: React.CSSProperties = {
  backgroundColor: "#FFFFFF",
  border: "1px solid rgba(74, 120, 102, 0.40)",
  color: "#2C3E35",
  padding: "4px 8px",
  fontSize: "11px",
  fontFamily: "'Courier New', Courier, monospace",
  cursor: "pointer",
  borderRadius: 3,
  transition: "all 0.15s ease",
};
