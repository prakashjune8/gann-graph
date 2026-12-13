import React, { useState } from "react";
import { useGridState } from "../store/useGridState";
import { GANN_HARMONIC_CATEGORIES } from "../utils/gannScalePresets";

export interface ScalingPopoverProps {
  onClose: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  getLabel: (key: string, fallback: string) => string;
  onRenameContext: (
    key: string,
    fallbackDefault?: string,
    contextTitle?: string
  ) => (e: React.MouseEvent) => void;
}

function getSmartScaleStep(currentScale: number): number {
  if (!Number.isFinite(currentScale) || currentScale <= 0) return 5;
  if (currentScale < 5) return 0.5;
  if (currentScale < 25) return 1;
  if (currentScale < 100) return 5;
  if (currentScale < 500) return 10;
  return 25;
}

const pillBtnStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "4px",
  padding: "4px 8px",
  borderRadius: "4px",
  border: "1px solid rgba(74, 120, 102, 0.35)",
  backgroundColor: "#FFFFFF",
  color: "#1E2A24",
  fontFamily: "'Courier New', Courier, monospace",
  fontSize: "10px",
  cursor: "pointer",
};

/**
 * Dedicated Scaling Popover (⚖ ₹/sq)
 * - Direct ₹/sq numeric input (>= 0) + smart step (- / +) adjustments
 * - Explicit 🔒 Custom vs ✓ Auto-Fit lock toggle
 * - Quick Gann Harmonic Presets (Divisions of 100, Fine Fractions, Round Steps, Square Numbers + n²)
 * - Isotropic Zoom & Origin framing actions + sticky Done footer
 * - Never records menu/popover toggles into Undo/Redo history
 */
