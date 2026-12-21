import React, { useEffect, useState } from "react";
import { useGridState } from "../store/useGridState";
import {
  resolveGeneralSheetSpec,
  clampOverlayOpacity,
  clampPriceMultiplier,
  clampRepeatCount,
  resolveOverlayAnchor,
} from "../modules/transparent-overlay";

const SCALE_CARD_WIDTH = 312;
const SCALE_CARD_HEIGHT = 34;

/**
 * W.D. Gann Digital Drafting Desk — Top-Layer Equal-Sized Transparent Top-Right Scale Stack
 * Module: src/components/BaseUnitCornerReadout.tsx
 *
 * Always renders on the top-most UI layer (zIndex: 250) above canvas candles, overlays, and pattern labels,
 * locked strictly in top-right screen coordinates so zoom in/out and pan NEVER move it.
 *
 * Both cards (Graph Scale & Active Overlay Scale) share identical pixel dimensions (312px × 34px),
 * default to Transparent mode with pointerEvents: "none" (except the toggle button),
 * and stay cleanly clear of the K&E 8×8 toolbar at every window width.
 */
const EMPTY_CANDLES: never[] = [];

export const BaseUnitCornerReadout: React.FC = () => {
  const pricePerUnit = useGridState((s) => s.pricePerUnit);
  const timePerUnit = useGridState((s) => s.timePerUnit);
  const showTopAxis = useGridState((s) => s.showTopAxis);
  const showLeftAxis = useGridState((s) => s.showLeftAxis);
  const showRightAxis = useGridState((s) => s.showRightAxis);
  const scaleLockMode = useGridState((s) => s.scaleLockMode);
  const customScaleLocked = useGridState((s) => s.customScaleLocked);
  const autoFitY = useGridState((s) => s.autoFitY);
  const isTransparent = useGridState((s) => s.isBaseUnitCardTransparent);
  const toggleTransparent = useGridState((s) => s.toggleBaseUnitCardTransparent);

  // Active Transparent Sheet & Master 360° Circle states for the stacked overlay scale readout (gated when OFF — P2-5)
  const transparentOverlay = useGridState((s) => (s.transparentOverlay.enabled ? s.transparentOverlay : null));
  const master360Circle = useGridState((s) => (s.master360Circle.enabled ? s.master360Circle : null));
  const lowestSeed = useGridState((s) => (s.transparentOverlay.enabled ? s.lowestSeed : null));
  const highestSeed = useGridState((s) => (s.transparentOverlay.enabled ? s.highestSeed : null));
  const tieredSeeds = useGridState((s) => (s.transparentOverlay.enabled ? s.tieredSeeds : EMPTY_CANDLES));
  const candles = useGridState((s) => (s.transparentOverlay.enabled ? s.candles : EMPTY_CANDLES));

  // Dynamic collision guard: ensures K&E 8×8 toolbar never overlaps this scale stack even on narrow screens
  const [safeTop, setSafeTop] = useState<number>(showTopAxis ? 34 : 8);

  useEffect(() => {
    const baseTop = showTopAxis ? 34 : 8;
    const rightOffset = showRightAxis ? 96 : 16;
    const targetToolbarLeft = showLeftAxis ? 90 : 10;

    let ro: ResizeObserver | null = null;
    let observedEl: HTMLElement | null = null;

    const computeSafeTop = () => {
      const tb = document.getElementById("gann-drafting-toolbar");
      if (!tb) {
        if (ro && observedEl) {
          ro.disconnect();
          observedEl = null;
        }
        setSafeTop(baseTop);
        return;
      }
      if (tb !== observedEl && typeof ResizeObserver !== "undefined") {
        ro?.disconnect();
        ro = new ResizeObserver(computeSafeTop);
        ro.observe(tb);
        observedEl = tb;
      }
      const tbRect = tb.getBoundingClientRect();
      // Deterministic target right edge & bottom so 180ms CSS left/top transition never causes overlap (P1-7)
      const measuredWidth = Math.max(tbRect.width, tb.scrollWidth);
      const effectiveRight = Math.max(tbRect.left, targetToolbarLeft) + measuredWidth;
      const targetBottom = baseTop + Math.ceil(tbRect.height);
      const stackLeft = window.innerWidth - rightOffset - SCALE_CARD_WIDTH;
      if (effectiveRight + 8 > stackLeft) {
        setSafeTop(Math.max(baseTop, targetBottom + 8));
      } else {
        setSafeTop(baseTop);
      }
    };

    computeSafeTop();
    window.addEventListener("resize", computeSafeTop);
    const tbInitial = document.getElementById("gann-drafting-toolbar");
    tbInitial?.addEventListener("transitionend", computeSafeTop);
    let mo: MutationObserver | null = null;
    const rootEl = document.getElementById("root");
    const observeRoot = (rootEl?.firstElementChild as HTMLElement | null) || rootEl || document.body;
    if (typeof MutationObserver !== "undefined" && observeRoot) {
      mo = new MutationObserver(() => {
        const currentTb = document.getElementById("gann-drafting-toolbar");
        if (currentTb !== observedEl) {
          computeSafeTop();
        }
      });
      // Observe only direct children of #root/container (toolbar mount/unmount in Zen Mode) instead of full document.body subtree (Phase C)
      mo.observe(observeRoot, { childList: true, subtree: false });
    }
    return () => {
      window.removeEventListener("resize", computeSafeTop);
      tbInitial?.removeEventListener("transitionend", computeSafeTop);
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [showTopAxis, showLeftAxis, showRightAxis]);

  // Format cleanly up to 4 decimals without noisy trailing zeros (e.g. 25, 12.5, 3.125, 33.3333)
  const safePpu = Number.isFinite(pricePerUnit) && pricePerUnit > 0 && pricePerUnit <= 10000 ? pricePerUnit : 25;
  const formattedPrice = String(Number(safePpu.toFixed(4)));
  const cleanTime = timePerUnit || "1D";

  // Mode badge styling
  let badgeText = "✓ Auto-Fit";
  let badgeBg = isTransparent ? "rgba(232, 245, 233, 0.42)" : "#E8F5E9";
  let badgeColor = "#1B5E20";
  let badgeBorder = "rgba(46, 125, 50, 0.65)";

  const isCustomMode = customScaleLocked || scaleLockMode === "CUSTOM" || !autoFitY;
  if (isCustomMode) {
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

  if (transparentOverlay) {
    const anchor = resolveOverlayAnchor({
      config: transparentOverlay,
      lowestSeed,
      highestSeed,
      tieredSeeds,
      candles,
      timePerUnit: cleanTime,
    });
    if (anchor) {
      const opacity = clampOverlayOpacity(transparentOverlay.opacity);
      const mult = clampPriceMultiplier(transparentOverlay.priceMultiplier ?? 1);
      const multTag = mult !== 1 ? ` ×${mult}` : "";
      let timeCols = 144;
      let priceSpan = 144 * safePpu * mult;
      let sheetTitle = "SQ 144";
      let accentColor = "#047857";

      if (transparentOverlay.mode === "GENERAL") {
        const spec = resolveGeneralSheetSpec(transparentOverlay.generalType);
        timeCols = spec.units;
        priceSpan = Math.max(safePpu * 2, spec.units * safePpu * mult);
        sheetTitle = spec.shortLabel.toUpperCase();
        accentColor = spec.id === "CIRCLE360" ? "#0E7490" : "#047857";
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
        actualPRep = Math.max(1, Math.min(pRep, Math.ceil((priceHigh - priceLow) / Math.max(1e-6, priceSpan))));
      }
      const totalPriceSpan = Math.max(0, priceHigh - priceLow);
      const rawEffPpu = priceSpan / Math.max(1, timeCols);
      const effPpuNum = Math.round(rawEffPpu * 10000) / 10000;
      const yUnitsAligned = Math.round((totalPriceSpan / Math.max(1e-6, rawEffPpu)) * 100) / 100;
      const repTag = tRep > 1 || actualPRep > 1 ? ` [${tRep}×${actualPRep}]` : "";

      overlaySummary = {
        title: `${sheetTitle}${multTag}${repTag}`,
        opacityPct: Math.round(opacity * 100),
        anchorLabel: anchor.anchorLabel,
        xUnits: timeCols * tRep,
        yUnits: yUnitsAligned,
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
    borderRadius: "8px",
    padding: "3px 7px",
    fontFamily: "'Courier New', Courier, monospace",
    color: "#111827",
    textShadow: crispHalo,
    boxShadow: isTransparent
      ? "0 1px 4px rgba(0, 0, 0, 0.05)"
      : "0 4px 14px rgba(30, 42, 36, 0.14)",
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
        gap: "4px",
        userSelect: "none",
        pointerEvents: "none",
      }}
    >
      {/* 1. GRAPH SCALE CARD — Slim Single-Row 34px Capsule Matching Menu Bar Height */}
      <div
        style={{
          ...sharedCardBase,
          backgroundColor: isTransparent ? "rgba(247, 246, 240, 0.26)" : "#F7F6F0",
          border: isTransparent
            ? "1px solid rgba(46, 125, 50, 0.45)"
            : "1px solid rgba(46, 125, 50, 0.65)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "6px",
        }}
        title="Top-Layer K&E 1/8-Inch Base-Unit Readout: 1 Minor Square = [X: 1 Bar, Y: ₹/sq]"
      >
        {/* Miniature 1/8-Inch Drafting Square Representation (22×22px to match 34px bar) */}
        <div
          style={{
            width: "22px",
            height: "22px",
            backgroundColor: isTransparent ? "rgba(250, 249, 245, 0.35)" : "#FAF9F5",
            border: "1.4px solid rgba(27, 94, 32, 0.78)",
            borderRadius: "2px",
            position: "relative",
            display: "flex",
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
              backgroundColor: "rgba(46, 125, 50, 0.28)",
              top: "50%",
              left: 0,
            }}
          />
          <div
            style={{
              position: "absolute",
              height: "100%",
              width: "1px",
              backgroundColor: "rgba(46, 125, 50, 0.28)",
              left: "50%",
              top: 0,
            }}
          />
          <span
            style={{
              fontSize: "7.5px",
              fontWeight: "bold",
              color: "#1B5E20",
              zIndex: 1,
              backgroundColor: isTransparent ? "rgba(250, 249, 245, 0.55)" : "rgba(250, 249, 245, 0.95)",
              padding: "0 1px",
              lineHeight: 1,
            }}
          >
            1/8"
          </span>
        </div>

        {/* Single-Row Compact Coordinate Readout: X & Y */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "5px",
            fontSize: "10.5px",
            whiteSpace: "nowrap",
            flex: 1,
            minWidth: 0,
          }}
        >
          <span>
            <span style={{ color: "#14532D", fontWeight: "bold" }}>X:</span>
            <strong style={{ color: "#111827" }}>1b({cleanTime})</strong>
          </span>
          <div style={{ width: "1px", height: "14px", backgroundColor: "rgba(74, 120, 102, 0.38)", flexShrink: 0 }} />
          <span>
            <span style={{ color: "#14532D", fontWeight: "bold" }}>Y:</span>
            <strong style={{ color: "#14532D" }}>₹{formattedPrice}</strong>
            <span style={{ fontSize: "9px", color: "#37474F", fontWeight: "bold" }}>/sq</span>
          </span>
        </div>

        {/* Compact Status Badge & Transparent/Opaque Toggle */}
        <div style={{ display: "flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
          <span
            style={{
              fontSize: "8.5px",
              padding: "2px 4px",
              borderRadius: "4px",
              backgroundColor: badgeBg,
              color: badgeColor,
              border: `1px solid ${badgeBorder}`,
              fontWeight: "bold",
              whiteSpace: "nowrap",
              lineHeight: 1,
            }}
            title={`Scale Mode: ${badgeText}`}
          >
            {isCustomMode ? "🔒" : "✓Fit"}
          </span>
          <button
            type="button"
            aria-pressed={isTransparent}
            onClick={toggleTransparent}
            style={{
              height: "22px",
              fontSize: "9px",
              padding: "0 5px",
              borderRadius: "4px",
              border: "1px solid rgba(74, 120, 102, 0.45)",
              backgroundColor: isTransparent ? "rgba(255, 255, 255, 0.50)" : "#FFFFFF",
              color: "#111827",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              cursor: "pointer",
              whiteSpace: "nowrap",
              pointerEvents: "auto",
              display: "inline-flex",
              alignItems: "center",
              gap: "2px",
            }}
            title={
              isTransparent
                ? "Transparent mode active (candles & grid visible behind scales). Click for solid Opaque mode."
                : "Opaque mode active. Click for Transparent mode."
            }
          >
            {isTransparent ? "🌓" : "🌔"}
          </button>
        </div>
      </div>

      {/* 2. OVERLAY SCALE CARD — Matching Single-Row 34px Capsule Stacked Below */}
      {overlaySummary && (
        <div
          style={{
            ...sharedCardBase,
            backgroundColor: isTransparent ? "rgba(247, 246, 240, 0.26)" : "#FAF9F5",
            border: isTransparent
              ? `1px solid ${overlaySummary.accentColor}75`
              : `1px solid ${overlaySummary.accentColor}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "5px",
            fontSize: "9.5px",
            fontWeight: "bold",
            whiteSpace: "nowrap",
            overflow: "hidden",
          }}
          title={`${overlaySummary.title} | ${overlaySummary.opacityPct}% | ${overlaySummary.anchorLabel} | X: 0..${overlaySummary.xUnits}, Y: 0..${overlaySummary.yUnits} (₹${overlaySummary.effectivePpu}/sq) | ΔP ₹${overlaySummary.deltaPriceStr}`}
        >
          <span style={{ color: overlaySummary.accentColor, overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>
            🪟 {overlaySummary.title}
          </span>
          <span style={{ color: "#1E2A24", flexShrink: 0 }}>
            {overlaySummary.xUnits >= 10000 ? `${Math.round(overlaySummary.xUnits / 100) / 10}k` : overlaySummary.xUnits}×
            {overlaySummary.yUnits >= 10000 ? `${Math.round(overlaySummary.yUnits / 100) / 10}k` : overlaySummary.yUnits}
          </span>
          <span style={{ color: overlaySummary.accentColor, flexShrink: 0 }}>
            ₹{overlaySummary.effectivePpu}/sq
          </span>
          <span style={{ color: "#546E7A", fontSize: "8.5px", flexShrink: 0 }}>
            {overlaySummary.opacityPct}%
          </span>
        </div>
      )}
      {/* 3. MASTER 360° CIRCLE SCALE CARD — Matching Single-Row 34px Capsule Stacked Below (P2-5) */}
      {master360Circle && (
        <div
          style={{
            ...sharedCardBase,
            backgroundColor: isTransparent ? "rgba(247, 246, 240, 0.26)" : "#FAF9F5",
            border: isTransparent
              ? "1px solid rgba(4, 120, 87, 0.55)"
              : "1px solid #047857",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "5px",
            fontSize: "9.5px",
            fontWeight: "bold",
            whiteSpace: "nowrap",
            overflow: "hidden",
          }}
          title={`Master 360° Circle ${master360Circle.scaleFactor ?? 1}× | ${Math.round((master360Circle.opacity ?? 0.4) * 100)}% | Repeats ${master360Circle.timeRepeat ?? 1}×${master360Circle.priceRepeat ?? 1} | 360° Span ₹${Math.round(72 * (master360Circle.scaleFactor ?? 1) * safePpu).toLocaleString("en-IN")}`}
        >
          <span style={{ color: "#047857", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>
            🧭 Master 360° {master360Circle.scaleFactor ?? 1}×{master360Circle.direction === "DOWN" ? "↓" : "↑"}
          </span>
          <span style={{ color: "#1E2A24", flexShrink: 0 }}>
            {72 * (master360Circle.scaleFactor ?? 1)}×{72 * (master360Circle.scaleFactor ?? 1)}
          </span>
          <span style={{ color: "#047857", flexShrink: 0 }}>
            ₹{Math.round(72 * (master360Circle.scaleFactor ?? 1) * safePpu).toLocaleString("en-IN")}/360°
          </span>
          <span style={{ color: "#546E7A", fontSize: "8.5px", flexShrink: 0 }}>
            {Math.round((master360Circle.opacity ?? 0.4) * 100)}%
          </span>
        </div>
      )}
    </div>
  );
};
