import React, { useEffect, useMemo, useState } from "react";
import { useGridState } from "../../store/useGridState";
import { isHTFTimeframe, isSeedVisibleOnTimeframe } from "../manual-seeds";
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
}

function formatDeg(deg: number): string {
  return Number.isInteger(deg) ? `${deg}°` : `${Number(deg.toFixed(2))}°`;
}

export const TimeByDegreesPopover: React.FC<TimeByDegreesPopoverProps> = ({ onClose }) => {
  const activeSymbol = useGridState((s) => s.activeSymbol);
  const candles = useGridState((s) => s.candles);
  const timePerUnit = useGridState((s) => s.timePerUnit);
  const tieredSeeds = useGridState((s) => s.tieredSeeds);

  const timeByDegrees = useGridState((s) => s.timeByDegrees);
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
  const [showCustomRange, setShowCustomRange] = useState(false);
  const currentYear = new Date().getUTCFullYear();
  const [customStartYear, setCustomStartYear] = useState(String(currentYear - 1));
  const [customEndYear, setCustomEndYear] = useState(String(currentYear + 1));

  useEffect(() => {
    let mounted = true;
    TimeByDegreesDiskBridge.refreshEphemerisMeta().then((meta) => {
      if (mounted) setCacheMeta(meta);
    });
    return () => {
      mounted = false;
    };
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

  const effectiveAnchorIso = useMemo(() => {
    if (timeByDegrees.anchorKind === "BIRTH") {
      const primary = timeByDegrees.birthDate || birthPreset?.birthDate || null;
      const firstTrade = timeByDegrees.firstTradeDate || birthPreset?.firstTradeDate || null;
      return timeByDegrees.useFirstTradeDate && firstTrade ? firstTrade : primary;
    }
    if (timeByDegrees.linkedSeedId) {
      const linked = eligibleSeeds.find((s) => s.id === timeByDegrees.linkedSeedId);
      if (linked?.date) return linked.date.slice(0, 10);
    }
    return timeByDegrees.swingDate || null;
  }, [timeByDegrees, birthPreset, eligibleSeeds]);

  const anchorLambda0 = useMemo(() => {
    if (!effectiveAnchorIso) return null;
    const ms = istDateTimeToUtcMs(effectiveAnchorIso, 9, 15);
    if (ms === null) return null;
    return computeSolarLongitudeDeg(ms);
  }, [effectiveAnchorIso]);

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
  }, [candles, activeSymbol, timePerUnit, timeByDegrees, tieredSeeds]);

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

  const handleExtendOneYear = async () => {
    setEphemBusy(true);
    setEphemStatus(null);
    try {
      const nextStart = cacheMeta.available && cacheMeta.endYear >= 1900 ? cacheMeta.endYear + 1 : currentYear;
      const res = await TimeByDegreesDiskBridge.extendOfflineEphemerisRange(nextStart, nextStart);
      setCacheMeta(res.meta);
      setEphemStatus(res.message);
    } finally {
      setEphemBusy(false);
    }
  };

  const handleExtendCustomRange = async () => {
    const sY = Math.round(Number(customStartYear));
    const eY = Math.round(Number(customEndYear));
    if (!Number.isFinite(sY) || !Number.isFinite(eY) || sY < 1850 || eY > 2150 || eY < sY) {
      setEphemStatus("Enter valid years between 1850 and 2150.");
      return;
    }
    setEphemBusy(true);
    setEphemStatus(null);
    try {
      const res = await TimeByDegreesDiskBridge.extendOfflineEphemerisRange(sY, eY);
      setCacheMeta(res.meta);
      setEphemStatus(res.message);
    } finally {
      setEphemBusy(false);
    }
  };

  const handleImportFile = async () => {
    setEphemBusy(true);
    setEphemStatus(null);
    try {
      const res = await TimeByDegreesDiskBridge.importLocalEphemerisFile();
      setCacheMeta(res.meta);
      if (!res.cancelled) {
        setEphemStatus(res.message);
      }
    } finally {
      setEphemBusy(false);
    }
  };

  return (
    <div
      style={{
        position: "absolute",
        top: "calc(100% + 6px)",
        right: 0,
        width: "336px",
        maxHeight: "76vh",
        overflowY: "auto",
        backgroundColor: "#F6F8F5",
        border: "1px solid #B6C9B9",
        borderRadius: "8px",
        boxShadow: "0 10px 28px rgba(15, 35, 22, 0.18)",
        padding: "10px",
        zIndex: 1200,
        color: "#1E293B",
        fontSize: "11px",
        lineHeight: 1.35,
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
          <div style={{ fontWeight: 700, fontSize: "11.5px", color: "#0369A1", letterSpacing: "0.02em" }}>
            ☉ TIME BY DEGREES (STANDALONE)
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
                value={timeByDegrees.swingDate || ""}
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
                value={timeByDegrees.linkedSeedId || ""}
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
            4. RESOLVED HITS ({previewMarkers.length})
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
            maxHeight: "108px",
            overflowY: "auto",
            fontSize: "9.5px",
          }}
        >
          {previewMarkers.length === 0 ? (
            <div style={{ padding: "8px", color: "#64748B", textAlign: "center" }}>
              Select a Birth or Swing anchor date to compute degree dates.
            </div>
          ) : (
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
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "4px" }}>
          <span style={{ fontWeight: 700, fontSize: "9.5px", color: "#334155" }}>
            OFFLINE EPHEMERIS CACHE
          </span>
          <span style={{ fontSize: "9px", color: cacheMeta.available ? "#16A34A" : "#64748B", fontWeight: 600 }}>
            {cacheMeta.available
              ? `${cacheMeta.startYear}–${cacheMeta.endYear} (${cacheMeta.rowCount}d)`
              : "Built-in Meeus"}
          </span>
        </div>
        <div style={{ display: "flex", gap: "4px", marginBottom: showCustomRange ? "5px" : "0" }}>
          <button
            type="button"
            disabled={ephemBusy}
            onClick={handleExtendOneYear}
            style={{
              flex: 1,
              padding: "4px 6px",
              borderRadius: "4px",
              border: "1px solid #0369A1",
              backgroundColor: "#E0F2FE",
              color: "#0369A1",
              fontWeight: 600,
              fontSize: "9.5px",
              cursor: ephemBusy ? "wait" : "pointer",
            }}
          >
            {ephemBusy ? "Working..." : "+1 Yr Extend"}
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
          <div style={{ fontSize: "9px", color: "#0369A1", marginTop: "4px" }}>{ephemStatus}</div>
        )}
      </div>

      {/* Watch-Zone Guardrail Note */}
      <div style={{ fontSize: "9px", color: "#64748B", fontStyle: "italic" }}>
        Time-only watch zone: confirm turns with price, swing structure, or Gann angles.
      </div>
    </div>
  );
};
