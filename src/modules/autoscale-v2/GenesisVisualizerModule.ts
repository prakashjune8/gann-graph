/**
 * W.D. Gann Genesis Engine & Rule of 8 Visualizer
 * Auto-Scale V2 — Phase 1b
 *
 * Implements a canvas overlay module that physically renders:
 * 1. Bull Genesis Nodes: Gold (#FFD700, radius 8px) circles for ATL, L1, L2, L3 with faint horizontal price projections.
 * 2. Bear Genesis Nodes: Cyan (#00E5FF, radius 8px) circles for ATH, H1, H2, H3 with faint horizontal price projections.
 * 3. Rule of 8 Grid: Dashed horizontal lines for 1/8th, 1/4, and 3/8 price levels of the ATL to reveal geometric convergence.
 * 4. Proof of the Seed HUD: Visual confirmation badge displaying mathematical octave validation.
 */

import { GannModule } from "../../ModuleRegistry";
import { IGridBridge } from "../../core-bridge/GridBridge";
import { extractGenesisNodes, GenesisExtractionResult } from "./HistoricSeedEngine";

let isGenesisActive = true;
let unregisterOverlayFn: (() => void) | null = null;

// Memoized Genesis extraction cache so 60Hz pan/zoom never re-scans the full candle array
let cachedCandlesRef: unknown = null;
let cachedTf = "";
let cachedLowRef: unknown = null;
let cachedHighRef: unknown = null;
let cachedGenesis: GenesisExtractionResult | null = null;

