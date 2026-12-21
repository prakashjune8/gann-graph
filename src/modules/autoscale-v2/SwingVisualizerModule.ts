/**
 * W.D. Gann 3-Day Swing Visualizer Module
 * Auto-Scale V2 — Visual Overlay
 *
 * Driven reactively by Zustand `showSwingVisualizer` (per-script persisted & reset on Pure Bar).
 * Renders frustum-culled, LOD-batched structural swing markers (HH / LH for peaks, LL / HL for troughs)
 * strictly clipped inside Quadrant I (+x >= 0, price >= 0) and active axis rulers.
 */

import { GannModule } from "../../ModuleRegistry";
import { IGridBridge } from "../../core-bridge/GridBridge";
import { detectGannSwings, getSessionMinutesForSymbol, SwingNode } from "./SwingDetector";

interface LabeledSwingNode extends SwingNode {
  structureLabel: "HH" | "LH" | "LL" | "HL";
}

let unregisterOverlayFn: (() => void) | null = null;

// Memoized swing cache so 60Hz pan/zoom never re-scans the entire candle array
let cachedSwingCandlesRef: unknown = null;
let cachedSwingTf = "";
let cachedSessionMinutes = 0;
let cachedSwings: LabeledSwingNode[] = [];

function annotateSwingStructure(nodes: SwingNode[]): LabeledSwingNode[] {
  let prevHigh: number | null = null;
  let prevLow: number | null = null;
  return nodes.map((n) => {
    if (n.type === "HH") {
      const label: "HH" | "LH" = prevHigh === null || n.price >= prevHigh ? "HH" : "LH";
      prevHigh = n.price;
      return { ...n, structureLabel: label };
    } else {
      const label: "LL" | "HL" = prevLow === null || n.price <= prevLow ? "LL" : "HL";
      prevLow = n.price;
      return { ...n, structureLabel: label };
    }
  });
}

