import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useGridState } from "../../store/useGridState";
import { isHTFTimeframe, isSeedVisibleOnTimeframe } from "../manual-seeds";
import { MenuBarUISupport } from "../menu-bar";
import {
  TbdAngleTier,
  TbdEphemerisCacheMeta,
  computeTimeByDegreesMarkers,
  computeSolarLongitudeDeg,
  getTbdBirthPresetForSymbol,
  istDateTimeToUtcMs,
} from "./TimeByDegreesEngine";
import { TimeByDegreesDiskBridge } from "./TimeByDegreesDiskBridge";

interface TimeByDegreesPopoverProps {
  onClose: () => void;
  getLabel: (key: string, fallback: string) => string;
  onRenameContext: (
    key: string,
    defaultLabel: string,
    description?: string
  ) => (e: React.MouseEvent) => void;
}

function formatDeg(deg: number): string {
  return Number.isInteger(deg) ? `${deg}°` : `${Number(deg.toFixed(2))}°`;
}

export const TimeByDegreesPopover: React.FC<TimeByDegreesPopoverProps> = ({
  onClose,
  getLabel,
  onRenameContext,
}) => {
  const activeSymbol = useGridState((s) => s.activeSymbol);
  const candles = useGridState((s) => s.candles);
  const timePerUnit = useGridState((s) => s.timePerUnit);
  const tieredSeeds = useGridState((s) => s.tieredSeeds);

  const timeByDegrees = useGridState((s) => s.timeByDegrees);
  const tbdEphemerisRevision = useGridState((s) => s.tbdEphemerisRevision);
  const setTimeByDegreesEnabled = useGridState((s) => s.setTimeByDegreesEnabled);
  const updateTimeByDegrees = useGridState((s) => s.updateTimeByDegrees);
  const setTbdAngleTier = useGridState((s) => s.setTbdAngleTier);
  const addTbdCustomAngle = useGridState((s) => s.addTbdCustomAngle);
  const removeTbdAngle = useGridState((s) => s.removeTbdAngle);
  const resetTbdAngles = useGridState((s) => s.resetTbdAngles);

  const [customAngleInput, setCustomAngleInput] = useState("");
  const [angleError, setAngleError] = useState<string | null>(null);
  const [cacheMeta, setCacheMeta] = useState<TbdEphemerisCacheMeta>(() =>
    TimeByDegreesDiskBridge.getCacheMeta()
  );
  const [ephemBusy, setEphemBusy] = useState(false);
  const [ephemStatus, setEphemStatus] = useState<string | null>(null);
  const [ephemIsError, setEphemIsError] = useState(false);
  const [showCustomRange, setShowCustomRange] = useState(false);
  const currentYear = new Date().getUTCFullYear();
  const [customStartYear, setCustomStartYear] = useState(String(currentYear - 1));
  const [customEndYear, setCustomEndYear] = useState(String(currentYear + 1));

  // Unmount guard + live ephemeris cache subscription (P0-4, P2-11)
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    const unsub = TimeByDegreesDiskBridge.onEphemerisChange((_rev, meta) => {
      if (mountedRef.current) setCacheMeta(meta);
    });
    TimeByDegreesDiskBridge.refreshEphemerisMeta().then((meta) => {
      if (mountedRef.current) setCacheMeta(meta);
    });
    return () => {
      mountedRef.current = false;
      unsub();
    };
  }, []);

  // Clamp horizontal placement so popover never clips off left/right viewport edges (P1-9)
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [horizontalShiftPx, setHorizontalShiftPx] = useState(0);
  useLayoutEffect(() => {
    const el = popoverRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    let shift = 0;
    if (rect.left < 8) {
      shift = Math.ceil(8 - rect.left);
    } else if (rect.right > window.innerWidth - 8) {
      shift = Math.floor(window.innerWidth - 8 - rect.right);
    }
    if (shift !== 0) {
      setHorizontalShiftPx(shift);
    }
  }, []);

  const birthPreset = useMemo(() => getTbdBirthPresetForSymbol(activeSymbol), [activeSymbol]);
  const activeLane = useMemo(() => (isHTFTimeframe(timePerUnit || "1D") ? "HTF" : "INTRADAY"), [timePerUnit]);

  const eligibleSeeds = useMemo(() => {
    return tieredSeeds.filter((seed) => {
      if (!seed.active) return false;
      if (seed.lane !== activeLane) return false;
      return isSeedVisibleOnTimeframe(seed, timePerUnit || "1D");
    });
  }, [tieredSeeds, activeLane, timePerUnit]);

  // Detect active linked seed vs dangling/inactive/out-of-lane linked seed (P1-12)
  const linkedSeed = useMemo(() => {
    if (!timeByDegrees.linkedSeedId) return null;
    return eligibleSeeds.find((s) => s.id === timeByDegrees.linkedSeedId) ?? null;
  }, [timeByDegrees.linkedSeedId, eligibleSeeds]);

  const linkedSeedWarning = useMemo(() => {
    if (!timeByDegrees.linkedSeedId || linkedSeed) return null;
    const anySeed = tieredSeeds.find((s) => s.id === timeByDegrees.linkedSeedId);
    if (!anySeed) return "Linked seed was deleted. Using fallback Swing Date.";
    if (!anySeed.active) return `Linked seed "${anySeed.name}" is inactive. Using fallback Swing Date.`;
    if (anySeed.lane !== activeLane) {
      return `Linked seed "${anySeed.name}" is in the ${anySeed.lane} lane (active: ${activeLane}).`;
    }
    return `Linked seed "${anySeed.name}" is hidden on ${timePerUnit || "1D"}.`;
  }, [timeByDegrees.linkedSeedId, linkedSeed, tieredSeeds, activeLane, timePerUnit]);

  const effectiveAnchorIso = useMemo(() => {
    if (timeByDegrees.anchorKind === "BIRTH") {
      const primary = timeByDegrees.birthDate || birthPreset?.birthDate || null;
      const firstTrade = timeByDegrees.firstTradeDate || birthPreset?.firstTradeDate || null;
      return timeByDegrees.useFirstTradeDate && firstTrade ? firstTrade : primary;
    }
    if (linkedSeed?.date) return linkedSeed.date.slice(0, 10);
    return timeByDegrees.swingDate || null;
  }, [timeByDegrees, birthPreset, linkedSeed]);

  const anchorLambda0 = useMemo(() => {
    if (!effectiveAnchorIso) return null;
    const ms = istDateTimeToUtcMs(effectiveAnchorIso, 9, 15);
    if (ms === null) return null;
    return computeSolarLongitudeDeg(ms);
  }, [effectiveAnchorIso, tbdEphemerisRevision]);

  const previewMarkers = useMemo(() => {
    if (candles.length === 0) return [];
    const cfg = timeByDegrees.enabled ? timeByDegrees : { ...timeByDegrees, enabled: true };
    return computeTimeByDegreesMarkers({
      candles,
      config: cfg,
      timePerUnit: timePerUnit || "1D",
      activeSymbol,
      tieredSeeds,
    });
  }, [candles, activeSymbol, timePerUnit, timeByDegrees, tieredSeeds, tbdEphemerisRevision]);

  const handleAddAngle = () => {
    const val = Number(customAngleInput.trim());
    if (!Number.isFinite(val) || val <= 0 || val > 3600) {
      setAngleError("Enter a degree > 0 and <= 3600 (e.g. 72, 144, 540)");
      return;
    }
    const ok = addTbdCustomAngle(val);
    if (!ok) {
      setAngleError("Angle already exists or invalid");
      return;
    }
    setAngleError(null);
    setCustomAngleInput("");
  };

  const nextExtendYear =
    cacheMeta.available && cacheMeta.endYear >= 1900 ? cacheMeta.endYear + 1 : currentYear;
  const atMaxExtendYear = nextExtendYear > 2150;

  const cacheSourceLabel = !cacheMeta.available
    ? "Built-in Meeus"
    : cacheMeta.source === "IMPORTED_HORIZONS"
    ? "JPL / Imported"
    : cacheMeta.source === "MIXED_CACHE_AND_HORIZONS"
    ? "Mixed Cache + JPL"
    : cacheMeta.source === "OFFLINE_CACHE"
    ? "Offline Cache"
    : "Built-in Meeus";

  const cacheEpochLabel = useMemo(() => {
    const off = cacheMeta.sampleOffsetUtcMs ?? 3 * 3_600_000 + 45 * 60_000;
    if (off === 3 * 3_600_000 + 45 * 60_000) return "09:15 IST";
    const totalMin = Math.round(off / 60_000);
    const hh = String(Math.floor(totalMin / 60)).padStart(2, "0");
    const mm = String(totalMin % 60).padStart(2, "0");
    return `${hh}:${mm} UT`;
  }, [cacheMeta.sampleOffsetUtcMs]);

  const cacheCoverageInfo = useMemo(() => {
    if (!cacheMeta.available) {
      return { text: "Using compiled Meeus Ch. 25 + ΔT analytical floor", isWarn: false };
    }
    const gaps = cacheMeta.missingYears || [];
    const parts: string[] = [];
    if (gaps.length > 0) {
      parts.push(`gaps: ${gaps.slice(0, 3).join(",")}${gaps.length > 3 ? "…" : ""}`);
    }
    if (effectiveAnchorIso) {
      const anchorYr = Number(effectiveAnchorIso.slice(0, 4));
      const horizonYr = currentYear + (timeByDegrees.lookAheadYears || 1);
      if (anchorYr < cacheMeta.startYear || anchorYr > cacheMeta.endYear) {
        parts.push(`anchor ${anchorYr} → Meeus`);
      }
      if (horizonYr > cacheMeta.endYear) {
        parts.push(`horizon ${horizonYr} → Meeus`);
      }
    }
    if (parts.length === 0) {
      return { text: `${cacheSourceLabel} · ${cacheEpochLabel} · Full active coverage`, isWarn: false };
    }
    return { text: `${cacheSourceLabel} · ${cacheEpochLabel} · ${parts.join(" · ")}`, isWarn: true };
  }, [cacheMeta, cacheSourceLabel, cacheEpochLabel, effectiveAnchorIso, currentYear, timeByDegrees.lookAheadYears]);

  const handleExtendOneYear = async () => {
    if (atMaxExtendYear) return;
    setEphemBusy(true);
    setEphemStatus(null);
    setEphemIsError(false);
    try {
      const res = await TimeByDegreesDiskBridge.extendOfflineEphemerisRange(nextExtendYear, nextExtendYear);
      if (!mountedRef.current) return;
      setCacheMeta(res.meta);
      setEphemIsError(!res.success);
      setEphemStatus(res.message);
    } catch (err) {
      if (!mountedRef.current) return;
      setEphemIsError(true);
      setEphemStatus(err instanceof Error ? err.message : "Failed to extend ephemeris cache.");
    } finally {
      if (mountedRef.current) setEphemBusy(false);
    }
  };

  const handleExtendCustomRange = async () => {
    const sY = Math.round(Number(customStartYear));
    const eY = Math.round(Number(customEndYear));
    if (!Number.isFinite(sY) || !Number.isFinite(eY) || sY < 1850 || eY > 2150 || eY < sY) {
      setEphemIsError(true);
      setEphemStatus("Enter valid years between 1850 and 2150.");
      return;
    }
    setEphemBusy(true);
    setEphemStatus(null);
    setEphemIsError(false);
    try {
      const res = await TimeByDegreesDiskBridge.extendOfflineEphemerisRange(sY, eY);
      if (!mountedRef.current) return;
      setCacheMeta(res.meta);
      setEphemIsError(!res.success);
      setEphemStatus(res.message);
    } catch (err) {
      if (!mountedRef.current) return;
      setEphemIsError(true);
      setEphemStatus(err instanceof Error ? err.message : "Failed to build custom ephemeris range.");
    } finally {
      if (mountedRef.current) setEphemBusy(false);
    }
  };

  const handleImportFile = async () => {
    setEphemBusy(true);
    setEphemStatus(null);
    setEphemIsError(false);
    try {
      const res = await TimeByDegreesDiskBridge.importLocalEphemerisFile();
      if (!mountedRef.current) return;
      setCacheMeta(res.meta);
      if (!res.cancelled) {
        setEphemIsError(!res.success);
        setEphemStatus(res.message);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setEphemIsError(true);
      setEphemStatus(err instanceof Error ? err.message : "Failed to import ephemeris file.");
    } finally {
      if (mountedRef.current) setEphemBusy(false);
    }
  };

  const handleClearCache = async () => {
    setEphemBusy(true);
    setEphemStatus(null);
    setEphemIsError(false);
    try {
      const res = await TimeByDegreesDiskBridge.clearOfflineEphemerisCache();
      if (!mountedRef.current) return;
      setCacheMeta(res.meta);
      setEphemIsError(!res.success);
      setEphemStatus(res.message);
    } catch (err) {
      if (!mountedRef.current) return;
      setEphemIsError(true);
      setEphemStatus(err instanceof Error ? err.message : "Failed to clear ephemeris cache.");
    } finally {
      if (mountedRef.current) setEphemBusy(false);
    }
  };

  const basePopoverStyle = MenuBarUISupport.getPopoverStyle({
    width: "min(336px, calc(100vw - 24px))",
    alignRight: true,
    borderColor: "#0369A1",
  });

  return (
    <div
      ref={popoverRef}
      style={{
        ...basePopoverStyle,
        backgroundColor: "#F6F8F5",
        padding: "10px",
        color: "#1E293B",
        fontSize: "11px",
        lineHeight: 1.35,
        transform: horizontalShiftPx !== 0 ? `translateX(${horizontalShiftPx}px)` : undefined,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header Row */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "1px solid #D5E2D7",
          paddingBottom: "7px",
          marginBottom: "8px",
        }}
      >
        <div>
          <div
            onContextMenu={onRenameContext(
              "tbd.HEADER",
              "TIME BY DEGREES (SOLAR 360°)",
              "Time by Degrees Popover Header"
            )}
            title="Right-click to rename"
            style={{
              fontWeight: 700,
              fontSize: "11.5px",
              color: "#0369A1",
              letterSpacing: "0.02em",
              cursor: "context-menu",
            }}
          >
            ☉ {getLabel("tbd.HEADER", "TIME BY DEGREES (SOLAR 360°)")}
          </div>
          <div style={{ fontSize: "9.5px", color: "#64748B" }}>
            {activeSymbol} · {activeLane} Lane · Independent of Seasonal Cycles
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
          <button
            type="button"
            onClick={() => setTimeByDegreesEnabled(!timeByDegrees.enabled)}
            style={{
              height: "24px",
              padding: "0 9px",
              borderRadius: "4px",
              border: timeByDegrees.enabled ? "1px solid #0369A1" : "1px solid #CBD5E1",
              backgroundColor: timeByDegrees.enabled ? "#0369A1" : "#FFFFFF",
              color: timeByDegrees.enabled ? "#FFFFFF" : "#475569",
              fontWeight: 700,
              fontSize: "10px",
              cursor: "pointer",
            }}
          >
            {timeByDegrees.enabled ? "ON" : "OFF"}
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              height: "24px",
              padding: "0 7px",
              borderRadius: "4px",
              border: "1px solid #CBD5E1",
              backgroundColor: "#FFFFFF",
              color: "#334155",
              fontWeight: 600,
              fontSize: "10px",
              cursor: "pointer",
            }}
          >
            Done
          </button>
        </div>
      </div>

      {/* OFF-State Preview Banner (P2-11) */}
      {!timeByDegrees.enabled && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "4px 7px",
            marginBottom: "8px",
            borderRadius: "4px",
            backgroundColor: "#FEF3C7",
            border: "1px solid #FCD34D",
            color: "#92400E",
            fontSize: "9.5px",
            fontWeight: 600,
          }}
        >
          <span>Preview only — overlay is OFF on chart.</span>
          <button
            type="button"
            onClick={() => setTimeByDegreesEnabled(true)}
            style={{
              padding: "1px 6px",
              borderRadius: "3px",
              border: "1px solid #D97706",
              backgroundColor: "#FFFFFF",
              color: "#B45309",
              fontWeight: 700,
              fontSize: "9.5px",
              cursor: "pointer",
            }}
          >
            Plot ON
          </button>
        </div>
      )}

      {/* Section 1: Anchor Source */}
      <div style={{ marginBottom: "8px" }}>
        <div style={{ fontWeight: 700, fontSize: "10px", color: "#334155", marginBottom: "4px" }}>
          1. ANCHOR SOURCE
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px", marginBottom: "6px" }}>
          <button
            type="button"
            onClick={() => updateTimeByDegrees({ anchorKind: "BIRTH" })}
            style={{
              padding: "5px 6px",
              borderRadius: "4px",
              border: timeByDegrees.anchorKind === "BIRTH" ? "1px solid #0369A1" : "1px solid #CBD5E1",
              backgroundColor: timeByDegrees.anchorKind === "BIRTH" ? "#E0F2FE" : "#FFFFFF",
              color: timeByDegrees.anchorKind === "BIRTH" ? "#0369A1" : "#475569",
              fontWeight: 600,
              fontSize: "10px",
              cursor: "pointer",
            }}
          >
            Birth / Listing
          </button>
          <button
            type="button"
            onClick={() => updateTimeByDegrees({ anchorKind: "SWING" })}
            style={{
              padding: "5px 6px",
              borderRadius: "4px",
              border: timeByDegrees.anchorKind === "SWING" ? "1px solid #0369A1" : "1px solid #CBD5E1",
              backgroundColor: timeByDegrees.anchorKind === "SWING" ? "#E0F2FE" : "#FFFFFF",
              color: timeByDegrees.anchorKind === "SWING" ? "#0369A1" : "#475569",
              fontWeight: 600,
              fontSize: "10px",
              cursor: "pointer",
            }}
          >
            Swing / User Date
          </button>
        </div>

        {timeByDegrees.anchorKind === "BIRTH" ? (
          <div
            style={{
              backgroundColor: "#FFFFFF",
              border: "1px solid #D5E2D7",
              borderRadius: "5px",
              padding: "6px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "4px" }}>
              <span style={{ fontSize: "10px", color: "#475569", fontWeight: 600 }}>
                {timeByDegrees.birthLabel || birthPreset?.label || "Instrument Birth Date"}
              </span>
              {birthPreset && (
                <button
                  type="button"
                  onClick={() =>
                    updateTimeByDegrees({
                      birthDate: birthPreset.birthDate,
                      birthLabel: birthPreset.label,
                      firstTradeDate: birthPreset.firstTradeDate ?? null,
                      useFirstTradeDate: false,
                    })
                  }
                  style={{
                    fontSize: "9.5px",
                    padding: "1px 5px",
                    borderRadius: "3px",
                    border: "1px solid #CBD5E1",
                    backgroundColor: "#F8FAFC",
                    color: "#0369A1",
                    cursor: "pointer",
                  }}
                >
                  Preset
                </button>
              )}
            </div>
            <div style={{ display: "flex", gap: "4px", alignItems: "center", marginBottom: "4px" }}>
              <label style={{ fontSize: "9.5px", color: "#64748B", width: "68px" }}>Birth Date:</label>
              <input
                type="date"
                value={timeByDegrees.birthDate || birthPreset?.birthDate || ""}
                onChange={(e) => updateTimeByDegrees({ birthDate: e.target.value || null })}
                style={{
                  flex: 1,
                  fontSize: "10.5px",
                  padding: "2px 5px",
                  border: "1px solid #CBD5E1",
                  borderRadius: "4px",
                  backgroundColor: "#FFFFFF",
                }}
              />
            </div>
            <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
              <label style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "9.5px", color: "#475569", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={timeByDegrees.useFirstTradeDate}
                  onChange={(e) => updateTimeByDegrees({ useFirstTradeDate: e.target.checked })}
                />
                1st Trade:
              </label>
              <input
                type="date"
                disabled={!timeByDegrees.useFirstTradeDate}
                value={timeByDegrees.firstTradeDate || birthPreset?.firstTradeDate || ""}
                onChange={(e) => updateTimeByDegrees({ firstTradeDate: e.target.value || null })}
                style={{
                  flex: 1,
                  fontSize: "10.5px",
                  padding: "2px 5px",
                  border: "1px solid #CBD5E1",
                  borderRadius: "4px",
                  backgroundColor: timeByDegrees.useFirstTradeDate ? "#FFFFFF" : "#F1F5F9",
                }}
              />
            </div>
          </div>
        ) : (
          <div
            style={{
              backgroundColor: "#FFFFFF",
              border: "1px solid #D5E2D7",
              borderRadius: "5px",
              padding: "6px",
            }}
          >
            <div style={{ display: "flex", gap: "4px", alignItems: "center", marginBottom: "5px" }}>
              <label style={{ fontSize: "9.5px", color: "#64748B", width: "68px" }}>Swing Date:</label>
              <input
                type="date"
                value={linkedSeed ? linkedSeed.date.slice(0, 10) : timeByDegrees.swingDate || ""}
                onChange={(e) => updateTimeByDegrees({ swingDate: e.target.value || null, linkedSeedId: null })}
                style={{
                  flex: 1,
                  fontSize: "10.5px",
                  padding: "2px 5px",
                  border: "1px solid #CBD5E1",
                  borderRadius: "4px",
                }}
              />
            </div>
            <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
              <label style={{ fontSize: "9.5px", color: "#64748B", width: "68px" }}>From Seed:</label>
              <select
                value={linkedSeed ? linkedSeed.id : ""}
                onChange={(e) => {
                  const sid = e.target.value;
                  const found = eligibleSeeds.find((s) => s.id === sid);
                  if (found) {
                    updateTimeByDegrees({
                      linkedSeedId: found.id,
                      swingDate: found.date.slice(0, 10),
                    });
                  } else {
                    updateTimeByDegrees({ linkedSeedId: null });
                  }
                }}
                style={{
                  flex: 1,
                  fontSize: "10px",
                  padding: "2px 4px",
                  border: "1px solid #CBD5E1",
                  borderRadius: "4px",
                  backgroundColor: "#FFFFFF",
                }}
              >
                <option value="">
                  {eligibleSeeds.length > 0
                    ? `-- Pick ${activeLane} Manual Seed (${eligibleSeeds.length}) --`
                    : `-- No active ${activeLane} seeds --`}
                </option>
                {eligibleSeeds.map((seed) => (
                  <option key={seed.id} value={seed.id}>
                    {seed.polarity === "HIGH" ? "▲" : "▼"} {seed.name} ({seed.date.slice(0, 10)})
                  </option>
                ))}
              </select>
            </div>
            {linkedSeedWarning && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "6px",
                  marginTop: "5px",
                  padding: "4px 6px",
                  borderRadius: "4px",
                  backgroundColor: "#FFFBEB",
                  border: "1px solid #FDE68A",
                  color: "#92400E",
                  fontSize: "9px",
                }}
              >
                <span>{linkedSeedWarning}</span>
                <button
                  type="button"
                  onClick={() => updateTimeByDegrees({ linkedSeedId: null })}
                  style={{
                    flexShrink: 0,
                    padding: "1px 5px",
                    borderRadius: "3px",
                    border: "1px solid #D97706",
                    backgroundColor: "#FFFFFF",
                    color: "#B45309",
                    fontWeight: 600,
                    fontSize: "9px",
                    cursor: "pointer",
                  }}
                >
                  Unlink
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Section 2: Circle Mode */}
      <div style={{ marginBottom: "8px" }}>
        <div style={{ fontWeight: 700, fontSize: "10px", color: "#334155", marginBottom: "4px" }}>
          2. CIRCLE MODE
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px" }}>
          <button
            type="button"
            onClick={() => updateTimeByDegrees({ circleMode: "ELLIPTICAL_SOLAR" })}
            style={{
              padding: "5px 6px",
              borderRadius: "4px",
              border: timeByDegrees.circleMode === "ELLIPTICAL_SOLAR" ? "1px solid #0369A1" : "1px solid #CBD5E1",
              backgroundColor: timeByDegrees.circleMode === "ELLIPTICAL_SOLAR" ? "#E0F2FE" : "#FFFFFF",
              color: timeByDegrees.circleMode === "ELLIPTICAL_SOLAR" ? "#0369A1" : "#475569",
              fontWeight: 600,
              fontSize: "10px",
              cursor: "pointer",
            }}
          >
            ☉ Elliptical Solar 360°
          </button>
          <button
            type="button"
            onClick={() => updateTimeByDegrees({ circleMode: "LINEAR_DEGREE_DAY" })}
            style={{
              padding: "5px 6px",
              borderRadius: "4px",
              border: timeByDegrees.circleMode === "LINEAR_DEGREE_DAY" ? "1px solid #B45309" : "1px solid #CBD5E1",
              backgroundColor: timeByDegrees.circleMode === "LINEAR_DEGREE_DAY" ? "#FEF3C7" : "#FFFFFF",
              color: timeByDegrees.circleMode === "LINEAR_DEGREE_DAY" ? "#B45309" : "#475569",
              fontWeight: 600,
              fontSize: "10px",
              cursor: "pointer",
            }}
          >
            1-Day = 1° Linear
          </button>
        </div>
      </div>

      {/* Section 3: Degree Angles + Custom Add / Delete */}
      <div style={{ marginBottom: "8px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "4px" }}>
          <span style={{ fontWeight: 700, fontSize: "10px", color: "#334155" }}>
            3. DEGREE ANGLES ({timeByDegrees.angles.length})
          </span>
          <button
            type="button"
            onClick={resetTbdAngles}
            style={{
              fontSize: "9.5px",
              padding: "1px 6px",
              borderRadius: "3px",
              border: "1px solid #CBD5E1",
              backgroundColor: "#FFFFFF",
              color: "#475569",
              cursor: "pointer",
            }}
          >
            Reset
          </button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "4px", marginBottom: "5px" }}>
          {(
            [
              { id: "FULL_GANN", label: "Full Gann" },
              { id: "EIGHTHS_45", label: "45° (1/8)" },
              { id: "STANDARD_30", label: "30° (1/12)" },
              { id: "MULTI_REV", label: "Multi-Rev" },
            ] as { id: TbdAngleTier; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTbdAngleTier(t.id)}
              style={{
                padding: "4px 3px",
                borderRadius: "4px",
                border: timeByDegrees.angleTier === t.id ? "1px solid #0369A1" : "1px solid #CBD5E1",
                backgroundColor: timeByDegrees.angleTier === t.id ? "#E0F2FE" : "#FFFFFF",
                color: timeByDegrees.angleTier === t.id ? "#0369A1" : "#475569",
                fontWeight: 600,
                fontSize: "9px",
                cursor: "pointer",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Angle chips with delete button */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "4px",
            padding: "5px",
            backgroundColor: "#FFFFFF",
            border: "1px solid #D5E2D7",
            borderRadius: "5px",
            marginBottom: "5px",
            maxHeight: "74px",
            overflowY: "auto",
          }}
        >
          {timeByDegrees.angles.map((deg) => (
            <span
              key={deg}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "3px",
                padding: "1px 5px",
                borderRadius: "10px",
                backgroundColor: "#E0F2FE",
                border: "1px solid #BAE6FD",
                color: "#0369A1",
                fontSize: "9.5px",
                fontWeight: 600,
              }}
            >
              {formatDeg(deg)}
              {timeByDegrees.angles.length > 1 && (
                <button
                  type="button"
                  title={`Remove ${formatDeg(deg)}`}
                  onClick={() => removeTbdAngle(deg)}
                  style={{
                    border: "none",
                    background: "transparent",
                    color: "#0369A1",
                    cursor: "pointer",
                    padding: 0,
                    fontSize: "10px",
                    lineHeight: 1,
                    fontWeight: 700,
                  }}
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>

        {/* Add Custom Angle */}
        <div style={{ display: "flex", gap: "4px" }}>
          <input
            type="number"
            min="0.1"
            max="3600"
            step="any"
            placeholder="Custom ° (e.g. 72, 144, 540)"
            value={customAngleInput}
            onChange={(e) => {
              setCustomAngleInput(e.target.value);
              if (angleError) setAngleError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddAngle();
              }
            }}
            style={{
              flex: 1,
              fontSize: "10px",
              padding: "3px 6px",
              border: "1px solid #CBD5E1",
              borderRadius: "4px",
              backgroundColor: "#FFFFFF",
            }}
          />
          <button
            type="button"
            onClick={handleAddAngle}
            style={{
              padding: "3px 9px",
              borderRadius: "4px",
              border: "1px solid #0369A1",
              backgroundColor: "#0369A1",
              color: "#FFFFFF",
              fontWeight: 600,
              fontSize: "10px",
              cursor: "pointer",
            }}
          >
            + Add °
          </button>
        </div>
        {angleError && (
          <div style={{ fontSize: "9.5px", color: "#DC2626", marginTop: "3px" }}>{angleError}</div>
        )}
      </div>

      {/* Section 4: Projection Horizon */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "6px",
          padding: "5px 6px",
          backgroundColor: "#FFFFFF",
          border: "1px solid #D5E2D7",
          borderRadius: "5px",
          marginBottom: "8px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
          <span style={{ fontSize: "10px", fontWeight: 600, color: "#334155" }}>Look-Ahead:</span>
          <select
            value={timeByDegrees.lookAheadYears}
            onChange={(e) => updateTimeByDegrees({ lookAheadYears: Number(e.target.value) })}
            style={{
              fontSize: "10px",
              padding: "1px 4px",
              border: "1px solid #CBD5E1",
              borderRadius: "4px",
              backgroundColor: "#FFFFFF",
            }}
          >
            {[1, 2, 3, 4, 5].map((yr) => (
              <option key={yr} value={yr}>
                +{yr} Yr
              </option>
            ))}
          </select>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "10px", color: "#334155", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={timeByDegrees.repeatCurrentWindow}
            onChange={(e) => updateTimeByDegrees({ repeatCurrentWindow: e.target.checked })}
          />
          Repeat Window
        </label>
      </div>

      {/* Section 5: Live Degree Readout Table */}
      <div style={{ marginBottom: "8px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "3px" }}>
          <span style={{ fontWeight: 700, fontSize: "10px", color: "#334155" }}>
            4. RESOLVED HITS ({previewMarkers.length}
            {!timeByDegrees.enabled ? " · PREVIEW" : ""})
          </span>
          {effectiveAnchorIso && anchorLambda0 !== null && (
            <span style={{ fontSize: "9.5px", color: "#0369A1", fontWeight: 600 }}>
              λ₀ = {anchorLambda0.toFixed(2)}° ({effectiveAnchorIso})
            </span>
          )}
        </div>
        <div
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid #D5E2D7",
            borderRadius: "5px",
            maxHeight: "114px",
            overflowY: "auto",
            fontSize: "9.5px",
          }}
        >
          {previewMarkers.length === 0 ? (
            <div style={{ padding: "8px", color: "#64748B", textAlign: "center" }}>
              Select a Birth or Swing anchor date to compute degree dates.
            </div>
          ) : (
            <>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ backgroundColor: "#F1F5F9", color: "#475569", textAlign: "left" }}>
                    <th style={{ padding: "3px 5px" }}>Δθ</th>
                    <th style={{ padding: "3px 5px" }}>λ_tgt</th>
                    <th style={{ padding: "3px 5px" }}>Exact IST</th>
                    <th style={{ padding: "3px 5px" }}>Δd</th>
                  </tr>
                </thead>
                <tbody>
                  {previewMarkers.slice(-24).map((m) => (
                    <tr key={m.id} style={{ borderTop: "1px solid #EEF2F0" }}>
                      <td style={{ padding: "3px 5px", fontWeight: 700, color: m.isFuture ? "#0369A1" : "#334155" }}>
                        {formatDeg(m.deltaDeg)}
                        {m.isFuture ? " →" : ""}
                      </td>
                      <td style={{ padding: "3px 5px", color: "#475569" }}>
                        {m.lambdaTarget.toFixed(1)}°
                      </td>
                      <td style={{ padding: "3px 5px", color: "#1E293B" }}>
                        {m.exactIstTimestamp}
                      </td>
                      <td style={{ padding: "3px 5px", color: "#64748B" }}>
                        {m.elapsedDays.toFixed(1)}d
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {previewMarkers.length > 24 && (
                <div
                  style={{
                    padding: "3px 6px",
                    borderTop: "1px solid #EEF2F0",
                    backgroundColor: "#F8FAFC",
                    color: "#64748B",
                    fontSize: "9px",
                    textAlign: "center",
                  }}
                >
                  Showing latest 24 of {previewMarkers.length} resolved hits
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Section 6: 2.2 Offline Ephemeris Cache (Manual 1-Year Default Extend / Import) */}
      <div
        style={{
          backgroundColor: "#FFFFFF",
          border: "1px solid #D5E2D7",
          borderRadius: "5px",
          padding: "6px",
          marginBottom: "6px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "2px" }}>
          <span style={{ fontWeight: 700, fontSize: "9.5px", color: "#334155" }}>
            OFFLINE EPHEMERIS CACHE
          </span>
          <span style={{ fontSize: "9px", color: cacheMeta.available ? (cacheMeta.isContiguous === false ? "#B45309" : "#16A34A") : "#64748B", fontWeight: 600 }}>
            {cacheMeta.available
              ? `${cacheMeta.startYear}–${cacheMeta.endYear} (${cacheMeta.rowCount}d)`
              : "Built-in Meeus"}
          </span>
        </div>
        <div
          style={{
            fontSize: "8.5px",
            color: cacheCoverageInfo.isWarn ? "#B45309" : "#64748B",
            marginBottom: "5px",
          }}
        >
          {cacheCoverageInfo.text}
        </div>
        <div style={{ display: "flex", gap: "4px", marginBottom: showCustomRange ? "5px" : "0" }}>
          <button
            type="button"
            disabled={ephemBusy || atMaxExtendYear}
            onClick={handleExtendOneYear}
            style={{
              flex: 1,
              padding: "4px 6px",
              borderRadius: "4px",
              border: "1px solid #0369A1",
              backgroundColor: atMaxExtendYear ? "#F1F5F9" : "#E0F2FE",
              color: atMaxExtendYear ? "#94A3B8" : "#0369A1",
              fontWeight: 600,
              fontSize: "9.5px",
              cursor: ephemBusy ? "wait" : atMaxExtendYear ? "not-allowed" : "pointer",
            }}
          >
            {ephemBusy ? "Working..." : atMaxExtendYear ? "Max (2150)" : `+1 Yr (${nextExtendYear})`}
          </button>
          <button
            type="button"
            disabled={ephemBusy}
            onClick={() => setShowCustomRange((v) => !v)}
            style={{
              padding: "4px 6px",
              borderRadius: "4px",
              border: "1px solid #CBD5E1",
              backgroundColor: "#F8FAFC",
              color: "#334155",
              fontWeight: 600,
              fontSize: "9.5px",
              cursor: "pointer",
            }}
          >
            Range
          </button>
          <button
            type="button"
            disabled={ephemBusy}
            onClick={handleImportFile}
            style={{
              padding: "4px 6px",
              borderRadius: "4px",
              border: "1px solid #CBD5E1",
              backgroundColor: "#F8FAFC",
              color: "#334155",
              fontWeight: 600,
              fontSize: "9.5px",
              cursor: ephemBusy ? "wait" : "pointer",
            }}
          >
            Import
          </button>
          {cacheMeta.available && (
            <button
              type="button"
              disabled={ephemBusy}
              onClick={handleClearCache}
              title="Clear offline ephemeris cache and revert to built-in Meeus Ch. 25"
              style={{
                padding: "4px 6px",
                borderRadius: "4px",
                border: "1px solid #FECACA",
                backgroundColor: "#FEF2F2",
                color: "#DC2626",
                fontWeight: 600,
                fontSize: "9.5px",
                cursor: ephemBusy ? "wait" : "pointer",
              }}
            >
              Clear
            </button>
          )}
        </div>
        {showCustomRange && (
          <div style={{ display: "flex", gap: "4px", alignItems: "center", marginTop: "4px" }}>
            <input
              type="number"
              value={customStartYear}
              onChange={(e) => setCustomStartYear(e.target.value)}
              style={{ width: "68px", fontSize: "10px", padding: "2px 4px", border: "1px solid #CBD5E1", borderRadius: "4px" }}
            />
            <span style={{ color: "#64748B" }}>–</span>
            <input
              type="number"
              value={customEndYear}
              onChange={(e) => setCustomEndYear(e.target.value)}
              style={{ width: "68px", fontSize: "10px", padding: "2px 4px", border: "1px solid #CBD5E1", borderRadius: "4px" }}
            />
            <button
              type="button"
              disabled={ephemBusy}
              onClick={handleExtendCustomRange}
              style={{
                flex: 1,
                padding: "3px 6px",
                borderRadius: "4px",
                border: "1px solid #1B5E20",
                backgroundColor: "#1B5E20",
                color: "#FFFFFF",
                fontWeight: 600,
                fontSize: "9.5px",
                cursor: "pointer",
              }}
            >
              Build Cache
            </button>
          </div>
        )}
        {ephemStatus && (
          <div style={{ fontSize: "9px", color: ephemIsError ? "#DC2626" : "#0369A1", marginTop: "4px" }}>
            {ephemStatus}
          </div>
        )}
      </div>

      {/* Watch-Zone Guardrail Note */}
      <div style={{ fontSize: "9px", color: "#64748B", fontStyle: "italic" }}>
        Time-only watch zone: confirm turns with price, swing structure, or Gann angles.
      </div>
    </div>
  );
};
