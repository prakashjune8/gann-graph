import React from "react";
import { useGridState } from "../store/useGridState";

/**
 * W.D. Gann Digital Drafting Desk — Top-Layer 1/8-Inch Square Base-Unit (x, y) Corner Readout
 * Module: src/components/BaseUnitCornerReadout.tsx
 *
 * Always renders on the top-most UI layer (zIndex: 110) above canvas candles, overlays, and angle rays,
 * docked cleanly below the top toolbar row and beside/below any [x, y] coordinate pill so readouts never overlap.
 * Includes a one-click persisted Transparent / Opaque display toggle.
 */
export const BaseUnitCornerReadout: React.FC = () => {
  const pricePerUnit = useGridState((s) => s.pricePerUnit);
  const timePerUnit = useGridState((s) => s.timePerUnit);
  const showTopAxis = useGridState((s) => s.showTopAxis);
  const showRightAxis = useGridState((s) => s.showRightAxis);
  const scaleLockMode = useGridState((s) => s.scaleLockMode);
  const autoFitY = useGridState((s) => s.autoFitY);
  const isTransparent = useGridState((s) => s.isBaseUnitCardTransparent);
  const toggleTransparent = useGridState((s) => s.toggleBaseUnitCardTransparent);

  // Format cleanly up to 4 decimals without noisy trailing zeros (e.g. 25, 12.5, 3.125, 33.3333)
  const formattedPrice = Number.isFinite(pricePerUnit)
    ? String(Number(pricePerUnit.toFixed(4)))
    : "25";
  const cleanTime = timePerUnit || "1D";

  // Mode badge styling
  let badgeText = "✓ Auto-Fit";
  let badgeBg = isTransparent ? "rgba(232, 245, 233, 0.72)" : "#E8F5E9";
  let badgeColor = "#1B5E20";
  let badgeBorder = "#2E7D32";

  if (scaleLockMode === "VIBRATION_LOCKED") {
    badgeText = "⚡ SutraScale";
    badgeBg = isTransparent ? "rgba(224, 242, 241, 0.72)" : "#E0F2F1";
    badgeColor = "#004D40";
    badgeBorder = "#00796B";
  } else if (scaleLockMode === "CUSTOM" || !autoFitY) {
    badgeText = "🔒 Custom";
    badgeBg = isTransparent ? "rgba(255, 248, 225, 0.78)" : "#FFF8E1";
    badgeColor = "#B78103";
    badgeBorder = "#FFA000";
  }

  return (
    <div
      style={{
        position: "fixed",
        top: showTopAxis ? 74 : 46,
        right: showRightAxis ? 96 : 16,
        transition: "top 0.2s ease, right 0.2s ease, background-color 0.18s ease",
        backgroundColor: isTransparent ? "rgba(247, 246, 240, 0.42)" : "#F7F6F0",
        backdropFilter: isTransparent ? "blur(2px)" : "none",
        border: isTransparent
          ? "1.5px solid rgba(74, 120, 102, 0.45)"
          : "1.5px solid rgba(46, 125, 50, 0.65)",
        borderRadius: "7px",
        padding: "10px 14px",
        minWidth: "286px",
        boxShadow: isTransparent
          ? "0 2px 6px rgba(0, 0, 0, 0.08)"
          : "0 5px 16px rgba(30, 42, 36, 0.20)",
        fontFamily: "'Courier New', Courier, monospace",
        color: "#111827",
        zIndex: 110,
        display: "flex",
        alignItems: "center",
        gap: "12px",
        userSelect: "none",
        pointerEvents: "auto",
      }}
      title="Top-Layer K&E 1/8-Inch Base-Unit Readout: 1 Minor Square = [X: 1 Bar, Y: ₹/sq]"
    >
      {/* Miniature 1/8-Inch Drafting Square Representation */}
      <div
        style={{
          width: "36px",
          height: "36px",
          backgroundColor: isTransparent ? "rgba(250, 249, 245, 0.55)" : "#FAF9F5",
          border: "1.8px solid #1B5E20",
          boxShadow: "inset 0 0 0 1px rgba(74, 120, 102, 0.22)",
          position: "relative",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          flexShrink: 0,
        }}
        title="1/8-Inch Physical Square on K&E Paper (12px = 1 Minor Grid Square)"
      >
        <div
          style={{
            position: "absolute",
            width: "100%",
            height: "1px",
            backgroundColor: "rgba(46, 125, 50, 0.30)",
            top: "50%",
            left: 0,
          }}
        />
        <div
          style={{
            position: "absolute",
            height: "100%",
            width: "1px",
            backgroundColor: "rgba(46, 125, 50, 0.30)",
            left: "50%",
            top: 0,
          }}
        />
        <span
          style={{
            fontSize: "9.5px",
            fontWeight: "bold",
            color: "#1B5E20",
            zIndex: 1,
            backgroundColor: isTransparent ? "rgba(250, 249, 245, 0.72)" : "rgba(250, 249, 245, 0.95)",
            padding: "0 2px",
          }}
        >
          1/8"
        </span>
      </div>

      {/* Numerical Coordinate Data & Transparent/Opaque Toggle */}
      <div style={{ display: "flex", flexDirection: "column", gap: "5px", flex: 1 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
          <span style={{ fontSize: "11px", fontWeight: "bold", color: "#14532D", letterSpacing: "0.3px" }}>
            BASE-UNIT (1/8" SQ)
          </span>
          <span
            style={{
              fontSize: "9.5px",
              padding: "2px 6px",
              borderRadius: "3px",
              backgroundColor: badgeBg,
              color: badgeColor,
              border: `1px solid ${badgeBorder}`,
              fontWeight: "bold",
              whiteSpace: "nowrap",
            }}
          >
            {badgeText}
          </span>
          <button
            onClick={toggleTransparent}
            style={{
              fontSize: "9.5px",
              padding: "2px 6px",
              borderRadius: "3px",
              border: "1px solid rgba(74, 120, 102, 0.60)",
              backgroundColor: isTransparent ? "rgba(255, 255, 255, 0.72)" : "#FFFFFF",
              color: "#111827",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
            title={
              isTransparent
                ? "Currently Transparent (candles & grid visible behind card). Click for solid Opaque mode."
                : "Currently Opaque (solid high-contrast drafting card). Click for Transparent mode."
            }
          >
            {isTransparent ? "🌓 Trans" : "🌔 Opaque"}
          </button>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            fontSize: "13px",
            paddingTop: "2px",
            borderTop: "1px solid rgba(74, 120, 102, 0.22)",
          }}
        >
          <div>
            <span style={{ color: "#14532D", fontWeight: "bold" }}>X:</span>{" "}
            <strong style={{ color: "#111827" }}>1 bar ({cleanTime})</strong>
          </div>
          <div style={{ width: "1.5px", height: "15px", backgroundColor: "rgba(74, 120, 102, 0.40)" }} />
          <div>
            <span style={{ color: "#14532D", fontWeight: "bold" }}>Y:</span>{" "}
            <strong style={{ color: "#14532D", fontSize: "13.5px" }}>₹{formattedPrice}</strong>
            <span style={{ fontSize: "10.5px", color: "#37474F", fontWeight: "bold" }}>/sq</span>
          </div>
        </div>
      </div>
    </div>
  );
};