function registerSwingOverlay(bridge: IGridBridge): () => void {
  return bridge.registerOverlay("autoscale-v2-swings", (ctx, b, dims) => {
    const st = b.getState();
    if (!st.showSwingVisualizer) return;

    const candles = b.getCandles();
    // Canonical minimum 3 bars matching detectGannSwings / DisplaySeriesFormatter (P1-4)
    if (!candles || candles.length < 3) return;

    const tf = b.getTimePerUnit();
    const sessionMinutes = getSessionMinutesForSymbol(st.activeSymbol);
    if (
      candles !== cachedSwingCandlesRef ||
      tf !== cachedSwingTf ||
      sessionMinutes !== cachedSessionMinutes
    ) {
      cachedSwingCandlesRef = candles;
      cachedSwingTf = tf;
      cachedSessionMinutes = sessionMinutes;
      cachedSwings = annotateSwingStructure(detectGannSwings(candles as any, tf, sessionMinutes));
    }
    const swings = cachedSwings;
    if (swings.length === 0) return;

    const clipL = Math.max(st.showLeftAxis ? 84 : 0, Math.round(st.pan.x));
    const clipT = st.showTopAxis ? 30 : 0;
    const clipR = Math.max(clipL, dims.width - (st.showRightAxis ? 88 : 0));
    const clipB = Math.min(dims.height - (st.showBottomAxis ? 32 : 0), Math.round(st.pan.y));
    const clipW = Math.max(0, clipR - clipL);
    const clipH = Math.max(0, clipB - clipT);
    if (clipW <= 0 || clipH <= 0) return;

    const baseUnit = b.getBaseUnit();
    const zoom = b.getZoom();
    const scaledBase = baseUnit * zoom;
    const safePricePerUnit =
      Number.isFinite(st.pricePerUnit) && st.pricePerUnit > 0
        ? Math.min(10000, Math.max(0.01, st.pricePerUnit))
        : 25;
    const pxPerRupee = scaledBase / safePricePerUnit;
    const basePriceZero = st.basePrice || 0;
    const panX = st.pan.x;
    const panY = st.pan.y;

    // Binary search visible swing slice, retaining 1 flanking vertex on each side for edge-crossing segments
    const minVisibleCol = (clipL - panX) / scaledBase;
    const maxVisibleCol = (clipR - panX) / scaledBase;

    let lo = 0;
    let hi = swings.length - 1;
    let firstIdx = swings.length;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (swings[mid].col >= minVisibleCol) {
        firstIdx = mid;
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }
    lo = 0;
    hi = swings.length - 1;
    let lastIdx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (swings[mid].col <= maxVisibleCol) {
        lastIdx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    const startIdx = Math.max(0, Math.min(firstIdx, swings.length - 1) - 1);
    const endIdx = Math.min(swings.length - 1, Math.max(lastIdx, 0) + 1);
    if (startIdx > endIdx) return;

    const showLabels = scaledBase >= 3.0;
    // Avoid visual clutter when Hybrid / Swing Steps already renders right-angle Gann step lines
    const drawZigzag = st.chartMode !== "SWING_STEP" && st.chartMode !== "HYBRID_CANDLE_SWING";

    ctx.save();
    ctx.beginPath();
    ctx.rect(clipL, clipT, clipW, clipH);
    ctx.clip();

    // 1. Frustum-culled connecting dashed swing zigzag line
    if (drawZigzag && endIdx > startIdx) {
      ctx.beginPath();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = "rgba(180, 80, 60, 0.55)";
      ctx.setLineDash([4, 3]);

      const first = swings[startIdx];
      ctx.moveTo(panX + first.col * scaledBase, panY - (first.price - basePriceZero) * pxPerRupee);
      for (let i = startIdx + 1; i <= endIdx; i++) {
        const pt = swings[i];
        ctx.lineTo(panX + pt.col * scaledBase, panY - (pt.price - basePriceZero) * pxPerRupee);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 2. Render Swing Nodes (Batched LOD when zoomed out; collision-checked HH/LH/LL/HL labels at normal zoom)
    if (!showLabels) {
      // 2-draw-call batched LOD dots for 50k–100k bar datasets
      ctx.fillStyle = "#E53935";
      ctx.beginPath();
      for (let i = startIdx; i <= endIdx; i++) {
        const node = swings[i];
        if (node.type !== "HH" || !Number.isFinite(node.col) || node.col < 0 || !Number.isFinite(node.price) || node.price < 0) continue;
        const sx = Math.round(panX + node.col * scaledBase);
        const sy = Math.round(panY - (node.price - basePriceZero) * pxPerRupee) - 5;
        if (sx < clipL - 4 || sx > clipR + 4 || sy < clipT - 4 || sy > clipB + 4) continue;
        ctx.moveTo(sx + 2.2, sy);
        ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
      }
      ctx.fill();

      ctx.fillStyle = "#43A047";
      ctx.beginPath();
      for (let i = startIdx; i <= endIdx; i++) {
        const node = swings[i];
        if (node.type !== "LL" || !Number.isFinite(node.col) || node.col < 0 || !Number.isFinite(node.price) || node.price < 0) continue;
        const sx = Math.round(panX + node.col * scaledBase);
        const sy = Math.round(panY - (node.price - basePriceZero) * pxPerRupee) + 5;
        if (sx < clipL - 4 || sx > clipR + 4 || sy < clipT - 4 || sy > clipB + 4) continue;
        ctx.moveTo(sx + 2.2, sy);
        ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
      }
      ctx.fill();
    } else {
      ctx.font = "bold 9px 'Courier New', Courier, monospace";
      ctx.textAlign = "center";
      const placedLabels: { x: number; y: number; w: number; h: number }[] = [];
      // Top-right BaseUnitCornerReadout HUD collision zone (P1-8)
      const activeOverlayCardCount =
        (st.transparentOverlay?.enabled ? 1 : 0) + (st.master360Circle?.enabled ? 1 : 0);
      const cornerHudLeft = clipR - 332;
      const cornerHudBottom =
        clipT +
        (activeOverlayCardCount >= 2 ? 136 : activeOverlayCardCount === 1 ? 96 : 56) +
        (dims.width < 1180 ? 40 : 0);

      for (let i = startIdx; i <= endIdx; i++) {
        const node = swings[i];
        if (!Number.isFinite(node.col) || node.col < 0 || !Number.isFinite(node.price) || node.price < 0) {
          continue;
        }
        const sx = Math.round(panX + node.col * scaledBase);
        const rawSy = Math.round(panY - (node.price - basePriceZero) * pxPerRupee);
        if (sx < clipL - 20 || sx > clipR + 20 || rawSy < clipT - 20 || rawSy > clipB + 20) {
          continue;
        }

        const isPeak = node.type === "HH";
        const y = isPeak ? rawSy - 8 : rawSy + 8;

        ctx.beginPath();
        ctx.arc(sx, y, 4, 0, Math.PI * 2);
        ctx.fillStyle = isPeak
          ? node.structureLabel === "HH"
            ? "#D32F2F"
            : "#F57C00"
          : node.structureLabel === "LL"
          ? "#2E7D32"
          : "#00897B";
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = "#FFFFFF";
        ctx.stroke();

        // 2D AABB + top-right HUD collision guard for HH / LH / LL / HL labels (P1-8)
        const lbl = node.structureLabel;
        const lblW = 18;
        const lblH = 11;
        const boxLeft = sx - lblW / 2;
        const boxTop = isPeak ? y - 3 - lblH : y + 3;
        const hitsCornerHud = boxLeft + lblW > cornerHudLeft && boxTop < cornerHudBottom;
        const collides =
          hitsCornerHud ||
          placedLabels.some(
            (r) =>
              boxLeft - 2 < r.x + r.w &&
              boxLeft + lblW + 2 > r.x &&
              boxTop - 1 < r.y + r.h &&
              boxTop + lblH + 1 > r.y
          );
        if (
          !collides &&
          boxLeft >= clipL + 2 &&
          boxLeft + lblW <= clipR - 2 &&
          boxTop >= clipT + 2 &&
          boxTop + lblH <= clipB - 2
        ) {
          ctx.fillStyle = isPeak
            ? node.structureLabel === "HH"
              ? "#B71C1C"
              : "#E65100"
            : node.structureLabel === "LL"
            ? "#1B5E20"
            : "#00695C";
          ctx.textBaseline = isPeak ? "bottom" : "top";
          ctx.fillText(lbl, sx, isPeak ? y - 3 : y + 3);
          placedLabels.push({ x: boxLeft, y: boxTop, w: lblW, h: lblH });
        }
      }
    }

    ctx.restore();
  });
}

export const SwingVisualizerModule: GannModule = {
  id: "autoscale-v2-swing-visualizer",
  name: "Gann 3-Day Swing Visualizer (Auto-Scale V2)",
  version: "1.1.0",
  description: "Renders structural swing markers (HH / LH / LL / HL) for 3-day mechanical Gann swings.",
  category: "analysis",
  tools: [
    {
      id: "toggle-gann-swings-v2",
      icon: "📈",
      label: "3-Day Swings",
      title: "Toggle Gann 3-Day Mechanical Swing Visualizer (HH / LH / LL / HL)",
      variant: "toggle",
      isActive: (bridge: IGridBridge) => bridge.getState().showSwingVisualizer,
      onClick: (bridge: IGridBridge) => {
        const st = bridge.getState();
        st.setShowSwingVisualizer(!st.showSwingVisualizer);
      },
    },
  ],
  initialize: (bridge: IGridBridge) => {
    if (unregisterOverlayFn) {
      unregisterOverlayFn();
      unregisterOverlayFn = null;
    }
    unregisterOverlayFn = registerSwingOverlay(bridge);
  },
  destroy: () => {
    if (unregisterOverlayFn) {
      unregisterOverlayFn();
      unregisterOverlayFn = null;
    }
    cachedSwingCandlesRef = null;
    cachedSwings = [];
  },
};