export const ScalingPopover: React.FC<ScalingPopoverProps> = ({
  onClose,
  onZoomIn,
  onZoomOut,
  getLabel,
  onRenameContext,
}) => {
  const pricePerUnit = useGridState((s) => s.pricePerUnit);
  const autoFitY = useGridState((s) => s.autoFitY);
  const customScaleLocked = useGridState((s) => s.customScaleLocked);
  const scaleLockMode = useGridState((s) => s.scaleLockMode);
  const setCustomScale = useGridState((s) => s.setCustomScale);
  const setAutoFitY = useGridState((s) => s.setAutoFitY);
  const fitViewportToActiveCandles = useGridState((s) => s.fitViewportToActiveCandles);
  const isBaseUnitCardTransparent = useGridState((s) => s.isBaseUnitCardTransparent);
  const toggleBaseUnitCardTransparent = useGridState((s) => s.toggleBaseUnitCardTransparent);
  const setZoom = useGridState((s) => s.setZoom);
  const resetView = useGridState((s) => s.resetView);

  const [directInput, setDirectInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [customSquareN, setCustomSquareN] = useState("");

  const safeScale = Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25;
  const stepSize = getSmartScaleStep(safeScale);
  const isCustomMode = scaleLockMode === "CUSTOM" || customScaleLocked || !autoFitY;

  const applyDirectScale = () => {
    const val = parseFloat(directInput);
    if (Number.isFinite(val) && val > 0) {
      setCustomScale(Math.max(0.01, Math.min(10000, val)));
      setDirectInput("");
      setInputError(null);
    } else {
      setInputError("Enter a number between 0.01 and 10,000");
    }
  };

  const stepScale = (delta: number) => {
    const live = useGridState.getState().pricePerUnit;
    const base = Number.isFinite(live) && live > 0 ? live : 25;
    const next = Math.round(Math.max(0.01, Math.min(10000, base + delta)) * 10000) / 10000;
    setCustomScale(next);
    setInputError(null);
  };

  const switchToAutoFit = () => {
    setAutoFitY(true);
    setInputError(null);
  };

  const switchToCustomLock = () => {
    const live = useGridState.getState().pricePerUnit;
    setCustomScale(Number.isFinite(live) && live > 0 ? live : 25);
    setInputError(null);
  };

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: "absolute",
        top: "100%",
        right: 0,
        marginTop: "6px",
        width: "326px",
        maxHeight: "calc(100vh - 110px)",
        backgroundColor: "#FAF9F5",
        border: "1.5px solid #2E7D32",
        borderRadius: "6px",
        boxShadow: "0 8px 24px rgba(30, 42, 36, 0.22)",
        zIndex: 1000,
        display: "flex",
        flexDirection: "column",
        fontFamily: "'Courier New', Courier, monospace",
        overflow: "hidden",
      }}
    >
      {/* Scrollable Body */}
      <div
        style={{
          padding: "10px",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: "9px",
        }}
      >
        {/* Header & Lock Mode Status */}
        <div
          onContextMenu={onRenameContext(
            "scaling.sec.HARMONIC",
            'SCALING & HARMONICS (₹ / 1/8" SQ)',
            "Scaling Popover Header"
          )}
          title="Right-click to rename"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "9.5px",
            fontWeight: "bold",
            color: "#1E2A24",
            borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
            paddingBottom: "6px",
          }}
        >
          <span>⚖ {getLabel("scaling.sec.HARMONIC", 'SCALING (₹ / 1/8" SQ)')}</span>
          <span
            style={{
              fontSize: "8.5px",
              padding: "2px 6px",
              borderRadius: "3px",
              backgroundColor: isCustomMode ? "#FEF3C7" : "#E8F5E9",
              color: isCustomMode ? "#B45309" : "#1B5E20",
              border: `1px solid ${isCustomMode ? "#F59E0B" : "#2E7D32"}`,
            }}
          >
            {isCustomMode ? "🔒 CUSTOM" : "✓ AUTO_FIT"}
          </span>
        </div>

        {/* Mode Toggle: Auto-Fit vs Custom Lock */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "5px" }}>
          <button
            onClick={switchToAutoFit}
            style={{
              ...pillBtnStyle,
              padding: "5px 6px",
              backgroundColor: !isCustomMode ? "#E8F5E9" : "#FFFFFF",
              borderColor: !isCustomMode ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
              color: !isCustomMode ? "#1B5E20" : "#555",
              fontWeight: !isCustomMode ? "bold" : "normal",
            }}
            title="Automatically fit visible candles vertically with headroom and cushion"
          >
            ✓ Auto-Fit
          </button>
          <button
            onClick={switchToCustomLock}
            style={{
              ...pillBtnStyle,
              padding: "5px 6px",
              backgroundColor: isCustomMode ? "#FEF3C7" : "#FFFFFF",
              borderColor: isCustomMode ? "#D97706" : "rgba(74, 120, 102, 0.35)",
              color: isCustomMode ? "#92400E" : "#555",
              fontWeight: isCustomMode ? "bold" : "normal",
            }}
            title="Lock the current ₹/sq scale across pan, zoom, and timeframe changes"
          >
            🔒 Custom Lock
          </button>
        </div>

        {/* Direct ₹/sq Numeric Input + Step (- / +) Adjustments */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "5px",
            padding: "7px",
            backgroundColor: "rgba(74, 120, 102, 0.07)",
            border: "1px solid rgba(74, 120, 102, 0.22)",
            borderRadius: "5px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "8.5px",
              fontWeight: "bold",
              color: "#2A4B3E",
            }}
          >
            <span>DIRECT ₹/SQ SCALE (≥ 0.01)</span>
            <span style={{ color: "#1B5E20" }}>
              Active: ₹{Number(safeScale.toFixed(4))}/sq
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
            <button
              onClick={() => stepScale(-stepSize)}
              style={{
                ...pillBtnStyle,
                padding: "4px 7px",
                fontWeight: "bold",
                minWidth: "34px",
              }}
              title={`Decrease scale by ₹${stepSize}/sq`}
            >
              −{stepSize}
            </button>
            <input
              type="number"
              min={0.01}
              max={10000}
              step="any"
              placeholder={String(Number(safeScale.toFixed(4)))}
              value={directInput}
              onChange={(e) => {
                setDirectInput(e.target.value);
                if (inputError) setInputError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyDirectScale();
                }
              }}
              style={{
                flex: 1,
                minWidth: 0,
                padding: "4px 6px",
                fontSize: "11px",
                fontFamily: "'Courier New', Courier, monospace",
                border: "1px solid rgba(74, 120, 102, 0.45)",
                borderRadius: "3px",
                outline: "none",
                backgroundColor: "#FFFFFF",
                color: "#1B5E20",
                fontWeight: "bold",
              }}
              title="Type any positive ₹/sq scale (e.g. 25, 33.3333, 50, 100) and press Enter or Apply"
            />
            <button
              onClick={() => stepScale(stepSize)}
              style={{
                ...pillBtnStyle,
                padding: "4px 7px",
                fontWeight: "bold",
                minWidth: "34px",
              }}
              title={`Increase scale by ₹${stepSize}/sq`}
            >
              +{stepSize}
            </button>
            <button
              onClick={applyDirectScale}
              style={{
                ...pillBtnStyle,
                padding: "4px 9px",
                backgroundColor: "#E8F5E9",
                borderColor: "#2E7D32",
                color: "#1B5E20",
                fontWeight: "bold",
              }}
            >
              Apply
            </button>
          </div>
          {inputError && (
            <div style={{ fontSize: "8.5px", color: "#B91C1C", fontWeight: "bold" }}>
              {inputError}
            </div>
          )}
        </div>

        {/* Quick Gann Harmonic Presets (Categories 1–4 from gannScalePresets.ts) */}
        {GANN_HARMONIC_CATEGORIES.map((cat) => (
          <div key={cat.id} style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <div style={{ fontSize: "8.5px", fontWeight: "bold", color: "#2A4B3E", letterSpacing: "0.2px" }}>
              {cat.title}
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  cat.id === "ROUND_STEPS"
                    ? "repeat(2, 1fr)"
                    : cat.id === "FINE_FRACTIONS"
                    ? "repeat(4, 1fr)"
                    : "repeat(5, 1fr)",
                gap: "4px",
              }}
            >
              {cat.entries.map((entry) => {
                const isCurrent = Math.abs(safeScale - entry.value) < 0.005;
                return (
                  <button
                    key={`${cat.id}-${entry.value}`}
                    onClick={() => setCustomScale(entry.value)}
                    title={`${cat.title}: ₹${entry.value}/sq${entry.sublabel ? ` (${entry.sublabel})` : ""}`}
                    style={{
                      ...pillBtnStyle,
                      padding: "3px 2px",
                      fontSize: "9px",
                      flexDirection: "column",
                      gap: "1px",
                      backgroundColor: isCurrent ? "#FFF8E1" : "#FFFFFF",
                      borderColor: isCurrent ? "#FFA000" : "rgba(74, 120, 102, 0.35)",
                      color: isCurrent ? "#B78103" : "#2C3E35",
                      fontWeight: isCurrent ? "bold" : "normal",
                    }}
                  >
                    <span style={{ fontWeight: "bold" }}>{entry.label}</span>
                    {entry.sublabel && (
                      <span style={{ fontSize: "7.5px", opacity: 0.72 }}>{entry.sublabel}</span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Custom Square Number Generator (n -> n²) */}
            {cat.id === "SQUARE_NUMBERS" && (
              <div style={{ display: "flex", alignItems: "center", gap: "5px", marginTop: "2px" }}>
                <span style={{ fontSize: "8.5px", fontWeight: "bold", color: "#5A6B62" }}>
                  Custom n²:
                </span>
                <input
                  type="number"
                  step="1"
                  min={1}
                  max={100}
                  placeholder="n (e.g. 13)"
                  value={customSquareN}
                  onChange={(e) => setCustomSquareN(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const n = parseFloat(customSquareN);
                      if (Number.isFinite(n) && n > 0) {
                        setCustomScale(n * n);
                        setCustomSquareN("");
                      }
                    }
                  }}
                  style={{
                    flex: 1,
                    padding: "3px 5px",
                    fontSize: "10px",
                    fontFamily: "'Courier New', Courier, monospace",
                    border: "1px solid rgba(74, 120, 102, 0.45)",
                    borderRadius: "3px",
                    outline: "none",
                    backgroundColor: "#FFFFFF",
                    color: "#1B5E20",
                  }}
                />
                <button
                  onClick={() => {
                    const n = parseFloat(customSquareN);
                    if (Number.isFinite(n) && n > 0) {
                      setCustomScale(n * n);
                      setCustomSquareN("");
                    }
                  }}
                  style={{
                    ...pillBtnStyle,
                    padding: "3px 8px",
                    fontSize: "9px",
                    fontWeight: "bold",
                  }}
                >
                  Set n²
                </button>
              </div>
            )}
          </div>
        ))}

        {/* Viewport Framing & Base-Unit Display */}
        <div
          style={{
            borderTop: "1px solid rgba(74, 120, 102, 0.22)",
            paddingTop: "6px",
            display: "flex",
            flexDirection: "column",
            gap: "5px",
          }}
        >
          <div
            onContextMenu={onRenameContext("scaling.sec.ZOOM", "ISOTROPIC ZOOM & FRAMING", "Isotropic Zoom Header")}
            title="Right-click to rename"
            style={{ fontSize: "8.5px", fontWeight: "bold", color: "#4A7866" }}
          >
            {getLabel("scaling.sec.ZOOM", "ISOTROPIC ZOOM & FRAMING")}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "4px" }}>
            <button onClick={onZoomIn} style={{ ...pillBtnStyle, fontWeight: "bold" }} title="Zoom In (1:1 Isotropic)">
              + In
            </button>
            <button onClick={onZoomOut} style={{ ...pillBtnStyle, fontWeight: "bold" }} title="Zoom Out (1:1 Isotropic)">
              − Out
            </button>
            <button onClick={() => setZoom(1.0)} style={{ ...pillBtnStyle, fontWeight: "bold" }} title="Reset Zoom to 100% 1:1">
              1:1
            </button>
            <button
              onClick={() => {
                const { screenWidth, screenHeight } = useGridState.getState();
                resetView(screenWidth || window.innerWidth, screenHeight || window.innerHeight);
                onClose();
              }}
              style={pillBtnStyle}
              title="Reset View to Fixed Origin (0, 0)"
            >
              Origin
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px" }}>
            <button
              onClick={() => {
                fitViewportToActiveCandles();
                onClose();
              }}
              style={{ ...pillBtnStyle, fontSize: "9px" }}
              title="Center visible candles inside viewport"
            >
              🎯 Center Candles
            </button>
            <button
              onClick={toggleBaseUnitCardTransparent}
              style={{
                ...pillBtnStyle,
                fontSize: "9px",
                backgroundColor: isBaseUnitCardTransparent ? "#E8F5E9" : "#FFFFFF",
                borderColor: isBaseUnitCardTransparent ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                color: isBaseUnitCardTransparent ? "#1B5E20" : "#2C3E35",
              }}
              title="Toggle top-right BASE-UNIT (1/8&quot; SQ) card transparency"
            >
              {isBaseUnitCardTransparent ? "🌓 Card: Trans" : "🌔 Card: Solid"}
            </button>
          </div>
        </div>
      </div>

      {/* Sticky Footer with Done Action */}
      <div
        style={{
          padding: "7px 10px",
          borderTop: "1px solid rgba(74, 120, 102, 0.25)",
          backgroundColor: "#F3F2EB",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
        }}
      >
        <span style={{ fontSize: "8.5px", color: "#546E7A" }}>
          Saved per script · Esc to close
        </span>
        <button
          onClick={onClose}
          style={{
            ...pillBtnStyle,
            padding: "4px 14px",
            backgroundColor: "#1B5E20",
            borderColor: "#1B5E20",
            color: "#FFFFFF",
            fontWeight: "bold",
          }}
        >
          Done
        </button>
      </div>
    </div>
  );
};
