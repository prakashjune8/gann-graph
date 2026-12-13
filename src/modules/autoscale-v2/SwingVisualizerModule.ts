/**
 * W.D. Gann 3-Day Swing Visualizer Module
 * Auto-Scale V2 — Visual Overlay
 *
 * Implements a canvas overlay module that invokes detectGannSwings
 * and physically renders visual markers for Higher Highs (Red HH) and Lower Lows (Green LL).
 */

import { GannModule } from "../../ModuleRegistry";
import { IGridBridge } from "../../core-bridge/GridBridge";
import { detectGannSwings, SwingNode } from "./SwingDetector";

let isVisualizerActive = true;
let unregisterOverlayFn: (() => void) | null = null;

// Memoized swing cache so 60Hz pan/zoom never re-scans the entire candle array
let cachedSwingCandlesRef: unknown = null;
let cachedSwingTf = "";
let cachedSwings: SwingNode[] = [];

function registerSwingOverlay(bridge: IGridBridge): () => void {
  return bridge.registerOverlay("autoscale-v2-swings", (ctx, b, dims) => {
    if (!isVisualizerActive) return;

    const candles = b.getCandles();
    if (!candles || candles.length < 7) return;

    const tf = b.getTimePerUnit();
    if (candles !== cachedSwingCandlesRef || tf !== cachedSwingTf) {
      cachedSwingCandlesRef = candles;
      cachedSwingTf = tf;
      cachedSwings = detectGannSwings(candles as any, tf);
    }
    const swings = cachedSwings;
    if (swings.length === 0) return;

    const st = b.getState();
    const clipL = Math.max(st.showLeftAxis ? 84 : 0, Math.round(st.pan.x));
    const clipT = st.showTopAxis ? 30 : 0;
    const clipR = Math.max(clipL, dims.width - (st.showRightAxis ? 88 : 0));
    const clipB = Math.min(dims.height - (st.showBottomAxis ? 32 : 0), Math.round(st.pan.y));
    const clipW = Math.max(0, clipR - clipL);
    const clipH = Math.max(0, clipB - clipT);
    if (clipW <= 0 || clipH <= 0) return;

    const scaledBase = b.getBaseUnit() * b.getZoom();
    const showLabels = scaledBase >= 3.0;

    ctx.save();
    ctx.beginPath();
    ctx.rect(clipL, clipT, clipW, clipH);
    ctx.clip();

    // 1. Draw connecting dashed swing zigzag line
    if (swings.length > 1) {
      ctx.beginPath();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = "rgba(180, 80, 60, 0.55)";
      ctx.setLineDash([4, 3]);

      const first = swings[0];
      const firstPos = b.worldToScreen(first.col * b.getBaseUnit(), b.priceToWorldY(first.price));
      ctx.moveTo(firstPos.x, firstPos.y);

      for (let i = 1; i < swings.length; i++) {
        const pt = swings[i];
        const pos = b.worldToScreen(pt.col * b.getBaseUnit(), b.priceToWorldY(pt.price));
        ctx.lineTo(pos.x, pos.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 2. Render Swing Nodes (frustum-culled + zoom-out LOD)
    if (showLabels) {
      ctx.font = "bold 9px 'Courier New', Courier, monospace";
      ctx.textAlign = "center";
    }
    for (let i = 0; i < swings.length; i++) {
      const node = swings[i];
      const screenPos = b.worldToScreen(node.col * b.getBaseUnit(), b.priceToWorldY(node.price));
      if (screenPos.x < clipL - 20 || screenPos.x > clipR + 20) continue;
      if (screenPos.y < clipT - 20 || screenPos.y > clipB + 20) continue;

      const x = Math.round(screenPos.x);
      const y = node.type === "HH" ? Math.round(screenPos.y) - 8 : Math.round(screenPos.y) + 8;

      ctx.beginPath();
      ctx.arc(x, y, showLabels ? 4 : 2.2, 0, Math.PI * 2);
      ctx.fillStyle = node.type === "HH" ? "#E53935" : "#43A047";
      ctx.fill();

      if (showLabels) {
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = "#FFFFFF";
        ctx.stroke();

        ctx.fillStyle = node.type === "HH" ? "#B71C1C" : "#1B5E20";
        ctx.textBaseline = node.type === "HH" ? "bottom" : "top";
        const labelY = node.type === "HH" ? y - 3 : y + 3;
        ctx.fillText(node.type, x, labelY);
      }
    }

    ctx.restore();
  });
}

export const SwingVisualizerModule: GannModule = {
  id: "autoscale-v2-swing-visualizer",
  name: "Gann 3-Day Swing Visualizer (Auto-Scale V2)",
  version: "1.0.0",
  description: "Renders visual markers (Red HH / Green LL) for detected 3-day mechanical Gann swings.",
  category: "analysis",
  tools: [
    {
      id: "toggle-gann-swings-v2",
      label: "📈 3-Day Swings",
      title: "Toggle Gann 3-Day Mechanical Swing Visualizer (Red HH / Green LL)",
      variant: "toggle",
      isActive: () => isVisualizerActive,
      onClick: (bridge: IGridBridge) => {
        isVisualizerActive = !isVisualizerActive;
        if (unregisterOverlayFn) {
          unregisterOverlayFn();
          unregisterOverlayFn = null;
        }
        if (isVisualizerActive) {
          unregisterOverlayFn = registerSwingOverlay(bridge);
        }
      },
    },
  ],
  initialize: () => {
    isVisualizerActive = false;
    if (unregisterOverlayFn) {
      unregisterOverlayFn();
      unregisterOverlayFn = null;
    }
  },
  destroy: () => {
    isVisualizerActive = false;
    if (unregisterOverlayFn) {
      unregisterOverlayFn();
      unregisterOverlayFn = null;
    }
  },
};
