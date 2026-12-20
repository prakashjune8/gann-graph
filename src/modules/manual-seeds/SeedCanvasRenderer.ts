import { CandleData } from "../../types/gann";
import { TieredSeed } from "./SeedTypes";
import {
  formatSeedDateLabel,
  isSeedVisibleOnTimeframe,
  resolveSeedDisplayColInRange,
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

const PILL_FONT = "bold 9px 'Courier New', Courier, monospace";
const PILL_HEIGHT = 15;
const PILL_STACK_STEP_PX = 17;
const LOD_HIDE_PILLS_THRESHOLD_PX = 2.5;
const MAX_COLLISION_STEPS = 12;

/**
 * Per-candles-array cache for resolved display columns.
 * Automatically garbage-collected whenever the candle array reference changes.
 */
const displayColCache = new WeakMap<readonly CandleData[], Map<string, number | null>>();

/**
 * Bounded cache for measured pill text widths (font is constant PILL_FONT).
 */
const pillWidthCache = new Map<string, number>();

function getCachedDisplayCol(
  seed: TieredSeed,
  candles: readonly CandleData[],
  currentTimeframe: string
): number | null {
  let inner = displayColCache.get(candles);
  if (!inner) {
    inner = new Map<string, number | null>();
    displayColCache.set(candles, inner);
  }
  const key = `${seed.id}|${seed.date}|${seed.gridCol}|${currentTimeframe}`;
  if (inner.has(key)) return inner.get(key) ?? null;

  const col = resolveSeedDisplayColInRange(seed, candles, currentTimeframe);
  inner.set(key, col);
  return col;
}

function getCachedPillWidth(ctx: CanvasRenderingContext2D, text: string): number {
  const cached = pillWidthCache.get(text);
  if (cached !== undefined) return cached;
  const width = Math.ceil(ctx.measureText(text).width) + 10;
  if (pillWidthCache.size > 512) {
    pillWidthCache.clear();
  }
  pillWidthCache.set(text, width);
  return width;
}

interface PillRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function rectsOverlap(a: PillRect, b: PillRect): boolean {
  return a.x1 < b.x2 + 2 && a.x2 + 2 > b.x1 && a.y1 < b.y2 + 1 && a.y2 + 1 > b.y1;
}

/**
 * Renders all visible 3-Tier Manual Seeds clipped cleanly inside Quadrant I (+x >= 0, +y >= 0).
 * - Fixed Bullish Green (#16A34A) for HIGH, Fixed Bearish Red (#DC2626) for LOW
 * - Respects dynamic per-seed timeframe visibility (`visibilityByTimeframe` / `showOnAllTimeframes`)
 * - Active seeds render crisp solid; Inactive seeds render muted dashed so user authority is visually clear
 * - Uses WeakMap display-column caching, frustum culling, extreme zoom-out LOD, sub-pixel snapping,
 *   and 2D AABB collision avoidance so overlapping or adjacent seed pills stay legible at 60 FPS.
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

  const renderPills = scaledBase >= LOD_HIDE_PILLS_THRESHOLD_PX;
  // Pre-seed AABB exclusion zones for top-right BaseUnitCornerReadout HUD & top toolbar band (P1-1)
  const placedPills: PillRect[] = [
    { x1: mainRight - 332, y1: topRulerClip, x2: mainRight, y2: topRulerClip + 136 },
    { x1: q1ClipLeft, y1: topRulerClip, x2: mainRight, y2: topRulerClip + 42 },
  ];

  ctx.save();
  ctx.beginPath();
  ctx.rect(q1ClipLeft, topRulerClip, q1ClipW, q1ClipH);
  ctx.clip();

  // Hoist constant text rendering state outside the per-seed loop
  if (renderPills) {
    ctx.font = PILL_FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
  }

  for (let i = 0; i < seeds.length; i++) {
    const seed = seeds[i];
    if (!isSeedVisibleOnTimeframe(seed, currentTimeframe)) continue;

    const displayCol = getCachedDisplayCol(seed, candles, currentTimeframe);
    if (displayCol === null) continue;
    const sx = Math.round(panX + displayCol * scaledBase) + 0.5;
    const rawSy = worldToScreen(displayCol * baseUnit, priceToWorldY(Math.max(0, seed.price))).y;
    if (!Number.isFinite(sx) || !Number.isFinite(rawSy)) continue;
    const sy = Math.round(rawSy) + 0.5;

    // Frustum culling with 12px horizontal / 32px vertical margin for halo + pills
    if (
      sx < q1ClipLeft - 12 ||
      sx > mainRight + 12 ||
      sy < topRulerClip - 32 ||
      sy > q1ClipBottom + 32
    ) {
      continue;
    }

    const color = seed.color;
    const isHigh = seed.polarity === "HIGH";
    const isHistoric = seed.tier === "HISTORIC";

    ctx.globalAlpha = seed.active ? 1.0 : 0.48;

    // Exact wick-tip pinpoint anchor (2.2px) — never covers or occludes the black candle wick or angle origin
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(sx, sy, isHistoric ? 2.4 : 2.1, 0, Math.PI * 2);
    if (seed.active) {
      ctx.fillStyle = color;
      ctx.fill();
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    // Extreme zoom-out LOD: render pinpoint only when bars are narrower than 2.5px
    if (!renderPills) continue;

    const shortDt = seed.date ? formatSeedDateLabel(seed.date) : `T+${displayCol}`;
    const namePart = seed.name ? ` ${seed.name} ·` : "";
    const inactiveTag = seed.active ? "" : " [OFF]";
    const priceStr = seed.price.toLocaleString("en-IN", { maximumFractionDigits: 2 });
    const pillText = `${seed.symbol}${namePart} ${shortDt} · ₹${priceStr}${inactiveTag}`;

    const tw = getCachedPillWidth(ctx, pillText);
    const th = PILL_HEIGHT;

    let bx = Math.round(sx - tw / 2) + 0.5;
    if (bx < q1ClipLeft + 4) bx = Math.round(q1ClipLeft + 4) + 0.5;
    if (bx + tw > mainRight - 4) {
      bx = Math.round(Math.max(q1ClipLeft + 4, mainRight - tw - 4)) + 0.5;
    }

    // 2D AABB collision avoidance: offset pill cleanly outside the wick tip and stack vertically in 17px steps
    const dir = isHigh ? -1 : 1;
    let baseBy = isHigh ? sy - 24 : sy + 9;
    if (baseBy < topRulerClip + 4) {
      baseBy = Math.min(q1ClipBottom - th - 6, sy + 9);
    } else if (baseBy + th > q1ClipBottom - 6) {
      baseBy = Math.max(topRulerClip + 4, sy - 24);
    }

    let by = Math.round(baseBy) + 0.5;
    for (let step = 0; step < MAX_COLLISION_STEPS; step++) {
      const candidate: PillRect = { x1: bx, y1: by, x2: bx + tw, y2: by + th };
      let collides = false;
      for (let j = 0; j < placedPills.length; j++) {
        if (rectsOverlap(candidate, placedPills[j])) {
          collides = true;
          break;
        }
      }
      if (!collides) break;

      const nextBy = by + dir * PILL_STACK_STEP_PX;
      if (nextBy >= topRulerClip + 4 && nextBy + th <= q1ClipBottom - 6) {
        by = Math.round(nextBy) + 0.5;
      } else {
        // Flip stacking direction if hitting top or bottom edge
        const flippedBy = baseBy - dir * (step + 1) * PILL_STACK_STEP_PX;
        if (flippedBy >= topRulerClip + 4 && flippedBy + th <= q1ClipBottom - 6) {
          by = Math.round(flippedBy) + 0.5;
        } else {
          break;
        }
      }
    }

    placedPills.push({ x1: bx, y1: by, x2: bx + tw, y2: by + th });

    // Delicate 1px hairline leader from exact wick-tip pinpoint to the offset seed pill
    const pillEdgeY = by + th < sy ? by + th : by > sy ? by : sy;
    if (Math.abs(pillEdgeY - sy) >= 4) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(sx, sy + (pillEdgeY < sy ? -3 : 3));
      ctx.lineTo(sx, pillEdgeY);
      ctx.stroke();
    }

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
    ctx.fillText(pillText, bx + tw / 2, by + th / 2 + 0.5);
  }

  ctx.restore();
}
