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
import {
  IMPORTANT_DATE_COLORS,
  ImportantDateCategory,
  XAxisTimeMode,
  MonthlyImportantMode,
  GANN_12_MONTH_CHANGE_TABLE,
  computeImportantDateMarkers,
  computeTimeCycleTableSummary,
  SHORT_TERM_RANGE_SPECS,
  formatShortDate,
  sanitizeIsoAnchorDate,
} from "../modules/time-cycles";
import {
  OverlaySheetRegistry,
  resolveGeneralSheetSpec,
  OVERLAY_PRICE_MULTIPLIERS,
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
  if (lineDrawings.length === 0) return null;
  const activeTf = timePerUnit || "1D";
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
      {lineDrawings.map((ln, idx) => {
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
              onClick={(e) => {
                e.stopPropagation();
                useGridState.getState().deleteLineDrawing(ln.id);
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
  const customPinnedDates = useGridState((s) => s.customPinnedDates);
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
        SHORT_TERM: true,
        SEASONAL: true,
        INTERMEDIATE_SEASONAL: true,
        ANNIVERSARY: true,
        LONG_DURATION: true,
        CUSTOM_PINNED: true,
      },
      customPinnedDates,
      timePerUnit,
      activeSymbol,
      circleDegreeAnchorDate,
    });
    return computeTimeCycleTableSummary(markers);
  }, [candles, lowestSeed, highestSeed, tieredSeeds, customPinnedDates, timePerUnit, activeSymbol, circleDegreeAnchorDate]);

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
        ["SEASONAL", "INTERMEDIATE_SEASONAL", "LONG_DURATION", "SHORT_TERM", "ANNIVERSARY", "CUSTOM_PINNED"] as ImportantDateCategory[]
      ).map((cat) => {
        const info = IMPORTANT_DATE_COLORS[cat];
        const isOn = importantDateToggles[cat];
        const summary = timeCycleSummary[cat];
        const matchCount = summary?.count ?? 0;
        const nextDateStr = summary?.nextDate || "—";
        const catKey = `cycles.cat.${cat}`;
        const applyUserCircleDate = () => {
          const clean = sanitizeIsoAnchorDate(circleAnchorDraft);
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

interface DraftingToolbarProps {
  onOpenVaultBackup?: () => void;
  onToggleZenMode?: () => void;
}

export const DraftingToolbar: React.FC<DraftingToolbarProps> = ({
  onOpenVaultBackup,
  onToggleZenMode,
}) => {
  // Granular Isolated Zustand Selectors (DELTA-P0-02 Remediation)
  const zoomAt = useGridState((s) => s.zoomAt);
  const jumpToLatest = useGridState((s) => s.jumpToLatest);
  const chartMode = useGridState((s) => s.chartMode);
  const setChartMode = useGridState((s) => s.setChartMode);
  const showSwingVisualizer = useGridState((s) => s.showSwingVisualizer);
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
  const vaultSyncBadge = useGridState((s) => s.vaultSyncBadge);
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
  const shortTermRanges = useGridState((s) => s.shortTermRanges);
  const toggleShortTermRange = useGridState((s) => s.toggleShortTermRange);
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
  }, [monthlyImportantLookbackMonths]);
  const customPinnedDates = useGridState((s) => s.customPinnedDates);
  const addCustomPinnedDate = useGridState((s) => s.addCustomPinnedDate);
  const deleteCustomPinnedDate = useGridState((s) => s.deleteCustomPinnedDate);
  const addCustomPinnedDatesBatch = useGridState((s) => s.addCustomPinnedDatesBatch);
  const clearCustomPinnedDates = useGridState((s) => s.clearCustomPinnedDates);
  const isCustomDatePickMode = useGridState((s) => s.isCustomDatePickMode);
  const setCustomDatePickMode = useGridState((s) => s.setCustomDatePickMode);
  const timePerUnit = useGridState((s) => s.timePerUnit);
  const transparentOverlay = useGridState((s) => s.transparentOverlay);
  const updateTransparentOverlay = useGridState((s) => s.updateTransparentOverlay);
  const master360Circle = useGridState((s) => s.master360Circle);
  const toggleMaster360Circle = useGridState((s) => s.toggleMaster360Circle);
  const updateMaster360Circle = useGridState((s) => s.updateMaster360Circle);
  const lineDrawingsCount = useGridState((s) => s.lineDrawings.length);
  const activeLineTool = useGridState((s) => s.activeLineTool);
  const selectedLineId = useGridState((s) => s.selectedLineId);
  const measurementScaleMode = useGridState((s) => s.measurementScaleMode);

  const [pinDateInput, setPinDateInput] = useState("");
  const [pinLabelInput, setPinLabelInput] = useState("");
  const [customDateMode, setCustomDateMode] = useState<"MANUAL" | "FROM_GRAPH">("MANUAL");
  const [multiDateLines, setMultiDateLines] = useState("");
  const [customPermN, setCustomPermN] = useState("");
  const [customPermError, setCustomPermError] = useState<string | null>(null);
  const [customGenInput, setCustomGenInput] = useState("");
  const [customGenError, setCustomGenError] = useState<string | null>(null);
  const [sheetRegistryState, setSheetRegistryState] = useState(() => OverlaySheetRegistry.getState());
  const [customOverlayMult, setCustomOverlayMult] = useState("");
  const [customTfInput, setCustomTfInput] = useState("");
  const [customTfError, setCustomTfError] = useState<string | null>(null);
  const {
    intervals: intradayIntervals,
    hasHiddenPresets: hasHiddenIntradayPresets,
    isCustomInterval,
  } = useIntradayIntervals();
  type DropdownMenuKey = "NONE" | "TIMEFRAME" | "TOOLS" | "LINES" | "OVERLAYS" | "SHEETS" | "TIME_CYCLES" | "SCALING";
  const isSeedModalOpen = activeToolbarPanel === "SEEDS";
  const openMenu: DropdownMenuKey =
    activeToolbarPanel === "TIMEFRAME" ||
    activeToolbarPanel === "TOOLS" ||
    activeToolbarPanel === "LINES" ||
    activeToolbarPanel === "OVERLAYS" ||
    activeToolbarPanel === "SHEETS" ||
    activeToolbarPanel === "TIME_CYCLES" ||
    activeToolbarPanel === "SCALING"
      ? activeToolbarPanel
      : "NONE";


  const [isBarCollapsed, setIsBarCollapsed] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isRenameManagerOpen, setIsRenameManagerOpen] = useState(false);
  const [quickRenameTarget, setQuickRenameTarget] = useState<QuickRenameTarget | null>(null);
  const [, setOverlayVersion] = useState(0);

  // Re-render toolbar immediately whenever any modular overlay (3-Day Swings, Genesis Nodes, Octave Levels) toggles ON/OFF
  useEffect(() => {
    return GridBridge.onOverlayChange(() => {
      setOverlayVersion((v) => v + 1);
    });
  }, []);

  // Re-render Transparent Sheet popover when user adds, deletes, or resets custom General / Permanent buttons
  useEffect(() => {
    return OverlaySheetRegistry.subscribe(() => {
      setSheetRegistryState(OverlaySheetRegistry.getState());
    });
  }, []);

  // Clear transient sheet validation errors whenever the SHEETS popover closes (P2-3)
  useEffect(() => {
    if (openMenu !== "SHEETS") {
      setCustomGenError(null);
      setCustomPermError(null);
    }
  }, [openMenu]);

  const { getLabel, getDefaultLabel, hasCustomLabel, customCount: customLabelCount } = useMenuLabels();

  const onRenameContext = (key: string, fallbackDefault?: string, contextTitle?: string) => (
    e: React.MouseEvent
  ) => {
    e.preventDefault();
    e.stopPropagation();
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

  // Dedicated UI Support Team layout observer: broadcasts live --gann-toolbar-bottom / --gann-toolbar-left
  const barLayout = useMenuBarLayout(toolbarRef, showTopAxis, showLeftAxis, isBarCollapsed);

  // Close tiny utility popover (More) on outside click or Escape
  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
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

  // Count active visual overlays for quick badge readout (reactively tracks Zustand showSwingVisualizer)
  const activeOverlayCount =
    (showSwingVisualizer ? 1 : 0) +
    overlayModuleTools.filter(
      (t) => t.id !== "toggle-gann-swings-v2" && (t.isActive ? t.isActive(GridBridge) : false)
    ).length;

  const activeMonthlyZoneCount = Object.values(monthlyZoneToggles).filter(Boolean).length;
  const activeTimeCyclesCount =
    Object.values(importantDateToggles).filter(Boolean).length + activeMonthlyZoneCount;

  const [coordinatorState, setCoordinatorState] = useState(DataDisplayCoordinator.getState());

  useEffect(() => {
    return DataDisplayCoordinator.subscribe((s) => setCoordinatorState({ ...s }));
  }, []);

  // Keep useGridState.activeSymbol in sync and hydrate disk seeds on startup & script switch
  useEffect(() => {
    const sym = (coordinatorState.activeSymbol || "NIFTY 50").trim().toUpperCase();
    setActiveSymbolInStore(sym);
    hydrateTieredSeedsFromDisk(sym);
    const t = setTimeout(() => hydrateTieredSeedsFromDisk(sym), 120);
    return () => clearTimeout(t);
  }, [coordinatorState.activeSymbol, setActiveSymbolInStore, hydrateTieredSeedsFromDisk]);

  const [isVaultLoading, setIsVaultLoading] = useState(false);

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
          padding: isBarCollapsed ? "0 7px" : "0 6px",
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
      {/* Compact Symbol & Timeframe Capsule (TradingView Supercharts Style) */}
      <div style={{ display: "flex", alignItems: "center", gap: "3px", flexShrink: 0 }}>
        <select
          value={coordinatorState.activeSymbol}
          onChange={async (e) => {
            const sym = e.target.value;
            if (sym) {
              setIsVaultLoading(true);
              try {
                await DataDisplayCoordinator.setSeries(sym);
              } finally {
                setIsVaultLoading(false);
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
            backgroundColor: "rgba(255, 255, 255, 0.88)",
            color: "#1B5E20",
            border: "1px solid rgba(74, 120, 102, 0.42)",
            borderRadius: "5px",
            cursor: "pointer",
            outline: "none",
          }}
          title={
            coordinatorState.metadata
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
              setIsSeedModalOpen(false);
              setOpenMenu((prev) => (prev === "TOOLS" ? "NONE" : "TOOLS"));
            }}
            onContextMenu={onRenameContext("frontline.TOOLS", "Tools", "Frontline Tools Menu")}
            style={MenuBarUISupport.getFrontlinePillStyle({
              active: openMenu === "TOOLS" || isAnglePanelOpen,
              armed: isAngleDrawMode,
            })}
            title="Tools Shelf: Gann Angles (8*1–1*8) & Analysis Tools (Right-click to rename)"
          >
            🛠 {getLabel("frontline.TOOLS", "Tools")}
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
                  onContextMenu={onRenameContext("tools.sub.ANALYSIS", "(c) Analysis Tools", "Tools Sub-Shelf (c) Header")}
                  title="Right-click to rename"
                  style={{ fontSize: "8.5px", fontWeight: "bold", color: "#37474F", letterSpacing: "0.4px", textTransform: "uppercase" }}
                >
                  {getLabel("tools.sub.ANALYSIS", "(c) Analysis Tools")}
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
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "3px" }}>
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
                        onClick={() => MenuBarController.removeSelectedLine()}
                        title="Delete the currently selected line (or press Delete)"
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
                        🗑 Delete Selected
                      </button>
                    )}
                    {lineDrawingsCount > 0 && (
                      <button
                        onClick={() => MenuBarController.clearAllLines()}
                        title="Delete all independent lines (undoable with Ctrl+Z)"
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
                        Delete All ({lineDrawingsCount})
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
          onClick={() => {
            setOpenMenu("NONE");
            setIsSeedModalOpen((prev) => !prev);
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

        {/* Fixed-Width Transactional Undo (Ctrl+Z) & Redo (Ctrl+Y / Ctrl+Shift+Z) — zero bar resize */}
        <button
          disabled={undoStack.length === 0}
          onClick={() => MenuBarController.executeUndo()}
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
          <span>↩</span>
          <span style={MenuBarUISupport.getHistoryCountBadgeStyle(undoStack.length > 0, "#D97706")}>
            {undoStack.length}
          </span>
        </button>

        <button
          disabled={redoStack.length === 0}
          onClick={() => MenuBarController.executeRedo()}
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
          <span>↪</span>
          <span style={MenuBarUISupport.getHistoryCountBadgeStyle(redoStack.length > 0, "#0F766E")}>
            {redoStack.length}
          </span>
        </button>

        {/* 2. DEDICATED OVERLAYS SECTION */}
        <div style={{ position: "relative" }}>
          <button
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
                ...MenuBarUISupport.getPopoverStyle({ width: "312px", borderColor: "#2E7D32" }),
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
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px" }}>
                {modes.map((m) => {
                  const isActive = chartMode === m.id;
                  const modeKey = `overlays.mode.${m.id}`;
                  const defaultLabel = m.id === "HYBRID_CANDLE_SWING" ? "Hybrid" : m.label;
                  return (
                    <button
                      key={m.id}
                      onClick={() => setChartMode(m.id)}
                      onContextMenu={onRenameContext(modeKey, defaultLabel, `Chart Display Mode: ${defaultLabel}`)}
                      title={`Switch chart display to ${defaultLabel} (Right-click to rename)`}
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

              {activeOverlayCount > 0 && (
                <button
                  onClick={() => {
                    for (const tool of overlayModuleTools) {
                      if (tool.isActive && tool.isActive(GridBridge)) {
                        tool.onClick(GridBridge);
                      }
                    }
                    setOverlayVersion((v) => v + 1);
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
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "4px" }}>
                <button
                  onClick={toggleTopAxis}
                  onContextMenu={onRenameContext("overlays.axis.TOP", "Top", "Top Axis Ruler Toggle")}
                  title="Toggle Top Axis Ruler (Right-click to rename)"
                  style={{
                    ...buttonStyle,
                    padding: "4px 4px",
                    fontSize: "9.5px",
                    justifyContent: "center",
                    backgroundColor: showTopAxis ? "#E8F5E9" : "#FFFFFF",
                    borderColor: showTopAxis ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: showTopAxis ? "#1B5E20" : "#777",
                    fontWeight: showTopAxis ? "bold" : "normal",
                  }}
                >
                  {getLabel("overlays.axis.TOP", "Top")}
                </button>
                <button
                  onClick={toggleBottomAxis}
                  onContextMenu={onRenameContext("overlays.axis.BTM", "Btm", "Bottom Axis Ruler Toggle")}
                  title="Toggle Bottom Axis Ruler (Right-click to rename)"
                  style={{
                    ...buttonStyle,
                    padding: "4px 4px",
                    fontSize: "9.5px",
                    justifyContent: "center",
                    backgroundColor: showBottomAxis ? "#E8F5E9" : "#FFFFFF",
                    borderColor: showBottomAxis ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: showBottomAxis ? "#1B5E20" : "#777",
                    fontWeight: showBottomAxis ? "bold" : "normal",
                  }}
                >
                  {getLabel("overlays.axis.BTM", "Btm")}
                </button>
                <button
                  onClick={toggleLeftAxis}
                  onContextMenu={onRenameContext("overlays.axis.LEFT", "Left", "Left Axis Ruler Toggle")}
                  title="Toggle Left Axis Ruler (Right-click to rename)"
                  style={{
                    ...buttonStyle,
                    padding: "4px 4px",
                    fontSize: "9.5px",
                    justifyContent: "center",
                    backgroundColor: showLeftAxis ? "#E8F5E9" : "#FFFFFF",
                    borderColor: showLeftAxis ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: showLeftAxis ? "#1B5E20" : "#777",
                    fontWeight: showLeftAxis ? "bold" : "normal",
                  }}
                >
                  {getLabel("overlays.axis.LEFT", "Left")}
                </button>
                <button
                  onClick={toggleRightAxis}
                  onContextMenu={onRenameContext("overlays.axis.RIGHT", "Right", "Right Axis Ruler Toggle")}
                  title="Toggle Right Axis Ruler (Right-click to rename)"
                  style={{
                    ...buttonStyle,
                    padding: "4px 4px",
                    fontSize: "9.5px",
                    justifyContent: "center",
                    backgroundColor: showRightAxis ? "#E8F5E9" : "#FFFFFF",
                    borderColor: showRightAxis ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: showRightAxis ? "#1B5E20" : "#777",
                    fontWeight: showRightAxis ? "bold" : "normal",
                  }}
                >
                  {getLabel("overlays.axis.RIGHT", "Right")}
                </button>
              </div>
              <button
                onClick={toggleAxisTransparency}
                onContextMenu={onRenameContext(
                  isAxisTransparent ? "overlays.axis.TRANSPARENT" : "overlays.axis.SOLID",
                  isAxisTransparent ? "Transparent Axes" : "Solid Axes",
                  isAxisTransparent ? "Transparent Axes Label" : "Solid Axes Label"
                )}
                title="Toggle Solid / Transparent Axis Rulers (Right-click to rename)"
                style={{
                  ...buttonStyle,
                  display: "flex",
                  alignItems: "center",
                  width: "100%",
                  justifyContent: "space-between",
                  padding: "4px 8px",
                  fontSize: "9.5px",
                  backgroundColor: isAxisTransparent ? "#E8F5E9" : "#FFFFFF",
                  borderColor: isAxisTransparent ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                  color: isAxisTransparent ? "#1B5E20" : "#555",
                  fontWeight: isAxisTransparent ? "bold" : "normal",
                }}
              >
                <span>
                  {isAxisTransparent
                    ? `🌓 ${getLabel("overlays.axis.TRANSPARENT", "Transparent Axes")}`
                    : `🌔 ${getLabel("overlays.axis.SOLID", "Solid Axes")}`}
                </span>
                <span>Toggle</span>
              </button>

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
              active: openMenu === "SHEETS" || transparentOverlay.enabled || master360Circle.enabled,
              accentColor: "#0F766E",
              activeBg: "#CCFBF1",
            })}
            title="Transparent Sheet Overlay: General (Sq 52/90/144/Circle 360), Permanent Charts (8–19), Master 360° Circle Chart (Right-click to rename)"
          >
            <span>🪟</span>
            {!barLayout.isCompactViewport && <span>{getLabel("frontline.SHEETS", "Sheet")}</span>}
            {(transparentOverlay.enabled || master360Circle.enabled) && (
              <span style={MenuBarUISupport.getBadgeStyle("#0F766E", "#FFFFFF")}>ON</span>
            )}
          </button>

          {openMenu === "SHEETS" && (
            <div
              style={{
                ...MenuBarUISupport.getPopoverStyle({
                  width: "276px",
                  borderColor: "#0F766E",
                }),
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              <div
                onContextMenu={onRenameContext("sheets.sec.GENERAL", "GENERAL OVERLAY SHEETS", "General Overlay Sheets Header")}
                title="Right-click to rename"
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#0F766E",
                  borderBottom: "1px solid rgba(15, 118, 110, 0.25)",
                  paddingBottom: "3px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <span>{getLabel("sheets.sec.GENERAL", "GENERAL OVERLAY SHEETS")}</span>
                <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                  {OverlaySheetRegistry.isGeneralCustomized() && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        OverlaySheetRegistry.resetGeneralSheets();
                        if (
                          transparentOverlay.enabled &&
                          transparentOverlay.mode === "GENERAL" &&
                          !OverlaySheetRegistry.getGeneralSheetById(transparentOverlay.generalType)
                        ) {
                          updateTransparentOverlay({ enabled: false });
                        }
                        setCustomGenError(null);
                      }}
                      title="Restore default General Overlay Sheets (Sq 52, 90, 144, Circle 360)"
                      style={{
                        border: "1px solid rgba(15, 118, 110, 0.35)",
                        backgroundColor: "#F0FDFA",
                        color: "#0F766E",
                        borderRadius: "3px",
                        padding: "1px 4px",
                        fontSize: "8px",
                        cursor: "pointer",
                        fontFamily: "'Courier New', Courier, monospace",
                      }}
                    >
                      ↺ Reset
                    </button>
                  )}
                  <span style={{ fontSize: "8.5px", fontWeight: "normal", color: "#546E7A" }}>
                    {transparentOverlay.enabled
                      ? transparentOverlay.mode === "PERMANENT"
                        ? `Perm ${transparentOverlay.permanentSize}×${transparentOverlay.permanentSize}`
                        : resolveGeneralSheetSpec(transparentOverlay.generalType).shortLabel
                      : "OFF"}
                  </span>
                </div>
              </div>

              {sheetRegistryState.generalSheets.length === 0 ? (
                <div style={{ fontSize: "9px", color: "#64748B", fontStyle: "italic", padding: "3px 2px" }}>
                  No general sheets — add a custom size below or click Reset.
                </div>
              ) : (
                sheetRegistryState.generalSheets.map((spec) => {
                  const st = spec.id;
                  const stKey = `sheets.${st}`;
                  const isActive =
                    transparentOverlay.enabled &&
                    transparentOverlay.mode === "GENERAL" &&
                    transparentOverlay.generalType === st;
                  return (
                    <div key={st} style={{ display: "flex", gap: "3px", alignItems: "stretch" }}>
                      <button
                        onClick={() => {
                          if (isActive) {
                            updateTransparentOverlay({ enabled: false });
                          } else {
                            updateTransparentOverlay({
                              enabled: true,
                              mode: "GENERAL",
                              generalType: st,
                            });
                          }
                        }}
                        onContextMenu={onRenameContext(stKey, spec.label, `Overlay Sheet: ${spec.label}`)}
                        title={`${spec.desc} (Right-click to rename)`}
                        style={{
                          ...buttonStyle,
                          flex: 1,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "6px 8px",
                          fontSize: "10px",
                          backgroundColor: isActive ? "#0F766E" : "#FFFFFF",
                          color: isActive ? "#FFFFFF" : "#1E2A24",
                          borderColor: isActive ? "#0F766E" : "rgba(15, 118, 110, 0.35)",
                          fontWeight: isActive ? "bold" : "normal",
                        }}
                      >
                        <span>{getLabel(stKey, spec.label)}</span>
                        <span style={{ fontSize: "9px", opacity: isActive ? 1 : 0.72 }}>
                          {isActive ? "✓ ON" : st === "CIRCLE360" ? "360°" : `${spec.units}×${spec.units}`}
                        </span>
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          OverlaySheetRegistry.deleteGeneralSheet(st);
                          if (isActive) {
                            updateTransparentOverlay({ enabled: false });
                          }
                        }}
                        title={`Delete ${spec.label} button`}
                        style={{
                          ...buttonStyle,
                          width: "24px",
                          padding: "0",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "11px",
                          fontWeight: "bold",
                          backgroundColor: "#FEF2F2",
                          color: "#B91C1C",
                          borderColor: "rgba(185, 28, 28, 0.35)",
                        }}
                      >
                        ×
                      </button>
                    </div>
                  );
                })
              )}

              {/* Add Custom General Overlay Sheet */}
              <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
                <input
                  type="text"
                  placeholder="Add Sq (e.g. 72, 120, 240)"
                  value={customGenInput}
                  onChange={(e) => {
                    setCustomGenInput(e.target.value);
                    if (customGenError) setCustomGenError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      const res = OverlaySheetRegistry.addGeneralSheet(customGenInput);
                      if (res.ok && res.item) {
                        updateTransparentOverlay({
                          enabled: true,
                          mode: "GENERAL",
                          generalType: res.item.id,
                        });
                        setCustomGenInput("");
                        setCustomGenError(null);
                      } else {
                        setCustomGenError(res.error || "Enter a square size (4–1000)");
                      }
                    }
                  }}
                  style={{
                    flex: 1,
                    padding: "3px 6px",
                    fontSize: "9.5px",
                    fontFamily: "'Courier New', Courier, monospace",
                    border: "1px solid rgba(15, 118, 110, 0.45)",
                    borderRadius: "3px",
                  }}
                />
                <button
                  onClick={() => {
                    const res = OverlaySheetRegistry.addGeneralSheet(customGenInput);
                    if (res.ok && res.item) {
                      updateTransparentOverlay({
                        enabled: true,
                        mode: "GENERAL",
                        generalType: res.item.id,
                      });
                      setCustomGenInput("");
                      setCustomGenError(null);
                    } else {
                      setCustomGenError(res.error || "Enter a square size (4–1000)");
                    }
                  }}
                  title="Add custom General Overlay Sheet button"
                  style={{
                    ...buttonStyle,
                    padding: "3px 8px",
                    fontSize: "9px",
                    backgroundColor: "#F0FDFA",
                    borderColor: "#0F766E",
                    color: "#0F766E",
                    fontWeight: "bold",
                  }}
                >
                  + Add
                </button>
              </div>
              {customGenError && (
                <div style={{ fontSize: "8.5px", color: "#B91C1C", marginTop: "-3px" }}>
                  {customGenError}
                </div>
              )}

              {/* PERMANENT CHART (N×N): 8, 9, 10, 12, 16, 19 (361), User Custom */}
              <div
                onContextMenu={onRenameContext("sheets.sec.PERMANENT", "PERMANENT CHART (N×N)", "Permanent Chart Header")}
                title="Right-click to rename"
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#1D4ED8",
                  borderBottom: "1px solid rgba(29, 78, 216, 0.22)",
                  paddingBottom: "3px",
                  marginTop: "4px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <span>{getLabel("sheets.sec.PERMANENT", "PERMANENT CHART (N×N)")}</span>
                <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                  {OverlaySheetRegistry.isPermanentCustomized() && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        OverlaySheetRegistry.resetPermanentSizes();
                        const nextPerms = OverlaySheetRegistry.getState().permanentSizes;
                        if (
                          transparentOverlay.enabled &&
                          transparentOverlay.mode === "PERMANENT" &&
                          !nextPerms.includes(transparentOverlay.permanentSize)
                        ) {
                          updateTransparentOverlay({ enabled: false });
                        }
                        setCustomPermError(null);
                      }}
                      title="Restore default Permanent Chart buttons (8, 9, 10, 12, 16, 19)"
                      style={{
                        border: "1px solid rgba(29, 78, 216, 0.35)",
                        backgroundColor: "#EFF6FF",
                        color: "#1D4ED8",
                        borderRadius: "3px",
                        padding: "1px 4px",
                        fontSize: "8px",
                        cursor: "pointer",
                        fontFamily: "'Courier New', Courier, monospace",
                      }}
                    >
                      ↺ Reset
                    </button>
                  )}
                  <span style={{ fontSize: "8.5px", fontWeight: "normal", color: "#546E7A" }}>
                    {transparentOverlay.enabled && transparentOverlay.mode === "PERMANENT"
                      ? `${transparentOverlay.permanentSize}² = ${transparentOverlay.permanentSize * transparentOverlay.permanentSize}`
                      : "N×N / Custom"}
                  </span>
                </div>
              </div>

              {sheetRegistryState.permanentSizes.length === 0 ? (
                <div style={{ fontSize: "9px", color: "#64748B", fontStyle: "italic", padding: "3px 2px" }}>
                  No permanent sizes — add N below or click Reset.
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "4px" }}>
                  {sheetRegistryState.permanentSizes.map((n) => {
                    const isActive =
                      transparentOverlay.enabled &&
                      transparentOverlay.mode === "PERMANENT" &&
                      transparentOverlay.permanentSize === n;
                    return (
                      <div key={n} style={{ display: "flex", alignItems: "stretch" }}>
                        <button
                          onClick={() => {
                            if (isActive) {
                              updateTransparentOverlay({ enabled: false });
                            } else {
                              updateTransparentOverlay({
                                enabled: true,
                                mode: "PERMANENT",
                                permanentSize: n,
                              });
                            }
                          }}
                          title={`Permanent Chart ${n}×${n} = ${n * n}`}
                          style={{
                            ...buttonStyle,
                            flex: 1,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "5px 4px",
                            fontSize: "9.5px",
                            borderTopRightRadius: 0,
                            borderBottomRightRadius: 0,
                            backgroundColor: isActive ? "#1D4ED8" : "#FFFFFF",
                            color: isActive ? "#FFFFFF" : "#1E2A24",
                            borderColor: isActive ? "#1D4ED8" : "rgba(29, 78, 216, 0.35)",
                            fontWeight: isActive ? "bold" : "normal",
                          }}
                        >
                          <span>{n}</span>
                          <span style={{ fontSize: "7.5px", opacity: isActive ? 1 : 0.72 }}>
                            {n * n}
                          </span>
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            OverlaySheetRegistry.deletePermanentSize(n);
                            if (isActive) {
                              updateTransparentOverlay({ enabled: false });
                            }
                          }}
                          title={`Delete Permanent ${n}×${n} button`}
                          style={{
                            ...buttonStyle,
                            width: "17px",
                            padding: "0",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "10px",
                            fontWeight: "bold",
                            borderLeft: "none",
                            borderTopLeftRadius: 0,
                            borderBottomLeftRadius: 0,
                            backgroundColor: "#FEF2F2",
                            color: "#B91C1C",
                            borderColor: "rgba(185, 28, 28, 0.35)",
                          }}
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Add Custom Permanent Chart N×N Button */}
              <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
                <input
                  type="number"
                  min={4}
                  max={500}
                  step={1}
                  placeholder="Add N (e.g. 24, 27, 36)"
                  value={customPermN}
                  onChange={(e) => {
                    setCustomPermN(e.target.value);
                    if (customPermError) setCustomPermError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      const res = OverlaySheetRegistry.addPermanentSize(customPermN);
                      if (res.ok && res.size) {
                        updateTransparentOverlay({
                          enabled: true,
                          mode: "PERMANENT",
                          permanentSize: res.size,
                          priceMultiplier: 1,
                        });
                        setCustomPermN("");
                        setCustomPermError(null);
                      } else {
                        setCustomPermError(res.error || "Enter N between 4 and 500");
                      }
                    }
                  }}
                  style={{
                    flex: 1,
                    padding: "3px 6px",
                    fontSize: "9.5px",
                    fontFamily: "'Courier New', Courier, monospace",
                    border: "1px solid rgba(29, 78, 216, 0.45)",
                    borderRadius: "3px",
                  }}
                />
                <button
                  onClick={() => {
                    const res = OverlaySheetRegistry.addPermanentSize(customPermN);
                    if (res.ok && res.size) {
                      updateTransparentOverlay({
                        enabled: true,
                        mode: "PERMANENT",
                        permanentSize: res.size,
                        priceMultiplier: 1,
                      });
                      setCustomPermN("");
                      setCustomPermError(null);
                    } else {
                      setCustomPermError(res.error || "Enter N between 4 and 500");
                    }
                  }}
                  title="Add custom Permanent Chart (N×N) button"
                  style={{
                    ...buttonStyle,
                    padding: "3px 8px",
                    fontSize: "9px",
                    backgroundColor: "#EFF6FF",
                    borderColor: "#1D4ED8",
                    color: "#1D4ED8",
                    fontWeight: "bold",
                  }}
                >
                  + Add
                </button>
              </div>
              {customPermError && (
                <div style={{ fontSize: "8.5px", color: "#B91C1C", marginTop: "-3px" }}>
                  {customPermError}
                </div>
              )}

              {/* Script-Adaptive Price-Unit Multiplier (N × ₹/sq × Multiplier) */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "3px",
                  paddingTop: "4px",
                  borderTop: "1px solid rgba(15, 118, 110, 0.20)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: "8.5px",
                    color: "#37474F",
                  }}
                >
                  <span style={{ fontWeight: "bold" }}>Price Multiplier:</span>
                  <span style={{ fontWeight: "bold", color: "#0F766E" }}>
                    ×{transparentOverlay.priceMultiplier} (₹{Math.round(pricePerUnit * transparentOverlay.priceMultiplier * 10000) / 10000}/sq)
                  </span>
                </div>
                <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
                  {OVERLAY_PRICE_MULTIPLIERS.map((m) => {
                    const isActive = Math.abs(transparentOverlay.priceMultiplier - m) < 0.0001;
                    return (
                      <button
                        key={m}
                        onClick={() => updateTransparentOverlay({ priceMultiplier: m })}
                        style={{
                          ...buttonStyle,
                          padding: "3px 8px",
                          fontSize: "8.5px",
                          backgroundColor: isActive ? "#0F766E" : "#FFFFFF",
                          color: isActive ? "#FFFFFF" : "#1E2A24",
                          borderColor: isActive ? "#0F766E" : "rgba(15, 118, 110, 0.35)",
                          fontWeight: isActive ? "bold" : "normal",
                        }}
                      >
                        {m}x
                      </button>
                    );
                  })}
                  <input
                    type="number"
                    step="any"
                    min={0.01}
                    placeholder="Custom (e.g. 2)"
                    value={customOverlayMult}
                    onChange={(e) => setCustomOverlayMult(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        const v = parseFloat(customOverlayMult);
                        if (Number.isFinite(v) && v > 0) {
                          updateTransparentOverlay({ priceMultiplier: v });
                          setCustomOverlayMult("");
                        }
                      }
                    }}
                    style={{
                      flex: 1,
                      minWidth: "60px",
                      padding: "3px 5px",
                      fontSize: "8.5px",
                      fontFamily: "'Courier New', Courier, monospace",
                      border: "1px solid rgba(15, 118, 110, 0.45)",
                      borderRadius: "3px",
                    }}
                    title="Enter custom Price-Unit Multiplier and press Set or Enter"
                  />
                  <button
                    onClick={() => {
                      const v = parseFloat(customOverlayMult);
                      if (Number.isFinite(v) && v > 0) {
                        updateTransparentOverlay({ priceMultiplier: v });
                        setCustomOverlayMult("");
                      }
                    }}
                    style={{
                      ...buttonStyle,
                      padding: "3px 7px",
                      fontSize: "8.5px",
                      backgroundColor: "#CCFBF1",
                      borderColor: "#0F766E",
                      color: "#0F766E",
                      fontWeight: "bold",
                    }}
                    title="Apply custom Price Multiplier"
                  >
                    Custom
                  </button>
                </div>
              </div>

              {/* Compact W.D. Gann Edge-to-Edge Tiling Controls: Time [1x 2x 3x +] | Price [1x 2x 3x +] */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                  paddingTop: "4px",
                  borderTop: "1px solid rgba(15, 118, 110, 0.18)",
                  fontSize: "8.5px",
                  color: "#37474F",
                }}
              >
                {/* Time Repeat Row */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3px" }}>
                  <span style={{ fontWeight: "bold", minWidth: "38px" }}>Time:</span>
                  <div style={{ display: "flex", alignItems: "center", gap: "3px", flex: 1, justifyContent: "flex-end" }}>
                    {[1, 2, 3].map((r) => {
                      const active = (transparentOverlay.timeRepeat ?? 1) === r;
                      return (
                        <button
                          key={`t-${r}`}
                          onClick={() => updateTransparentOverlay({ timeRepeat: r })}
                          title={`Extend overlay ${r}x East in Time (edge-to-edge identical squares)`}
                          style={{
                            ...buttonStyle,
                            padding: "2px 6px",
                            fontSize: "8.5px",
                            backgroundColor: active ? "#0F766E" : "#FFFFFF",
                            color: active ? "#FFFFFF" : "#1E2A24",
                            borderColor: active ? "#0F766E" : "rgba(15, 118, 110, 0.35)",
                            fontWeight: active ? "bold" : "normal",
                          }}
                        >
                          {r}x
                        </button>
                      );
                    })}
                    {(transparentOverlay.timeRepeat ?? 1) > 3 && (
                      <span
                        style={{
                          padding: "2px 6px",
                          fontSize: "8.5px",
                          fontWeight: "bold",
                          borderRadius: "3px",
                          backgroundColor: "#0F766E",
                          color: "#FFFFFF",
                          border: "1px solid #0F766E",
                        }}
                      >
                        {transparentOverlay.timeRepeat}x
                      </span>
                    )}
                    <button
                      onClick={() =>
                        updateTransparentOverlay({
                          timeRepeat: Math.max(1, (transparentOverlay.timeRepeat ?? 1) - 1),
                        })
                      }
                      disabled={(transparentOverlay.timeRepeat ?? 1) <= 1}
                      title="Remove -1 Time layer (minimum 1x)"
                      style={{
                        ...buttonStyle,
                        padding: "2px 7px",
                        fontSize: "9.5px",
                        fontWeight: "bold",
                        backgroundColor: "#F0FDFA",
                        color: "#0F766E",
                        borderColor: "#0F766E",
                        opacity: (transparentOverlay.timeRepeat ?? 1) <= 1 ? 0.45 : 1,
                        cursor: (transparentOverlay.timeRepeat ?? 1) <= 1 ? "not-allowed" : "pointer",
                      }}
                    >
                      −
                    </button>
                    <button
                      onClick={() =>
                        updateTransparentOverlay({
                          timeRepeat: Math.min(12, (transparentOverlay.timeRepeat ?? 1) + 1),
                        })
                      }
                      disabled={(transparentOverlay.timeRepeat ?? 1) >= 12}
                      title="Add +1 Time layer East (up to 12x, edge-to-edge)"
                      style={{
                        ...buttonStyle,
                        padding: "2px 7px",
                        fontSize: "9.5px",
                        fontWeight: "bold",
                        backgroundColor: "#CCFBF1",
                        color: "#0F766E",
                        borderColor: "#0F766E",
                        opacity: (transparentOverlay.timeRepeat ?? 1) >= 12 ? 0.45 : 1,
                        cursor: (transparentOverlay.timeRepeat ?? 1) >= 12 ? "not-allowed" : "pointer",
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Price Repeat Row */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3px" }}>
                  <span style={{ fontWeight: "bold", minWidth: "38px" }}>Price:</span>
                  <div style={{ display: "flex", alignItems: "center", gap: "3px", flex: 1, justifyContent: "flex-end" }}>
                    {[1, 2, 3].map((r) => {
                      const active = (transparentOverlay.priceRepeat ?? 1) === r;
                      return (
                        <button
                          key={`p-${r}`}
                          onClick={() => updateTransparentOverlay({ priceRepeat: r })}
                          title={`Extend overlay ${r}x North/South in Price (same ₹/sq, clamped >= ₹0)`}
                          style={{
                            ...buttonStyle,
                            padding: "2px 6px",
                            fontSize: "8.5px",
                            backgroundColor: active ? "#1D4ED8" : "#FFFFFF",
                            color: active ? "#FFFFFF" : "#1E2A24",
                            borderColor: active ? "#1D4ED8" : "rgba(29, 78, 216, 0.35)",
                            fontWeight: active ? "bold" : "normal",
                          }}
                        >
                          {r}x
                        </button>
                      );
                    })}
                    {(transparentOverlay.priceRepeat ?? 1) > 3 && (
                      <span
                        style={{
                          padding: "2px 6px",
                          fontSize: "8.5px",
                          fontWeight: "bold",
                          borderRadius: "3px",
                          backgroundColor: "#1D4ED8",
                          color: "#FFFFFF",
                          border: "1px solid #1D4ED8",
                        }}
                      >
                        {transparentOverlay.priceRepeat}x
                      </span>
                    )}
                    <button
                      onClick={() =>
                        updateTransparentOverlay({
                          priceRepeat: Math.max(1, (transparentOverlay.priceRepeat ?? 1) - 1),
                        })
                      }
                      disabled={(transparentOverlay.priceRepeat ?? 1) <= 1}
                      title="Remove -1 Price layer (minimum 1x)"
                      style={{
                        ...buttonStyle,
                        padding: "2px 7px",
                        fontSize: "9.5px",
                        fontWeight: "bold",
                        backgroundColor: "#EFF6FF",
                        color: "#1D4ED8",
                        borderColor: "#1D4ED8",
                        opacity: (transparentOverlay.priceRepeat ?? 1) <= 1 ? 0.45 : 1,
                        cursor: (transparentOverlay.priceRepeat ?? 1) <= 1 ? "not-allowed" : "pointer",
                      }}
                    >
                      −
                    </button>
                    <button
                      onClick={() =>
                        updateTransparentOverlay({
                          priceRepeat: Math.min(12, (transparentOverlay.priceRepeat ?? 1) + 1),
                        })
                      }
                      disabled={(transparentOverlay.priceRepeat ?? 1) >= 12}
                      title="Add +1 Price layer North/South (up to 12x, clamped >= ₹0)"
                      style={{
                        ...buttonStyle,
                        padding: "2px 7px",
                        fontSize: "9.5px",
                        fontWeight: "bold",
                        backgroundColor: "#DBEAFE",
                        color: "#1D4ED8",
                        borderColor: "#1D4ED8",
                        opacity: (transparentOverlay.priceRepeat ?? 1) >= 12 ? 0.45 : 1,
                        cursor: (transparentOverlay.priceRepeat ?? 1) >= 12 ? "not-allowed" : "pointer",
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* Compact Optional Toggles: 1/16ths + Circle 360 √P Angular Levels */}
              <div style={{ display: "flex", gap: "4px" }}>
                <button
                  onClick={() =>
                    updateTransparentOverlay({ showSixteenths: !transparentOverlay.showSixteenths })
                  }
                  style={{
                    ...buttonStyle,
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "3px 6px",
                    fontSize: "8.5px",
                    backgroundColor: transparentOverlay.showSixteenths ? "#CCFBF1" : "#FFFFFF",
                    borderColor: transparentOverlay.showSixteenths ? "#0F766E" : "rgba(74, 120, 102, 0.30)",
                    color: transparentOverlay.showSixteenths ? "#0F766E" : "#555",
                    fontWeight: transparentOverlay.showSixteenths ? "bold" : "normal",
                  }}
                >
                  <span>1/16ths</span>
                  <span>{transparentOverlay.showSixteenths ? "ON" : "OFF"}</span>
                </button>
                {transparentOverlay.mode === "GENERAL" &&
                  transparentOverlay.generalType === "CIRCLE360" && (
                    <button
                      onClick={() =>
                        updateTransparentOverlay({
                          circleSqrtLevels: !(transparentOverlay.circleSqrtLevels !== false),
                        })
                      }
                      title="Square-Root (√P) angular price steps: 45°=0.25, 90°=0.50, 180°=1.00, 360°=2.00"
                      style={{
                        ...buttonStyle,
                        flex: 1,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "3px 6px",
                        fontSize: "8.5px",
                        backgroundColor:
                          transparentOverlay.circleSqrtLevels !== false ? "#EEF2FF" : "#FFFFFF",
                        borderColor:
                          transparentOverlay.circleSqrtLevels !== false
                            ? "#4338CA"
                            : "rgba(74, 120, 102, 0.30)",
                        color:
                          transparentOverlay.circleSqrtLevels !== false ? "#312E81" : "#555",
                        fontWeight:
                          transparentOverlay.circleSqrtLevels !== false ? "bold" : "normal",
                      }}
                    >
                      <span>√P 45°–360°</span>
                      <span>{transparentOverlay.circleSqrtLevels !== false ? "ON" : "OFF"}</span>
                    </button>
                  )}
              </div>

              {/* Clean Opacity Slider (15% - 60%) */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "9px",
                  color: "#37474F",
                  paddingTop: "4px",
                  borderTop: "1px solid rgba(15, 118, 110, 0.20)",
                }}
              >
                <span style={{ whiteSpace: "nowrap", fontWeight: "bold" }}>Opacity:</span>
                <input
                  type="range"
                  min={15}
                  max={60}
                  step={5}
                  value={Math.round(transparentOverlay.opacity * 100)}
                  onChange={(e) =>
                    updateTransparentOverlay({ opacity: Number(e.target.value) / 100 })
                  }
                  style={{ flex: 1, accentColor: "#0F766E", cursor: "pointer" }}
                />
                <span style={{ width: "28px", textAlign: "right", fontWeight: "bold", color: "#0F766E" }}>
                  {Math.round(transparentOverlay.opacity * 100)}%
                </span>
              </div>

              {transparentOverlay.enabled && (
                <button
                  onClick={() =>
                    updateTransparentOverlay({ enabled: false, timeRepeat: 1, priceRepeat: 1 })
                  }
                  title="Delete / remove the active Transparent Overlay Sheet and reset tiling"
                  style={{
                    ...buttonStyle,
                    width: "100%",
                    justifyContent: "center",
                    padding: "4px 6px",
                    fontSize: "9px",
                    backgroundColor: "#FEF2F2",
                    borderColor: "#DC2626",
                    color: "#B91C1C",
                    fontWeight: "bold",
                  }}
                >
                  🗑 Delete Overlay Sheet
                </button>
              )}

              {/* INTEGRATED MASTER SHEET: Master Chart 360 Circle */}
              <div
                style={{
                  marginTop: "2px",
                  paddingTop: "6px",
                  borderTop: "1.5px solid rgba(4, 120, 87, 0.30)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "5px",
                }}
              >
                <div
                  onContextMenu={onRenameContext("sheets.sec.MASTER360", "MASTER 360° CIRCLE CHART", "Master 360 Circle Header")}
                  title="Right-click to rename"
                  style={{
                    fontSize: "9.5px",
                    fontWeight: "bold",
                    color: "#047857",
                    borderBottom: "1px solid rgba(4, 120, 87, 0.22)",
                    paddingBottom: "3px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <span>{getLabel("sheets.sec.MASTER360", "MASTER 360° CIRCLE CHART")}</span>
                  <span style={{ fontSize: "8.5px", fontWeight: "normal", color: "#546E7A" }}>
                    {master360Circle.enabled
                      ? `${master360Circle.scaleFactor ?? 1}× • ${master360Circle.timeRepeat ?? 1}×${master360Circle.priceRepeat ?? 1}`
                      : "OFF"}
                  </span>
                </div>

                <button
                  onClick={() => toggleMaster360Circle()}
                  onContextMenu={onRenameContext("sheets.MASTER360", "Master Chart 360 Circle", "Master Chart 360 Circle Toggle")}
                  title="W.D. Gann Master 360° Circle Chart attached to Quadrant I and ₹/sq scale. (Right-click to rename)"
                  style={{
                    ...buttonStyle,
                    display: "flex",
                    alignItems: "center",
                    width: "100%",
                    justifyContent: "space-between",
                    padding: "6px 10px",
                    fontSize: "10px",
                    backgroundColor: master360Circle.enabled ? "#047857" : "#FFFFFF",
                    color: master360Circle.enabled ? "#FFFFFF" : "#1E2A24",
                    borderColor: master360Circle.enabled ? "#047857" : "rgba(4, 120, 87, 0.40)",
                    fontWeight: master360Circle.enabled ? "bold" : "normal",
                  }}
                >
                  <span>{getLabel("sheets.MASTER360", "Master Chart 360 Circle")}</span>
                  <span style={{ fontSize: "9px", opacity: master360Circle.enabled ? 1 : 0.72 }}>
                    {master360Circle.enabled ? "✓ ON" : "360°"}
                  </span>
                </button>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "8.5px",
                    color: "#312E81",
                  }}
                >
                  <span style={{ whiteSpace: "nowrap", fontWeight: "bold" }}>360 Opacity:</span>
                  <input
                    type="range"
                    min={15}
                    max={60}
                    step={5}
                    value={Math.round(master360Circle.opacity * 100)}
                    onChange={(e) =>
                      updateMaster360Circle({ opacity: Number(e.target.value) / 100 })
                    }
                    style={{ flex: 1, accentColor: "#312E81", cursor: "pointer" }}
                  />
                  <span style={{ width: "28px", textAlign: "right", fontWeight: "bold", color: "#312E81" }}>
                    {Math.round(master360Circle.opacity * 100)}%
                  </span>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "4px",
                    fontSize: "8.5px",
                    color: "#312E81",
                  }}
                >
                  <span style={{ whiteSpace: "nowrap", fontWeight: "bold" }}>360 Size:</span>
                  {([1, 2, 4, 5] as const).map((sf) => {
                    const isSf = (master360Circle.scaleFactor ?? 1) === sf;
                    return (
                      <button
                        key={sf}
                        onClick={() => updateMaster360Circle({ scaleFactor: sf })}
                        title={`Isotropic 1:1 grid scale (${sf}× = ${72 * sf}×${72 * sf} squares per 360° cycle)`}
                        style={{
                          ...buttonStyle,
                          flex: 1,
                          justifyContent: "center",
                          padding: "2px 4px",
                          fontSize: "8.5px",
                          backgroundColor: isSf ? "#312E81" : "#FFFFFF",
                          color: isSf ? "#FFFFFF" : "#312E81",
                          borderColor: isSf ? "#312E81" : "rgba(67, 56, 202, 0.35)",
                          fontWeight: isSf ? "bold" : "normal",
                        }}
                      >
                        {sf}×
                      </button>
                    );
                  })}
                </div>

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "3px",
                    fontSize: "7.8px",
                    padding: "3px 5px",
                    borderRadius: "3px",
                    backgroundColor: "#F8FAFC",
                    border: "1px solid rgba(30, 41, 59, 0.16)",
                    fontWeight: "bold",
                  }}
                  title="Color code for Master Chart 360 Circle lines"
                >
                  <span style={{ color: "#047857" }}>□ 360 Box</span>
                  <span style={{ color: "#78350F" }}>━ H</span>
                  <span style={{ color: "#1D4ED8" }}>┃ V</span>
                  <span style={{ color: "#0E7490" }}>╋ 1/3,2/3</span>
                  <span style={{ color: "#EA580C" }}>╳ 45°</span>
                  <span style={{ color: "#DC2626" }}>━ 180°</span>
                </div>

                {/* Edge-to-Edge Cycle Repeat Controls (+ / −) for Master 360 Circle: Price (Y after 360°) & Time (X) */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "3px",
                    paddingTop: "3px",
                    borderTop: "1px solid rgba(67, 56, 202, 0.18)",
                    fontSize: "8.5px",
                    color: "#312E81",
                  }}
                >
                  {/* Price (Y-Axis) 360° Cycle Repeat */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3px" }}>
                    <span style={{ fontWeight: "bold", minWidth: "44px" }}>Y-Cycle:</span>
                    <div style={{ display: "flex", alignItems: "center", gap: "3px", flex: 1, justifyContent: "flex-end" }}>
                      {[1, 2, 3].map((r) => {
                        const active = (master360Circle.priceRepeat ?? 1) === r;
                        return (
                          <button
                            key={`m360-p-${r}`}
                            onClick={() => updateMaster360Circle({ priceRepeat: r })}
                            title={`Stack ${r}× vertical 360° cycles along Y-axis (repeats after 360°)`}
                            style={{
                              ...buttonStyle,
                              padding: "2px 5px",
                              fontSize: "8.5px",
                              backgroundColor: active ? "#312E81" : "#FFFFFF",
                              color: active ? "#FFFFFF" : "#1E2A24",
                              borderColor: active ? "#312E81" : "rgba(67, 56, 202, 0.35)",
                              fontWeight: active ? "bold" : "normal",
                            }}
                          >
                            {r}x
                          </button>
                        );
                      })}
                      {(master360Circle.priceRepeat ?? 1) > 3 && (
                        <span
                          style={{
                            padding: "2px 5px",
                            fontSize: "8.5px",
                            fontWeight: "bold",
                            borderRadius: "3px",
                            backgroundColor: "#312E81",
                            color: "#FFFFFF",
                            border: "1px solid #312E81",
                          }}
                        >
                          {master360Circle.priceRepeat}x
                        </span>
                      )}
                      <button
                        onClick={() =>
                          updateMaster360Circle({
                            priceRepeat: Math.max(1, (master360Circle.priceRepeat ?? 1) - 1),
                          })
                        }
                        disabled={(master360Circle.priceRepeat ?? 1) <= 1}
                        title="Subtract −1 vertical 360° cycle on Y-axis (min 1x)"
                        style={{
                          ...buttonStyle,
                          padding: "2px 7px",
                          fontSize: "9.5px",
                          fontWeight: "bold",
                          backgroundColor: "#EEF2FF",
                          color: "#312E81",
                          borderColor: "#312E81",
                          opacity: (master360Circle.priceRepeat ?? 1) <= 1 ? 0.45 : 1,
                          cursor: (master360Circle.priceRepeat ?? 1) <= 1 ? "not-allowed" : "pointer",
                        }}
                      >
                        −
                      </button>
                      <button
                        onClick={() =>
                          updateMaster360Circle({
                            priceRepeat: Math.min(12, (master360Circle.priceRepeat ?? 1) + 1),
                          })
                        }
                        disabled={(master360Circle.priceRepeat ?? 1) >= 12}
                        title="Add +1 vertical 360° cycle above 360° on Y-axis (up to 12x)"
                        style={{
                          ...buttonStyle,
                          padding: "2px 7px",
                          fontSize: "9.5px",
                          fontWeight: "bold",
                          backgroundColor: "#E0E7FF",
                          color: "#312E81",
                          borderColor: "#312E81",
                          opacity: (master360Circle.priceRepeat ?? 1) >= 12 ? 0.45 : 1,
                          cursor: (master360Circle.priceRepeat ?? 1) >= 12 ? "not-allowed" : "pointer",
                        }}
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Time (X-Axis) Sheet Repeat */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3px" }}>
                    <span style={{ fontWeight: "bold", minWidth: "44px" }}>X-Cycle:</span>
                    <div style={{ display: "flex", alignItems: "center", gap: "3px", flex: 1, justifyContent: "flex-end" }}>
                      {[1, 2, 3].map((r) => {
                        const active = (master360Circle.timeRepeat ?? 1) === r;
                        return (
                          <button
                            key={`m360-t-${r}`}
                            onClick={() => updateMaster360Circle({ timeRepeat: r })}
                            title={`Lay ${r}× sheets edge-to-edge East along X-axis`}
                            style={{
                              ...buttonStyle,
                              padding: "2px 5px",
                              fontSize: "8.5px",
                              backgroundColor: active ? "#312E81" : "#FFFFFF",
                              color: active ? "#FFFFFF" : "#1E2A24",
                              borderColor: active ? "#312E81" : "rgba(67, 56, 202, 0.35)",
                              fontWeight: active ? "bold" : "normal",
                            }}
                          >
                            {r}x
                          </button>
                        );
                      })}
                      {(master360Circle.timeRepeat ?? 1) > 3 && (
                        <span
                          style={{
                            padding: "2px 5px",
                            fontSize: "8.5px",
                            fontWeight: "bold",
                            borderRadius: "3px",
                            backgroundColor: "#312E81",
                            color: "#FFFFFF",
                            border: "1px solid #312E81",
                          }}
                        >
                          {master360Circle.timeRepeat}x
                        </span>
                      )}
                      <button
                        onClick={() =>
                          updateMaster360Circle({
                            timeRepeat: Math.max(1, (master360Circle.timeRepeat ?? 1) - 1),
                          })
                        }
                        disabled={(master360Circle.timeRepeat ?? 1) <= 1}
                        title="Subtract −1 horizontal sheet on X-axis (min 1x)"
                        style={{
                          ...buttonStyle,
                          padding: "2px 7px",
                          fontSize: "9.5px",
                          fontWeight: "bold",
                          backgroundColor: "#EEF2FF",
                          color: "#312E81",
                          borderColor: "#312E81",
                          opacity: (master360Circle.timeRepeat ?? 1) <= 1 ? 0.45 : 1,
                          cursor: (master360Circle.timeRepeat ?? 1) <= 1 ? "not-allowed" : "pointer",
                        }}
                      >
                        −
                      </button>
                      <button
                        onClick={() =>
                          updateMaster360Circle({
                            timeRepeat: Math.min(12, (master360Circle.timeRepeat ?? 1) + 1),
                          })
                        }
                        disabled={(master360Circle.timeRepeat ?? 1) >= 12}
                        title="Add +1 horizontal sheet East along X-axis (up to 12x)"
                        style={{
                          ...buttonStyle,
                          padding: "2px 7px",
                          fontSize: "9.5px",
                          fontWeight: "bold",
                          backgroundColor: "#E0E7FF",
                          color: "#312E81",
                          borderColor: "#312E81",
                          opacity: (master360Circle.timeRepeat ?? 1) >= 12 ? 0.45 : 1,
                          cursor: (master360Circle.timeRepeat ?? 1) >= 12 ? "not-allowed" : "pointer",
                        }}
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                {master360Circle.enabled && (
                  <button
                    onClick={() =>
                      updateMaster360Circle({ enabled: false, timeRepeat: 1, priceRepeat: 1 })
                    }
                    title="Delete / remove the active Master Chart 360 Circle overlay and reset cycles"
                    style={{
                      ...buttonStyle,
                      width: "100%",
                      justifyContent: "center",
                      padding: "4px 6px",
                      fontSize: "9px",
                      backgroundColor: "#FEF2F2",
                      borderColor: "#DC2626",
                      color: "#B91C1C",
                      fontWeight: "bold",
                    }}
                  >
                    🗑 Delete Master 360 Circle
                  </button>
                )}
              </div>

              {transparentOverlay.enabled && master360Circle.enabled && (
                <button
                  onClick={() => {
                    updateTransparentOverlay({ enabled: false, timeRepeat: 1, priceRepeat: 1 });
                    updateMaster360Circle({ enabled: false, timeRepeat: 1, priceRepeat: 1 });
                  }}
                  title="Delete / remove all active Transparent Sheets at once"
                  style={{
                    ...buttonStyle,
                    width: "100%",
                    justifyContent: "center",
                    padding: "5px 6px",
                    fontSize: "9px",
                    backgroundColor: "#B91C1C",
                    borderColor: "#991B1B",
                    color: "#FFFFFF",
                    fontWeight: "bold",
                  }}
                >
                  🗑 Delete All Overlay Sheets
                </button>
              )}
            </div>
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
                }),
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
                activeTimeCyclesCount={activeTimeCyclesCount}
                onSwitchToCalendar={() => setXAxisTimeMode("CALENDAR_DATES")}
                buttonStyle={buttonStyle}
                getLabel={getLabel}
                onRenameContext={onRenameContext}
              />

              {/* Dedicated Short-Term Correction Day-Range Highlighter Pill Strip */}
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
                  onContextMenu={onRenameContext("cycles.sec.SHORT_TERM", "SHORT-TERM DAY-RANGE SHADING", "Short-Term Shading Header")}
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
                  <span>{getLabel("cycles.sec.SHORT_TERM", "SHORT-TERM DAY-RANGE SHADING")}</span>
                  <span style={{ fontWeight: "normal", opacity: 0.85 }}>Dashed Band</span>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                  {SHORT_TERM_RANGE_SPECS.map((spec) => {
                    const active = shortTermRanges[spec.id];
                    return (
                      <button
                        key={spec.id}
                        onClick={() => toggleShortTermRange(spec.id)}
                        title={spec.desc}
                        style={{
                          ...buttonStyle,
                          flex: "1 1 auto",
                          justifyContent: "center",
                          padding: "3px 6px",
                          fontSize: "8.5px",
                          backgroundColor: active ? "#FEF3C7" : "#FFFFFF",
                          borderColor: active ? "#D97706" : "rgba(217, 119, 6, 0.35)",
                          color: active ? "#92400E" : "#555",
                          fontWeight: active ? "bold" : "normal",
                        }}
                      >
                        {active ? "✓ " : ""}
                        {spec.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Unified Monthly Time Period Zone (Core 10 | 1–15–EOM | Complete 12-Mo Table — Strictly 1D Chart Only) */}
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
                    onBlur={() => setMonthlyImportantLookbackMonths(Number(monthlyLookbackDraft))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        setMonthlyImportantLookbackMonths(Number(monthlyLookbackDraft));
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
                    onClick={() => setMonthlyImportantLookbackMonths(Number(monthlyLookbackDraft))}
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

              {/* Two-Mode Custom Date Insertion Control (Manual Entry | From Graph 1M -> 1W -> 1D) */}
              <div
                style={{
                  marginTop: "3px",
                  paddingTop: "5px",
                  borderTop: "1px solid rgba(190, 24, 93, 0.25)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "5px",
                }}
              >
                <div
                  onContextMenu={onRenameContext("cycles.sec.CUSTOM_DATES", "CUSTOM PINNED DATES", "Custom Pinned Dates Header")}
                  title="Right-click to rename"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: "8.5px",
                    fontWeight: "bold",
                    color: "#BE185D",
                  }}
                >
                  <span>{getLabel("cycles.sec.CUSTOM_DATES", "CUSTOM PINNED DATES")} ({customPinnedDates.length})</span>
                  {customPinnedDates.length > 0 && (
                    <button
                      onClick={() => clearCustomPinnedDates()}
                      style={{
                        background: "none",
                        border: "none",
                        color: "#B91C1C",
                        cursor: "pointer",
                        fontSize: "8.5px",
                        fontWeight: "bold",
                        fontFamily: "'Courier New', Courier, monospace",
                        padding: 0,
                      }}
                      title="Remove all custom pinned dates"
                    >
                      Clear All
                    </button>
                  )}
                </div>

                {/* Mode Switch: Manual Entry vs From Graph (1M -> 1W -> 1D) */}
                <div style={{ display: "flex", gap: "4px" }}>
                  <button
                    onClick={() => {
                      setCustomDateMode("MANUAL");
                      if (isCustomDatePickMode) setCustomDatePickMode(false);
                    }}
                    style={{
                      ...buttonStyle,
                      flex: 1,
                      justifyContent: "center",
                      padding: "3px 5px",
                      fontSize: "8.5px",
                      backgroundColor: customDateMode === "MANUAL" ? "#FFF1F2" : "#FFFFFF",
                      borderColor: customDateMode === "MANUAL" ? "#BE185D" : "rgba(74, 120, 102, 0.30)",
                      color: customDateMode === "MANUAL" ? "#9F1239" : "#555",
                      fontWeight: customDateMode === "MANUAL" ? "bold" : "normal",
                    }}
                  >
                    Manual Entry
                  </button>
                  <button
                    onClick={() => setCustomDateMode("FROM_GRAPH")}
                    style={{
                      ...buttonStyle,
                      flex: 1,
                      justifyContent: "center",
                      padding: "3px 5px",
                      fontSize: "8.5px",
                      backgroundColor: customDateMode === "FROM_GRAPH" ? "#FFF1F2" : "#FFFFFF",
                      borderColor: customDateMode === "FROM_GRAPH" ? "#BE185D" : "rgba(74, 120, 102, 0.30)",
                      color: customDateMode === "FROM_GRAPH" ? "#9F1239" : "#555",
                      fontWeight: customDateMode === "FROM_GRAPH" ? "bold" : "normal",
                    }}
                  >
                    From Graph (1M-&gt;1W-&gt;1D)
                  </button>
                </div>

                {customDateMode === "MANUAL" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    {/* Single Date Entry */}
                    <div style={{ display: "flex", gap: "4px" }}>
                      <input
                        type="text"
                        placeholder="YYYY-MM-DD"
                        value={pinDateInput}
                        onChange={(e) => setPinDateInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && pinDateInput.trim()) {
                            addCustomPinnedDate(pinDateInput.trim(), pinLabelInput.trim() || "Pin");
                            setPinDateInput("");
                            setPinLabelInput("");
                          }
                        }}
                        style={{
                          width: "96px",
                          padding: "3px 5px",
                          fontSize: "9px",
                          fontFamily: "'Courier New', Courier, monospace",
                          border: "1px solid rgba(190, 24, 93, 0.45)",
                          borderRadius: "3px",
                        }}
                      />
                      <input
                        type="text"
                        placeholder="Label (opt)"
                        value={pinLabelInput}
                        onChange={(e) => setPinLabelInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && pinDateInput.trim()) {
                            addCustomPinnedDate(pinDateInput.trim(), pinLabelInput.trim() || "Pin");
                            setPinDateInput("");
                            setPinLabelInput("");
                          }
                        }}
                        style={{
                          flex: 1,
                          padding: "3px 5px",
                          fontSize: "9px",
                          fontFamily: "'Courier New', Courier, monospace",
                          border: "1px solid rgba(190, 24, 93, 0.35)",
                          borderRadius: "3px",
                        }}
                      />
                      <button
                        onClick={() => {
                          if (pinDateInput.trim()) {
                            addCustomPinnedDate(pinDateInput.trim(), pinLabelInput.trim() || "Pin");
                            setPinDateInput("");
                            setPinLabelInput("");
                          }
                        }}
                        style={{
                          ...buttonStyle,
                          padding: "3px 7px",
                          fontSize: "9px",
                          fontWeight: "bold",
                          backgroundColor: "#FFF1F2",
                          borderColor: "#BE185D",
                          color: "#9F1239",
                        }}
                      >
                        + Pin
                      </button>
                    </div>

                    {/* Dedicated Multi-Date Column (one date per row/line, no comma splitting) */}
                    <div style={{ display: "flex", gap: "4px", alignItems: "stretch" }}>
                      <textarea
                        rows={3}
                        placeholder={"Multi-Date Column (1 per line)\n2025-03-21\n2025-06-22 Peak\n2025-09-23"}
                        value={multiDateLines}
                        onChange={(e) => setMultiDateLines(e.target.value)}
                        style={{
                          flex: 1,
                          padding: "4px 5px",
                          fontSize: "8.5px",
                          fontFamily: "'Courier New', Courier, monospace",
                          border: "1px solid rgba(190, 24, 93, 0.40)",
                          borderRadius: "3px",
                          resize: "vertical",
                          lineHeight: 1.35,
                        }}
                      />
                      <button
                        onClick={() => {
                          const rows = multiDateLines
                            .split(/\r?\n/)
                            .map((line) => line.trim())
                            .filter(Boolean)
                            .map((line) => {
                              const parts = line.split(/\s+/);
                              const dateToken = parts[0];
                              const lbl = parts.slice(1).join(" ").trim() || "Pin";
                              return { date: dateToken, label: lbl };
                            });
                          if (rows.length > 0) {
                            addCustomPinnedDatesBatch(rows);
                            setMultiDateLines("");
                          }
                        }}
                        style={{
                          ...buttonStyle,
                          padding: "4px 7px",
                          fontSize: "8.5px",
                          fontWeight: "bold",
                          backgroundColor: "#BE185D",
                          borderColor: "#BE185D",
                          color: "#FFFFFF",
                          whiteSpace: "nowrap",
                        }}
                        title="Add every line in the multi-date column (one date per row, no commas needed)"
                      >
                        + Add
                        <br />
                        Lines
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Mode 2: From Graph (1M -> 1W -> 1D) Click-to-Capture */
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                      <span style={{ fontSize: "8.5px", color: "#546E7A", fontWeight: "bold" }}>Step:</span>
                      {(["1M", "1W", "1D"] as const).map((tf) => {
                        const activeTf = (timePerUnit || "1D").trim() === tf;
                        return (
                          <button
                            key={`pick-tf-${tf}`}
                            onClick={() => DataDisplayCoordinator.setTimeframe(tf)}
                            style={{
                              ...buttonStyle,
                              flex: 1,
                              justifyContent: "center",
                              padding: "2px 4px",
                              fontSize: "8.5px",
                              backgroundColor: activeTf ? "#BE185D" : "#FFFFFF",
                              borderColor: activeTf ? "#BE185D" : "rgba(190, 24, 93, 0.35)",
                              color: activeTf ? "#FFFFFF" : "#881337",
                              fontWeight: activeTf ? "bold" : "normal",
                            }}
                          >
                            {tf}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      onClick={() => {
                        const next = !isCustomDatePickMode;
                        setCustomDatePickMode(next);
                        if (next) setOpenMenu("NONE");
                      }}
                      style={{
                        ...buttonStyle,
                        width: "100%",
                        justifyContent: "center",
                        padding: "5px 8px",
                        fontSize: "9px",
                        fontWeight: "bold",
                        backgroundColor: isCustomDatePickMode ? "#BE185D" : "#FFF1F2",
                        borderColor: "#BE185D",
                        color: isCustomDatePickMode ? "#FFFFFF" : "#9F1239",
                      }}
                    >
                      {isCustomDatePickMode
                        ? "Pick Mode ACTIVE (Click Chart / Esc to Stop)"
                        : "Arm Click-to-Capture Date on Chart"}
                    </button>
                    <span style={{ fontSize: "8px", color: "#64748B", lineHeight: 1.3 }}>
                      Drill 1M -&gt; 1W -&gt; 1D, then click any 1D candle to pin its exact date (leaves manual seeds untouched).
                    </span>
                  </div>
                )}

                {/* Removable Rose Pinned Date Chips */}
                {customPinnedDates.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", marginTop: "2px", maxHeight: "76px", overflowY: "auto" }}>
                    {customPinnedDates.map((pin) => (
                      <span
                        key={pin.id}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          padding: "2px 6px",
                          borderRadius: "10px",
                          backgroundColor: "rgba(190, 24, 93, 0.12)",
                          border: "1px solid #BE185D",
                          color: "#9F1239",
                          fontSize: "8.5px",
                          fontWeight: "bold",
                        }}
                      >
                        {pin.date} ({pin.label})
                        <button
                          onClick={() => deleteCustomPinnedDate(pin.id)}
                          style={{
                            background: "none",
                            border: "none",
                            color: "#9F1239",
                            cursor: "pointer",
                            fontSize: "9px",
                            padding: 0,
                            fontWeight: "bold",
                          }}
                          title="Remove pinned date"
                        >
                          x
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 3. DEDICATED SCALING CONTROL & POPOVER (⚖ ₹/sq) */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setOpenMenu((prev) => (prev === "SCALING" ? "NONE" : "SCALING"));
            }}
            onContextMenu={onRenameContext("frontline.SCALING", "Scale", "Frontline Scaling Menu")}
            style={{
              ...MenuBarUISupport.getFrontlinePillStyle({
                active: openMenu === "SCALING" || customScaleLocked || scaleLockMode === "CUSTOM" || !autoFitY,
                accentColor: customScaleLocked || scaleLockMode === "CUSTOM" || !autoFitY ? "#B45309" : "#1B5E20",
                activeBg: customScaleLocked || scaleLockMode === "CUSTOM" || !autoFitY ? "#FEF3C7" : "#E8F5E9",
              }),
              height: "30px",
              minWidth: "96px",
              justifyContent: "center",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
            title={`Scaling (${customScaleLocked || scaleLockMode === "CUSTOM" || !autoFitY ? "CUSTOM LOCKED" : "AUTO_FIT"}): Direct ₹/sq scale, step adjustments, Custom vs Auto-Fit lock & Gann harmonic presets (Right-click to rename)`}
          >
            <span>⚖</span>
            {hasCustomLabel("frontline.SCALING") && !barLayout.isCompactViewport && (
              <span>{getLabel("frontline.SCALING", "Scale")}</span>
            )}
            <span>₹{pricePerUnit ? Number(pricePerUnit.toFixed(2)) : 25}/sq</span>
            <span
              style={{
                fontSize: "8px",
                fontWeight: "bold",
                padding: "1px 3px",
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
            onClick={onToggleZenMode}
            style={MenuBarUISupport.getFrontlinePillStyle({
              iconOnly: true,
            })}
            title="Zen / Full-Canvas Focus Mode: hides toolbar & secondary strips (Esc to exit)"
          >
            ⛶
          </button>
        )}

        <button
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
                setIsVaultLoading(true);
                try {
                  await DataDisplayCoordinator.initializeStartupData();
                } finally {
                  setIsVaultLoading(false);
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
          ...overlayModuleTools.map(
            (t): MenuLabelDefinition => ({
              key: `overlays.module.${t.id}`,
              group: "OVERLAYS",
              defaultLabel: t.label,
              description: `Overlay Plugin (${t.moduleId})`,
            })
          ),
          ...sheetRegistryState.generalSheets
            .filter((g) => g.isCustom)
            .map(
              (g): MenuLabelDefinition => ({
                key: `sheets.${g.id}`,
                group: "SHEETS",
                defaultLabel: g.label,
                description: `Custom General Overlay Sheet (${g.units}×${g.units})`,
              })
            ),
        ]}
        onConfirmed={(msg) => MenuBarController.showToast(msg)}
      />
    </div>

    {/* External Non-Blocking Action Toast (Undo/Redo/Vault Sync) — NEVER resizes or shifts #gann-drafting-toolbar */}
    {vaultSyncBadge.visible && (
      <div style={MenuBarUISupport.getFloatingToastStyle()} title={vaultSyncBadge.text}>
        <span>⚡</span>
        <span>{vaultSyncBadge.text}</span>
      </div>
    )}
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
  outline: "none",
  transition: "all 0.15s ease",
};