function registerGenesisOverlay(bridge: IGridBridge): () => void {
  return bridge.registerOverlay("autoscale-v2-genesis", (ctx, b, dims) => {
    if (!isGenesisActive) return;

    const candles = b.getCandles();
    if (!candles || candles.length === 0) return;

    const tf = b.getTimePerUnit();
    const lowestSeed = b.getLowestSeed();
    const highestSeed = b.getHighestSeed();
    if (
      candles !== cachedCandlesRef ||
      tf !== cachedTf ||
      lowestSeed !== cachedLowRef ||
      highestSeed !== cachedHighRef ||
      !cachedGenesis
    ) {
      cachedCandlesRef = candles;
      cachedTf = tf;
      cachedLowRef = lowestSeed;
      cachedHighRef = highestSeed;
      cachedGenesis = extractGenesisNodes(candles as any, tf, lowestSeed, highestSeed);
    }
    const genesis = cachedGenesis;
    if (!genesis.atlNode && !genesis.athNode) return;

    const st = b.getState();
    const leftRulerW = st.showLeftAxis ? 84 : 0;
    const rightRulerW = st.showRightAxis ? 88 : 0;
    const topRulerH = st.showTopAxis ? 30 : 0;
    const bottomRulerH = st.showBottomAxis ? 32 : 0;
    const clipL = Math.max(leftRulerW, Math.round(st.pan.x));
    const clipR = Math.max(clipL, dims.width - rightRulerW);
    const clipT = topRulerH;
    const clipB = Math.min(dims.height - bottomRulerH, Math.round(st.pan.y));
    const clipW = Math.max(0, clipR - clipL);
    const clipH = Math.max(0, clipB - clipT);

    ctx.save();

    // Chart-space layers clipped strictly to Quadrant I (+x >= 0, +y >= 0) and between rulers
    if (clipW > 0 && clipH > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(clipL, clipT, clipW, clipH);
      ctx.clip();

      const screenLeft = clipL;
      const screenRight = clipR;

      // 1. RULE OF 8 GRID (ATL + 1/8th, 1/4, 3/8 Price Projections)
      ctx.save();
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 4]);
      ctx.font = "bold 9px 'Courier New', Courier, monospace";
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";

      for (const gridLine of genesis.ruleOf8BullGrid) {
        const worldY = b.priceToWorldY(gridLine.price);
        const screenY = b.worldToScreen(0, worldY).y;
        if (screenY < clipT - 16 || screenY > clipB + 16) continue;

        ctx.strokeStyle = "rgba(218, 165, 32, 0.70)";
        ctx.beginPath();
        ctx.moveTo(screenLeft, screenY);
        ctx.lineTo(screenRight, screenY);
        ctx.stroke();

        ctx.fillStyle = "rgba(180, 130, 20, 0.90)";
        ctx.fillText(
          `${gridLine.fraction} (₹${gridLine.price.toLocaleString("en-IN")})`,
          screenRight - 10,
          screenY - 2
        );
      }
      ctx.restore();

      // 2. BULL GENESIS NODES (Gold #FFD700: ATL, L1, L2, L3)
      ctx.save();
      for (const node of genesis.allBullNodes) {
        const worldX = node.col * b.getBaseUnit();
        const worldY = b.priceToWorldY(node.price);
        const pos = b.worldToScreen(worldX, worldY);

        if (pos.y >= clipT - 20 && pos.y <= clipB + 20) {
          ctx.strokeStyle = "rgba(255, 215, 0, 0.45)";
          ctx.lineWidth = 1.0;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(screenLeft, pos.y);
          ctx.lineTo(screenRight, pos.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        if (pos.x < clipL - 24 || pos.x > clipR + 24 || pos.y < clipT - 24 || pos.y > clipB + 24) {
          continue;
        }

        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 8, 0, Math.PI * 2);
        ctx.fillStyle = "#FFD700";
        ctx.fill();
        ctx.lineWidth = 2.0;
        ctx.strokeStyle = "#000000";
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = "#8D6E63";
        ctx.fill();

        ctx.font = "bold 10px 'Courier New', Courier, monospace";
        ctx.fillStyle = "#B78103";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        const displayLabel = node.label === "ATL" ? "★ ATL (Bull Seed)" : node.label;
        ctx.fillText(displayLabel, pos.x, pos.y + 11);

        ctx.font = "9px 'Courier New', Courier, monospace";
        ctx.fillStyle = "#5D4037";
        ctx.fillText(`₹${node.price.toLocaleString("en-IN")}`, pos.x, pos.y + 23);
      }
      ctx.restore();

      // 3. BEAR GENESIS NODES (Cyan #00E5FF: ATH, H1, H2, H3)
      ctx.save();
      for (const node of genesis.allBearNodes) {
        const worldX = node.col * b.getBaseUnit();
        const worldY = b.priceToWorldY(node.price);
        const pos = b.worldToScreen(worldX, worldY);

        if (pos.y >= clipT - 20 && pos.y <= clipB + 20) {
          ctx.strokeStyle = "rgba(0, 229, 255, 0.45)";
          ctx.lineWidth = 1.0;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(screenLeft, pos.y);
          ctx.lineTo(screenRight, pos.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        if (pos.x < clipL - 24 || pos.x > clipR + 24 || pos.y < clipT - 24 || pos.y > clipB + 24) {
          continue;
        }

        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 8, 0, Math.PI * 2);
        ctx.fillStyle = "#00E5FF";
        ctx.fill();
        ctx.lineWidth = 2.0;
        ctx.strokeStyle = "#000000";
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = "#006064";
        ctx.fill();

        ctx.font = "bold 10px 'Courier New', Courier, monospace";
        ctx.fillStyle = "#00838F";
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        const displayLabel = node.label === "ATH" ? "★ ATH (Bear Seed)" : node.label;
        ctx.fillText(displayLabel, pos.x, pos.y - 11);

        ctx.font = "9px 'Courier New', Courier, monospace";
        ctx.fillStyle = "#004D40";
        ctx.fillText(`₹${node.price.toLocaleString("en-IN")}`, pos.x, pos.y - 23);
      }
      ctx.restore();

      ctx.restore();
    }

    // 4. PROOF OF THE SEED HUD BADGE (Logical HiDPI coords, cleanly below BaseUnitCornerReadout & left of right ruler)
    ctx.save();
    const hudW = 228;
    const hudH = 50;
    const hudX = Math.max(leftRulerW + 8, dims.width - rightRulerW - hudW - 12);
    const hudY = (st.showTopAxis ? 34 : 8) + (st.transparentOverlay?.enabled ? 86 : 44);

    ctx.fillStyle = "rgba(247, 246, 240, 0.94)";
    ctx.strokeStyle = "rgba(74, 120, 102, 0.60)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(hudX, hudY, hudW, hudH, 4);
    else ctx.rect(hudX, hudY, hudW, hudH);
    ctx.fill();
    ctx.stroke();

    ctx.font = "bold 9px 'Courier New', Courier, monospace";
    ctx.fillStyle = "#2E7D32";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("GENESIS ENGINE: PROOF OF SEED", hudX + 8, hudY + 6);

    ctx.font = "9px 'Courier New', Courier, monospace";
    ctx.fillStyle = "#37474F";
    const bullStatus = genesis.bullProof
      ? genesis.bullProof.isValid
        ? "✓ PASS (1% 8th)"
        : "△ FRACT"
      : "Not Set";
    const bearStatus = genesis.bearProof
      ? genesis.bearProof.isValid
        ? "✓ PASS (1% 8th)"
        : "△ FRACT"
      : "Not Set";
    const bullText = genesis.atlNode
      ? `Bull Seed (₹${genesis.atlNode.price.toLocaleString("en-IN")}): ${bullStatus} [T${genesis.bullTier}]`
      : "Bull Seed: Not Set (Manual)";
    const bearText = genesis.athNode
      ? `Bear Seed (₹${genesis.athNode.price.toLocaleString("en-IN")}): ${bearStatus} [T${genesis.bearTier}]`
      : "Bear Seed: Not Set (Manual)";
    ctx.fillText(bullText, hudX + 8, hudY + 20);
    ctx.fillText(bearText, hudX + 8, hudY + 34);

    ctx.restore();
    ctx.restore();
  });
}

export const GenesisVisualizerModule: GannModule = {
  id: "autoscale-v2-genesis-visualizer",
  name: "Gann Genesis Nodes Visualizer (Auto-Scale V2)",
  version: "1.0.0",
  description: "Renders global Genesis extreme nodes (Gold ATL & Cyan ATH), Higher Lows (L1-L3), Lower Highs (H1-H3), and the Rule of 8 Grid overlay.",
  category: "analysis",
  tools: [
    {
      id: "toggle-genesis-nodes",
      label: "👁️ View Genesis Nodes",
      title: "Toggle Historic Genesis Nodes & Rule of 8 Grid Overlay",
      variant: "toggle",
      isActive: () => isGenesisActive,
      onClick: (bridge: IGridBridge) => {
        isGenesisActive = !isGenesisActive;
        if (unregisterOverlayFn) {
          unregisterOverlayFn();
          unregisterOverlayFn = null;
        }
        if (isGenesisActive) {
          unregisterOverlayFn = registerGenesisOverlay(bridge);
        }
      },
    },
  ],
  initialize: () => {
    isGenesisActive = false;
    if (unregisterOverlayFn) {
      unregisterOverlayFn();
      unregisterOverlayFn = null;
    }
  },
  destroy: () => {
    isGenesisActive = false;
    if (unregisterOverlayFn) {
      unregisterOverlayFn();
      unregisterOverlayFn = null;
    }
  },
};
