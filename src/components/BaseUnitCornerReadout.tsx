import React, { useEffect, useState } from "react";
import { useGridState } from "../store/useGridState";
import {
  GENERAL_SHEET_SPECS,
  clampOverlayOpacity,
  clampPriceMultiplier,
  clampRepeatCount,
  resolveOverlayAnchor,
} from "../modules/transparent-overlay";

const SCALE_CARD_WIDTH = 352;
const SCALE_CARD_HEIGHT = 66;

/**
 * W.D. Gann Digital Drafting Desk — Top-Layer Equal-Sized Transparent Top-Right Scale Stack
 * Module: src/components/BaseUnitCornerReadout.tsx
 *
 * Always renders on the top-most UI layer (zIndex: 250) above canvas candles, overlays, and pattern labels,
 * locked strictly in top-right screen coordinates so zoom in/out and pan NEVER move it.
 *
 * Both cards (Graph Scale & Active Overlay Scale) share identical pixel dimensions (352px × 66px),
 * default to Transparent mode with pointerEvents: "none" (except the toggle button),
 * and stay cleanly clear of the K&E 8×8 toolbar at every window width.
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

  // Active Transparent Sheet Overlay state for the stacked overlay scale readout
  const transparentOverlay = useGridState((s) => s.transparentOverlay);
  const lowestSeed = useGridState((s) => s.lowestSeed);
  const highestSeed = useGridState((s) => s.highestSeed);
  const candles = useGridState((s) => s.candles);

  // Dynamic collision guard: ensures K&E 8×8 toolbar never overlaps this scale stack even on narrow screens
  const [safeTop, setSafeTop] = useState<number>(showTopAxis ? 34 : 8);

  useEffect(() => {
    const baseTop = showTopAxis ? 34 : 8;
    const rightOffset = showRightAxis ? 96 : 16;

    const computeSafeTop = () => {
      const tb = document.getElementById("gann-drafting-toolbar");
      if (!tb) {
        setSafeTop(baseTop);
        return;
      }
      const tbRect = tb.getBoundingClientRect();
      const stackLeft = window.innerWidth - rightOffset - SCALE_CARD_WIDTH;
      // Only push down if the toolbar actually overlaps horizontally with the top-right scale lane
      if (tbRect.right + 8 > stackLeft) {
        setSafeTop(Math.max(baseTop, Math.ceil(tbRect.bottom) + 8));
      } else {
        setSafeTop(baseTop);
      }
    };

    computeSafeTop();
    window.addEventListener("resize", computeSafeTop);
    const tb = document.getElementById("gann-drafting-toolbar");
    let ro: ResizeObserver | null = null;
    if (tb && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(computeSafeTop);
      ro.observe(tb);
    }
    return () => {
      window.removeEventListener("resize", computeSafeTop);
      if (ro) ro.disconnect();
    };
  }, [showTopAxis, showRightAxis]);

  // Format cleanly up to 4 decimals without noisy trailing zeros (e.g. 25, 12.5, 3.125, 33.3333)
  const safePpu = Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25;
  const formattedPrice = String(Number(safePpu.toFixed(4)));
  const cleanTime = timePerUnit || "1D";

  // Mode badge styling
  let badgeText = "✓ Auto-Fit";
  let badgeBg = isTransparent ? "rgba(232, 245, 233, 0.42)" : "#E8F5E9";
  let badgeColor = "#1B5E20";
  let badgeBorder = "rgba(46, 125, 50, 0.65)";

  if (scaleLockMode === "VIBRATION_LOCKED") {
    badgeText = "⚡ SutraScale";
    badgeBg = isTransparent ? "rgba(224, 242, 241, 0.42)" : "#E0F2F1";
    badgeColor = "#004D40";
    badgeBorder = "rgba(0, 121, 107, 0.65)";
  } else if (scaleLockMode === "CUSTOM" || !autoFitY) {
    badgeText = "🔒 Custom";
    badgeBg = isTransparent ? "rgba(255, 248, 225, 0.48)" : "#FFF8E1";
    badgeColor = "#92400E";
    badgeBorder = "rgba(217, 119, 6, 0.65)";
  }

  // Compute active Transparent Sheet Overlay scaling data (mirrors TransparentOverlayEngine.ts)
  let overlaySummary: {
    title: string;
    opacityPct: number;
    anchorLabel: string;
    xUnits: number;
    yUnits: number;
    effectivePpu: string;
    deltaPriceStr: string;
    accentColor: string;
  } | null = null;

  if (transparentOverlay.enabled) {
    const anchor = resolveOverlayAnchor({
      config: transparentOverlay,
      lowestSeed,
      highestSeed,
      candles,
    });
    if (anchor) {
      const opacity = clampOverlayOpacity(transparentOverlay.opacity);
      const mult = clampPriceMultiplier(transparentOverlay.priceMultiplier ?? 1);
      const multTag = mult !== 1 ? ` ×${mult}` : "";
      let timeCols = 144;
      let priceSpan = 144 * safePpu * mult;
      let sheetTitle = "SQ 144";
      let accentColor = "#0F766E";

      if (transparentOverlay.mode === "GENERAL") {
        const spec = GENERAL_SHEET_SPECS[transparentOverlay.generalType] || GENERAL_SHEET_SPECS.SQ144;
        timeCols = spec.units;
        priceSpan = Math.max(safePpu * 2, spec.units * safePpu * mult);
        sheetTitle = spec.shortLabel.toUpperCase();
        accentColor = transparentOverlay.generalType === "CIRCLE360" ? "#0E7490" : "#0F766E";
      } else if (transparentOverlay.mode === "PERMANENT") {
        const permN = Math.max(4, Math.min(500, Math.round(transparentOverlay.permanentSize || 19)));
        timeCols = permN;
        priceSpan = Math.max(safePpu * 2, permN * safePpu * mult);
        sheetTitle = `PERM ${permN}×${permN} (${permN * permN})`;
        accentColor = "#1D4ED8";
      } else {
        timeCols = Math.max(4, Math.round(transparentOverlay.customTimeSpan || 90));
        priceSpan = Math.max(safePpu * 2, (Number(transparentOverlay.customPriceSpan) || 90 * safePpu) * mult);
        const subs = transparentOverlay.customSubdivisions || 8;
        sheetTitle = `CUSTOM ${subs}ths`;
        accentColor = "#6D28D9";
      }

      const tRep = clampRepeatCount(transparentOverlay.timeRepeat ?? 1);
      const pRep = clampRepeatCount(transparentOverlay.priceRepeat ?? 1);

      // Compute clamped non-negative tiled price span (>= ₹0) without distorting ₹/sq
      let priceLow: number;
      let priceHigh: number;
      let actualPRep = pRep;
      if (anchor.direction === "UP") {
        priceLow = Math.max(0, anchor.anchorPrice);
        priceHigh = Math.max(priceLow + safePpu * 2, priceLow + priceSpan * pRep);
      } else {
        priceHigh = Math.max(safePpu * 2, anchor.anchorPrice);
        priceLow = Math.max(0, priceHigh - priceSpan * pRep);
        if (priceHigh - priceLow < safePpu * 2) {
          priceHigh = priceLow + safePpu * 2;
        }
        actualPRep = Math.max(1, Math.min(pRep, Math.ceil((priceHigh - priceLow) / Math.max(1e-6, priceSpan)))) as 1 | 2 | 3;
      }
      const totalPriceSpan = Math.max(0, priceHigh - priceLow);
      const effPpuNum = Math.round(safePpu * mult * 10000) / 10000;
      const repTag = tRep > 1 || actualPRep > 1 ? ` [${tRep}×${actualPRep}]` : "";

      overlaySummary = {
        title: `${sheetTitle}${multTag}${repTag}`,
        opacityPct: Math.round(opacity * 100),
        anchorLabel: anchor.anchorLabel,
        xUnits: timeCols * tRep,
        yUnits: timeCols * actualPRep,
        effectivePpu: String(effPpuNum),
        deltaPriceStr: Math.round(totalPriceSpan).toLocaleString("en-IN"),
        accentColor,
      };
    }
  }

  const crispHalo = isTransparent
    ? "0 0 3px rgba(255, 255, 255, 0.94), 0 0 6px rgba(250, 249, 245, 0.88)"
    : "none";

  const sharedCardBase: React.CSSProperties = {
    width: `${SCALE_CARD_WIDTH}px`,
    height: `${SCALE_CARD_HEIGHT}px`,
    boxSizing: "border-box",
    borderRadius: "7px",
    padding: "8px 12px",
    fontFamily: "'Courier New', Courier, monospace",
    color: "#111827",
    textShadow: crispHalo,
    boxShadow: isTransparent
      ? "0 1px 4px rgba(0, 0, 0, 0.05)"
      : "0 5px 16px rgba(30, 42, 36, 0.20)",
    transition: "background-color 0.18s ease, border-color 0.18s ease",
    pointerEvents: "none",
  };

  return (
    <div
      style={{
        position: "fixed",
        top: safeTop,
        right: showRightAxis ? 96 : 16,
        transition: "top 0.18s ease, right 0.18s ease",
        zIndex: 250,
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-end",
        gap: "6px",
        userSelect: "none",
        pointerEvents: "none",
      }}
    >
      {/* 1. GRAPH SCALE CARD — Top-Layer 1/8-Inch Base-Unit (x, y) Readout */}
      <div
        style={{
          ...sharedCardBase,
          backgroundColor: isTransparent ? "rgba(247, 246, 240, 0.22)" : "#F7F6F0",
          border: isTransparent
            ? "1.4px solid rgba(46, 125, 50, 0.45)"
            : "1.5px solid rgba(46, 125, 50, 0.70)",
          display: "flex",
          alignItems: "center",
          gap: "10px",
        }}
        title="Top-Layer K&E 1/8-Inch Base-Unit Readout: 1 Minor Square = [X: 1 Bar, Y: ₹/sq]"
      >
        {/* Miniature 1/8-Inch Drafting Square Representation */}
        <div
          style={{
            width: "34px",
            height: "34px",
            backgroundColor: isTransparent ? "rgba(250, 249, 245, 0.28)" : "#FAF9F5",
            border: "1.6px solid rgba(27, 94, 32, 0.78)",
            boxShadow: "inset 0 0 0 1px rgba(74, 120, 102, 0.18)",
            position: "relative",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "center",
            flexShrink: 0,
          }}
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
              backgroundColor: isTransparent ? "rgba(250, 249, 245, 0.48)" : "rgba(250, 249, 245, 0.95)",
              padding: "0 2px",
            }}
          >
            1/8"
          </span>
        </div>

        {/* Numerical Coordinate Data & Transparent/Opaque Toggle */}
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: "5px", flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
            <span style={{ fontSize: "10.5px", fontWeight: "bold", color: "#14532D", letterSpacing: "0.2px", whiteSpace: "nowrap" }}>
              BASE-UNIT (1/8" SQ)
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
              <span
                style={{
                  fontSize: "9px",
                  padding: "1px 5px",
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
                  fontSize: "9px",
                  padding: "1px 5px",
                  borderRadius: "3px",
                  border: "1px solid rgba(74, 120, 102, 0.55)",
                  backgroundColor: isTransparent ? "rgba(255, 255, 255, 0.42)" : "#FFFFFF",
                  color: "#111827",
                  fontWeight: "bold",
                  fontFamily: "'Courier New', Courier, monospace",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  pointerEvents: "auto",
                }}
                title={
                  isTransparent
                    ? "Transparent mode active (candles & grid visible behind scales). Click for solid Opaque mode."
                    : "Opaque mode active. Click for Transparent mode."
                }
              >
                {isTransparent ? "🌓 Trans" : "🌔 Opaque"}
              </button>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
              fontSize: "12.5px",
              paddingTop: "3px",
              borderTop: "1px solid rgba(74, 120, 102, 0.24)",
              whiteSpace: "nowrap",
            }}
          >
            <span>
              <span style={{ color: "#14532D", fontWeight: "bold" }}>X:</span>{" "}
              <strong style={{ color: "#111827" }}>1 bar ({cleanTime})</strong>
            </span>
            <div style={{ width: "1.5px", height: "14px", backgroundColor: "rgba(74, 120, 102, 0.40)" }} />
            <span>
              <span style={{ color: "#14532D", fontWeight: "bold" }}>Y:</span>{" "}
              <strong style={{ color: "#14532D", fontSize: "13px" }}>₹{formattedPrice}</strong>
              <span style={{ fontSize: "10px", color: "#37474F", fontWeight: "bold" }}>/sq</span>
            </span>
          </div>
        </div>
      </div>

      {/* 2. OVERLAY SCALE CARD — Exact Same Dimensions (352×66), Stacked Below Graph Scale */}
      {overlaySummary && (
        <div
          style={{
            ...sharedCardBase,
            backgroundColor: isTransparent ? "rgba(247, 246, 240, 0.22)" : "#FAF9F5",
            border: isTransparent
              ? `1.4px solid ${overlaySummary.accentColor}75`
              : `1.5px solid ${overlaySummary.accentColor}`,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: "5px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "6px",
              fontSize: "10.5px",
              fontWeight: "bold",
              color: overlaySummary.accentColor,
              whiteSpace: "nowrap",
              overflow: "hidden",
            }}
          >
            <span>🪟 {overlaySummary.title}</span>
            <span style={{ color: "#37474F", fontSize: "10px", overflow: "hidden", textOverflow: "ellipsis" }}>
              {overlaySummary.opacityPct}% · {overlaySummary.anchorLabel}
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "6px",
              fontSize: "11px",
              paddingTop: "3px",
              borderTop: "1px solid rgba(74, 120, 102, 0.24)",
              fontWeight: "bold",
              whiteSpace: "nowrap",
            }}
          >
            <span>
              <span style={{ color: overlaySummary.accentColor }}>X:</span> 0..{overlaySummary.xUnits} (1 bar/sq)
            </span>
            <span>
              <span style={{ color: overlaySummary.accentColor }}>Y:</span> 0..{overlaySummary.yUnits} (₹
              {overlaySummary.effectivePpu}/sq)
            </span>
            <span style={{ color: overlaySummary.accentColor }}>ΔP ₹{overlaySummary.deltaPriceStr}</span>
          </div>
        </div>
      )}
    </div>
  );
};
