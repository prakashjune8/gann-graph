import React, { useState } from "react";
import { useGridState } from "../store/useGridState";

const HUD_EXPANDED_KEY = "gann_drafting_hud_expanded_v1";

/**
 * W.D. Gann Digital Drafting Desk — Compact Collapsible Drafting HUD
 * Module: src/components/CoordinateOverlay.tsx
 *
 * Defaults to a tiny single-line transparent pill in the bottom-left corner so it NEVER
 * blocks candlesticks, volume bars, or overlay labels in the critical lower-left chart zone.
 * Clicking the pill expands a transparent, plain-English details card with clear analyst metrics.
 */
export const CoordinateOverlay: React.FC = () => {
  const zoom = useGridState((s) => s.zoom);
  const cursorWorld = useGridState((s) => s.cursorWorld);
  const cursorGrid = useGridState((s) => s.cursorGrid);
  const chartMode = useGridState((s) => s.chartMode);
  const candles = useGridState((s) => s.candles);
  const patternCount = useGridState((s) => s.patternCount);
  const worldYToPrice = useGridState((s) => s.worldYToPrice);
  const showPatterns = useGridState((s) => s.showPatterns);
  const showBottomAxis = useGridState((s) => s.showBottomAxis);
  const showLeftAxis = useGridState((s) => s.showLeftAxis);

  const [isExpanded, setIsExpanded] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(HUD_EXPANDED_KEY) === "true";
    } catch {
      return false;
    }
  });

  const toggleExpanded = () => {
    setIsExpanded((prev) => {
      const next = !prev;
      try {
        if (typeof window !== "undefined") {
          window.localStorage.setItem(HUD_EXPANDED_KEY, String(next));
        }
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const zoomPercent = Math.round(zoom * 100);
  const inchCol = (cursorGrid.col / 8).toFixed(2);
  const inchRow = (cursorGrid.row / 8).toFixed(2);
  const rawPrice = worldYToPrice(cursorWorld.y);
  const cursorPrice = Number.isFinite(rawPrice)
    ? Math.max(0, rawPrice).toLocaleString("en-IN", { maximumFractionDigits: 1 })
    : "0";

  const crispHalo = "0 0 3px rgba(255, 255, 255, 0.92), 0 0 6px rgba(250, 249, 245, 0.88)";

  if (!isExpanded) {
    return (
      <button
        onClick={toggleExpanded}
        style={{
          position: "absolute",
          bottom: showBottomAxis ? 62 : 28,
          left: showLeftAxis ? 90 : 12,
          transition: "bottom 0.2s ease, left 0.2s ease",
          backgroundColor: "rgba(247, 246, 240, 0.42)",
          border: "1px solid rgba(74, 120, 102, 0.45)",
          borderRadius: 4,
          padding: "3px 8px",
          fontFamily: "'Courier New', Courier, monospace",
          fontSize: "10px",
          fontWeight: "bold",
          color: "#1B5E20",
          textShadow: crispHalo,
          cursor: "pointer",
          zIndex: 55,
          display: "flex",
          alignItems: "center",
          gap: "7px",
          whiteSpace: "nowrap",
        }}
        title="Click to expand W.D. Gann Drafting HUD details (Price, Grid Squares, Inches, Bars, Patterns)"
      >
        <span>📊 HUD ▴</span>
        <span style={{ color: "#111827" }}>₹{cursorPrice}</span>
        <span style={{ color: "#37474F" }}>{zoomPercent}%</span>
      </button>
    );
  }

  return (
    <div
      style={{
        position: "absolute",
        bottom: showBottomAxis ? 62 : 28,
        left: showLeftAxis ? 90 : 12,
        transition: "bottom 0.2s ease, left 0.2s ease",
        backgroundColor: "rgba(247, 246, 240, 0.42)",
        border: "1.2px solid rgba(74, 120, 102, 0.50)",
        borderRadius: 6,
        padding: "7px 11px",
        boxShadow: "0 2px 8px rgba(0, 0, 0, 0.06)",
        fontFamily: "'Courier New', Courier, monospace",
        fontSize: "10.5px",
        color: "#111827",
        textShadow: crispHalo,
        lineHeight: 1.45,
        zIndex: 55,
        width: 318,
        boxSizing: "border-box",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderBottom: "1px solid rgba(74, 120, 102, 0.25)",
          paddingBottom: 4,
          marginBottom: 5,
          fontWeight: "bold",
        }}
      >
        <span style={{ color: "#14532D" }}>📊 GANN DRAFTING HUD</span>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <span
            style={{
              backgroundColor: "rgba(46, 125, 50, 0.82)",
              color: "#FFFFFF",
              textShadow: "none",
              fontSize: "8.5px",
              padding: "1.5px 5px",
              borderRadius: 3,
              fontWeight: "bold",
            }}
            title="Horizontal and vertical 1/8-inch grid squares are locked 1:1 so 45° Gann angles stay true"
          >
            1:1 LOCKED
          </span>
          <button
            onClick={toggleExpanded}
            style={{
              backgroundColor: "rgba(255, 255, 255, 0.55)",
              border: "1px solid rgba(74, 120, 102, 0.55)",
              borderRadius: 3,
              padding: "1px 5px",
              fontSize: "9px",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              color: "#111827",
              cursor: "pointer",
              pointerEvents: "auto",
            }}
            title="Minimize HUD to a tiny corner pill for an unobstructed chart view"
          >
            ▾ Hide
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px 10px" }}>
        <div title="Exact price in ₹ at your cursor's vertical position">
          <span style={{ color: "#2E5945" }}>Price:</span>{" "}
          <strong style={{ color: "#14532D" }}>₹{cursorPrice}</strong>
        </div>
        <div title="Current chart zoom level (1:1 aspect ratio preserved)">
          <span style={{ color: "#2E5945" }}>Zoom:</span>{" "}
          <strong>{zoomPercent}%</strong> ({zoom.toFixed(2)}x)
        </div>

        <div title="Cursor position counted in 1/8-inch grid squares from origin (0, 0)">
          <span style={{ color: "#2E5945" }}>Grid Sq:</span>{" "}
          <strong>
            {cursorGrid.col}×{cursorGrid.row}
          </strong>
        </div>
        <div title="Equivalent physical distance in inches on K&E 8×8 paper (8 squares = 1 inch)">
          <span style={{ color: "#2E5945" }}>Inches:</span>{" "}
          <strong>
            {inchCol}" × {inchRow}"
          </strong>
        </div>

        <div title="Total candles/bars currently loaded in the chart">
          <span style={{ color: "#2E5945" }}>Loaded:</span>{" "}
          <strong>{candles.length.toLocaleString("en-IN")} bars</strong>
        </div>
        <div title="Detected candlestick patterns across the loaded history">
          <span style={{ color: "#2E5945" }}>Patterns:</span>{" "}
          <strong style={{ color: "#B91C1C" }}>
            {showPatterns ? patternCount.toLocaleString("en-IN") : "Hidden"}
          </strong>
        </div>
      </div>

      <div
        style={{
          marginTop: 4,
          paddingTop: 3,
          borderTop: "1px dashed rgba(74, 120, 102, 0.25)",
          fontSize: "9.5px",
          color: "#37474F",
          display: "flex",
          justifyContent: "space-between",
        }}
      >
        <span>Mode: {chartMode.replace(/_/g, " ")}</span>
        <span>Drag: Pan · Scroll: Zoom</span>
      </div>
    </div>
  );
};
