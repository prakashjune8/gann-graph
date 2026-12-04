import React from "react";
import { useGridState } from "../store/useGridState";

interface TopLeftScaleReadoutProps {
  isZenMode?: boolean;
}

function formatPlainTimeframeUnit(tf: string | undefined): string {
  const raw = (tf || "1D").trim();
  switch (raw) {
    case "1D":
    case "1 Day":
      return "1 Day";
    case "1W":
      return "1 Week";
    case "1M":
      return "1 Month";
    case "60m":
      return "60 Min";
    case "15m":
      return "15 Min";
    case "5m":
      return "5 Min";
    case "1m":
      return "1 Min";
    default:
      return raw;
  }
}

/**
 * Fixed Top-Left Viewport Scale Readout Box.
 * Permanently pinned in screen coordinates (never moves or resizes during zoom/pan),
 * explicitly stating the exact X-Axis (Time) and Y-Axis (Price in ₹/sq) units in plain English.
 */
export const TopLeftScaleReadout: React.FC<TopLeftScaleReadoutProps> = ({
  isZenMode = false,
}) => {
  const pricePerUnit = useGridState((s) => s.pricePerUnit);
  const timePerUnit = useGridState((s) => s.timePerUnit);
  const subdivisions = useGridState((s) => s.subdivisions);
  const showTopAxis = useGridState((s) => s.showTopAxis);
  const showLeftAxis = useGridState((s) => s.showLeftAxis);
  const scaleLockMode = useGridState((s) => s.scaleLockMode);
  const autoFitY = useGridState((s) => s.autoFitY);
  const isTransparent = useGridState((s) => s.isBaseUnitCardTransparent);

  const safePpu = Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25;
  const formattedPpu = String(Number(safePpu.toFixed(4)));
  const majorInchPrice = String(Number((safePpu * subdivisions).toFixed(4)));
  const plainTimeUnit = formatPlainTimeframeUnit(timePerUnit);

  let modeLabel = "Auto-Fit";
  let modeColor = "#1B5E20";
  if (scaleLockMode === "VIBRATION_LOCKED") {
    modeLabel = "SutraScale Lock";
    modeColor = "#00695C";
  } else if (scaleLockMode === "CUSTOM" || !autoFitY) {
    modeLabel = "Custom Lock";
    modeColor = "#B78103";
  }

  return (
    <div
      style={{
        position: "fixed",
        top: isZenMode ? (showTopAxis ? 68 : 42) : showTopAxis ? 74 : 46,
        left: showLeftAxis ? 92 : 14,
        transition: "top 0.2s ease, left 0.2s ease, background-color 0.18s ease",
        backgroundColor: isTransparent ? "rgba(247, 246, 240, 0.48)" : "rgba(247, 246, 240, 0.94)",
        backdropFilter: isTransparent ? "blur(2px)" : "none",
        border: isTransparent
          ? "1.2px solid rgba(74, 120, 102, 0.45)"
          : "1.4px solid rgba(46, 125, 50, 0.60)",
        borderRadius: "6px",
        padding: "6px 10px",
        boxShadow: isTransparent
          ? "0 2px 6px rgba(0, 0, 0, 0.05)"
          : "0 3px 10px rgba(30, 42, 36, 0.12)",
        fontFamily: "'Courier New', Courier, monospace",
        color: "#1E2A24",
        zIndex: 108,
        display: "flex",
        flexDirection: "column",
        gap: "2px",
        userSelect: "none",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "10px",
          borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
          paddingBottom: "2px",
          marginBottom: "1px",
        }}
      >
        <span style={{ fontSize: "9.5px", fontWeight: "bold", color: "#1B5E20", letterSpacing: "0.3px" }}>
          CHART SCALE (1/8&quot; SQUARE)
        </span>
        <span style={{ fontSize: "8.5px", fontWeight: "bold", color: modeColor }}>
          {modeLabel}
        </span>
      </div>

      <div style={{ fontSize: "10px", lineHeight: 1.35 }}>
        <span style={{ fontWeight: "bold", color: "#2A4B3E" }}>X-Axis (Time):</span>{" "}
        <strong>1 bar ({plainTimeUnit})</strong> per 1/8&quot; sq{" "}
        <span style={{ fontSize: "8.5px", color: "#546E7A" }}>
          (1&quot; = {subdivisions} bars)
        </span>
      </div>

      <div style={{ fontSize: "10px", lineHeight: 1.35 }}>
        <span style={{ fontWeight: "bold", color: "#2A4B3E" }}>Y-Axis (Price):</span>{" "}
        <strong style={{ color: "#1B5E20" }}>₹{formattedPpu}</strong> per 1/8&quot; sq{" "}
        <span style={{ fontSize: "8.5px", color: "#546E7A" }}>
          (1&quot; = ₹{majorInchPrice})
        </span>
      </div>
    </div>
  );
};
