import { CandleData } from "../../types/gann";
import { TieredSeed } from "./SeedTypes";
import {
  formatSeedDateLabel,
  isSeedVisibleOnTimeframe,
  resolveSeedDisplayCol,
} from "./SeedEngine";

export interface RenderTieredSeedsParams {
  ctx: CanvasRenderingContext2D;
  seeds: readonly TieredSeed[];
  candles: readonly CandleData[];
  currentTimeframe: string;
  panX: number;
  panY: number;
  baseUnit: number;
  scaledBase: number;
  mainLeft: number;
  mainRight: number;
  mainBottom: number;
  showTopAxis: boolean;
  worldToScreen: (worldX: number, worldY: number) => { x: number; y: number };
  priceToWorldY: (price: number) => number;
}

/**
 * Renders all visible 3-Tier Manual Seeds clipped cleanly inside Quadrant I (+x >= 0, +y >= 0).
 * - Fixed Bullish Green (#16A34A) for HIGH, Fixed Bearish Red (#DC2626) for LOW
 * - Respects dynamic per-seed timeframe visibility (`visibilityByTimeframe` / `showOnAllTimeframes`)
 * - Active seeds render crisp solid; Inactive seeds render muted dashed so user authority is visually clear
 * - Displays chosen symbol (▲, ▼, ◆, ●, ★, ⬡, ⚑), optional name, and mandatory Date/Time + Price
 */
export function renderTieredSeedsOnCanvas(params: RenderTieredSeedsParams): void {
  const {
    ctx,
    seeds,
    candles,
    currentTimeframe,
    panX,
    panY,
    baseUnit,
    scaledBase,
    mainLeft,
    mainRight,
    mainBottom,
    showTopAxis,
    worldToScreen,
    priceToWorldY,
  } = params;

  if (seeds.length === 0) return;

  const topRulerClip = showTopAxis ? 30 : 0;
  const q1ClipLeft = Math.max(mainLeft, Math.round(panX));
  const q1ClipBottom = Math.min(mainBottom, Math.round(panY));
  const q1ClipW = Math.max(0, mainRight - q1ClipLeft);
  const q1ClipH = Math.max(0, q1ClipBottom - topRulerClip);

  if (q1ClipW <= 0 || q1ClipH <= 0) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(q1ClipLeft, topRulerClip, q1ClipW, q1ClipH);
  ctx.clip();

  // Track vertical stacking slots per (displayCol, polarity) so same-bar seeds never overlap
  const pillSlotCount = new Map<string, number>();

  for (const seed of seeds) {
    if (!isSeedVisibleOnTimeframe(seed, currentTimeframe)) continue;

    const displayCol = resolveSeedDisplayCol(seed, candles, currentTimeframe);
    const sx = Math.round(panX + displayCol * scaledBase) + 0.5;
    const sy = worldToScreen(displayCol * baseUnit, priceToWorldY(seed.price)).y;

    if (sx < q1ClipLeft - 8 || sx > mainRight + 8 || sy < topRulerClip - 8 || sy > q1ClipBottom + 8) {
      continue;
    }

    const slotKey = `${displayCol}:${seed.polarity}`;
    const slotIndex = pillSlotCount.get(slotKey) ?? 0;
    pillSlotCount.set(slotKey, slotIndex + 1);
    const stackOffsetPx = slotIndex * 17;

    const color = seed.color;
    const isHigh = seed.polarity === "HIGH";
    const isHistoric = seed.tier === "HISTORIC";

    ctx.save();
    ctx.globalAlpha = seed.active ? 1.0 : 0.48;

    // Outer halo ring (solid when Active, dashed when Inactive)
    ctx.strokeStyle = color;
    ctx.lineWidth = isHistoric ? 1.8 : 1.4;
    ctx.setLineDash(seed.active ? [] : [3, 2]);
    ctx.beginPath();
    ctx.arc(sx, sy, isHistoric ? 9.5 : 8, 0, Math.PI * 2);
    ctx.stroke();

    // Inner filled anchor dot
    ctx.setLineDash([]);
    ctx.fillStyle = seed.active ? color : "#FFFFFF";
    ctx.strokeStyle = seed.active ? "#FFFFFF" : color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(sx, sy, isHistoric ? 4.5 : 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Mandatory Date/Time + Price pill + Symbol + optional Event/Location name
    const shortDt = seed.date ? formatSeedDateLabel(seed.date) : `T+${displayCol}`;
    const namePart = seed.name ? ` ${seed.name} ·` : "";
    const inactiveTag = seed.active ? "" : " [OFF]";
    const priceStr = seed.price.toLocaleString("en-IN", { maximumFractionDigits: 2 });
    const pillText = `${seed.symbol}${namePart} ${shortDt} · ₹${priceStr}${inactiveTag}`;

    ctx.font = "bold 8.5px 'Courier New', Courier, monospace";
    const tw = ctx.measureText(pillText).width + 10;
    const th = 15;
    let bx = sx - tw / 2;
    if (bx < q1ClipLeft + 4) bx = q1ClipLeft + 4;
    if (bx + tw > mainRight - 4) bx = Math.max(q1ClipLeft + 4, mainRight - tw - 4);

    let by = isHigh ? sy - 27 - stackOffsetPx : sy + 12 + stackOffsetPx;
    if (by < topRulerClip + 4) by = Math.min(q1ClipBottom - th - 6, sy + 12 + stackOffsetPx);
    if (by + th > q1ClipBottom - 6) by = Math.max(topRulerClip + 4, sy - 27 - stackOffsetPx);

    ctx.fillStyle = "rgba(250, 249, 245, 0.95)";
    ctx.strokeStyle = color;
    ctx.lineWidth = isHistoric ? 1.4 : 1.15;
    ctx.setLineDash(seed.active ? [] : [3, 2]);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, tw, th, 4);
    else ctx.rect(bx, by, tw, th);
    ctx.fill();
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(pillText, bx + tw / 2, by + th / 2 + 0.5);
    ctx.restore();
  }

  ctx.restore();
}
