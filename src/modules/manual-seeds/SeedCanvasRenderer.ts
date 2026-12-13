import { CustomSeedPoint, ManualSeedPoint } from "../../types/gann";
import { formatSeedShortDate, getSeedTypeColor } from "./SeedEngine";

export interface RenderManualSeedsParams {
  ctx: CanvasRenderingContext2D;
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  customSeeds: readonly CustomSeedPoint[];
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
 * Renders all manual seeds (Primary LL/HH + Secondary Custom Seeds) clipped cleanly
 * inside Quadrant I (+x >= 0, +y >= 0).
 */
export function renderManualSeedMarkers(params: RenderManualSeedsParams): void {
  const {
    ctx,
    lowestSeed,
    highestSeed,
    customSeeds,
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

  if (!lowestSeed && !highestSeed && customSeeds.length === 0) return;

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

  const drawSeedBadge = (
    sx: number,
    sy: number,
    color: string,
    text: string,
    preferAbove: boolean,
    locked: boolean,
    isPrimary: boolean
  ) => {
    if (sx < q1ClipLeft - 6 || sx > mainRight + 6 || sy < topRulerClip - 6 || sy > q1ClipBottom + 6) {
      return;
    }

    ctx.save();
    // Outer halo ring (solid when locked, dashed when unlocked for re-pick)
    ctx.strokeStyle = color;
    ctx.lineWidth = isPrimary ? 1.8 : 1.4;
    ctx.setLineDash(locked ? [] : [3, 2]);
    ctx.beginPath();
    ctx.arc(sx, sy, isPrimary ? 9.5 : 8, 0, Math.PI * 2);
    ctx.stroke();

    // Inner crisp diamond marker
    ctx.setLineDash([]);
    ctx.fillStyle = isPrimary ? color : "#FFFFFF";
    ctx.strokeStyle = isPrimary ? "#FFFFFF" : color;
    ctx.lineWidth = 1.8;
    const r = isPrimary ? 5.2 : 4.6;
    ctx.beginPath();
    ctx.moveTo(sx, sy - r);
    ctx.lineTo(sx + r, sy);
    ctx.lineTo(sx, sy + r);
    ctx.lineTo(sx - r, sy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Compact collision-clamped pill
    ctx.font = "bold 8.5px 'Courier New', Courier, monospace";
    const tw = ctx.measureText(text).width + 10;
    const th = 14;
    let bx = sx - tw / 2;
    if (bx < q1ClipLeft + 4) bx = q1ClipLeft + 4;
    if (bx + tw > mainRight - 4) bx = Math.max(q1ClipLeft + 4, mainRight - tw - 4);

    let by = preferAbove ? sy - 25 : sy + 12;
    if (by < topRulerClip + 4) by = sy + 12;
    if (by + th > q1ClipBottom - 6) by = Math.max(topRulerClip + 4, sy - 25);

    ctx.fillStyle = "rgba(250, 249, 245, 0.95)";
    ctx.strokeStyle = color;
    ctx.lineWidth = isPrimary ? 1.35 : 1.15;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, tw, th, 4);
    else ctx.rect(bx, by, tw, th);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, bx + tw / 2, by + th / 2 + 0.5);
    ctx.restore();
  };

  // 1. Primary Lowest Seed (Bull Anchor — Deep Amber)
  if (lowestSeed) {
    const sx = Math.round(panX + lowestSeed.gridCol * scaledBase) + 0.5;
    const sy = worldToScreen(lowestSeed.gridCol * baseUnit, priceToWorldY(lowestSeed.price)).y;
    const shortDt = lowestSeed.date ? formatSeedShortDate(lowestSeed.date) : `T+${lowestSeed.gridCol}`;
    const label = `★ LL · ${shortDt} · ₹${lowestSeed.price.toLocaleString("en-IN", { maximumFractionDigits: 1 })}`;
    drawSeedBadge(sx, sy, "#B45309", label, false, true, true);
  }

  // 2. Primary Highest Seed (Bear Anchor — Deep Teal)
  if (highestSeed) {
    const sx = Math.round(panX + highestSeed.gridCol * scaledBase) + 0.5;
    const sy = worldToScreen(highestSeed.gridCol * baseUnit, priceToWorldY(highestSeed.price)).y;
    const shortDt = highestSeed.date ? formatSeedShortDate(highestSeed.date) : `T+${highestSeed.gridCol}`;
    const label = `★ HH · ${shortDt} · ₹${highestSeed.price.toLocaleString("en-IN", { maximumFractionDigits: 1 })}`;
    drawSeedBadge(sx, sy, "#0E7490", label, true, true, true);
  }

  // 3. Secondary / Custom Seeds
  for (const cs of customSeeds) {
    const sx = Math.round(panX + cs.gridCol * scaledBase) + 0.5;
    const sy = worldToScreen(cs.gridCol * baseUnit, priceToWorldY(cs.price)).y;
    const color = getSeedTypeColor(cs.type);
    const shortDt = cs.date ? formatSeedShortDate(cs.date) : `T+${cs.gridCol}`;
    const lockIcon = cs.locked ? "🔒" : "🔓";
    const label = `${lockIcon}${cs.label} · ${shortDt} · ₹${cs.price.toLocaleString("en-IN", { maximumFractionDigits: 1 })}`;
    drawSeedBadge(sx, sy, color, label, cs.type === "HIGHER_HIGH", cs.locked, false);
  }

  ctx.restore();
}
