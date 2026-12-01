import { CandleData } from "../../types/gann";

export type SteepAngleKey = "8*1" | "7*1" | "6*1" | "5*1" | "4*1" | "3*1" | "2*1";
export type BalanceAngleKey = "1*1";
export type SlowAngleKey = "1*2" | "1*3" | "1*4" | "1*5" | "1*6" | "1*7" | "1*8";
export type PresetAngleKey = SteepAngleKey | BalanceAngleKey | SlowAngleKey;

export type CustomAngleTrend = "BUY" | "SELL";
export type AngleSnapMode = "CANDLE_MAGNET" | "GRID_1_8" | "FREE";
export type AngleLatchType = "HIGH" | "LOW" | "FREE" | "GRID" | "SEED_LOW" | "SEED_HIGH";

export interface AngleRatioSpec {
  key: string;       // e.g. "2*1", "1*1", "1*4", or custom "3*2"
  priceMult: number; // P (> 0)
  timeMult: number;  // T (> 0)
}

export interface CustomGannAngle {
  id: string;
  ratioKey: string;       // e.g. "2*1", "1*1", "1*8", or custom "3*2"
  priceMult: number;      // P
  timeMult: number;       // T
  trend: CustomAngleTrend;
  color: string;
  label: string;          // e.g. "▲ 2*1", "▼ 4*1", "▲ 1*1"
  anchorCol: number;      // >= 0
  anchorPrice: number;    // >= 0
  anchorDate: string;     // Date string or column reference
  latchType: AngleLatchType;
  visible: boolean;
}

export interface AngleAnchorPreview {
  gridCol: number;
  price: number;
  dateLabel: string;
  latchType: AngleLatchType;
  screenX: number;
  screenY: number;
  candleId?: string;
}

/**
 * Permanent fixed 15-color palette across both Buy and Sell trends.
 */
export const GANN_ANGLE_COLOR_MAP: Record<PresetAngleKey, { color: string; name: string; priceMult: number; timeMult: number }> = {
  // Steep Angles (above 1*1)
  "8*1": { color: "#9F1239", name: "Deep Rose",      priceMult: 8, timeMult: 1 },
  "7*1": { color: "#A21CAF", name: "Fuchsia",        priceMult: 7, timeMult: 1 },
  "6*1": { color: "#4F46E5", name: "Indigo",         priceMult: 6, timeMult: 1 },
  "5*1": { color: "#0F766E", name: "Dark Teal",      priceMult: 5, timeMult: 1 },
  "4*1": { color: "#16A34A", name: "Vibrant Green",  priceMult: 4, timeMult: 1 },
  "3*1": { color: "#0284C7", name: "Sky Blue",       priceMult: 3, timeMult: 1 },
  "2*1": { color: "#EA580C", name: "Bright Orange",  priceMult: 2, timeMult: 1 },
  // Balance Angle
  "1*1": { color: "#DC2626", name: "Crimson Red",    priceMult: 1, timeMult: 1 },
  // Slow Angles (below 1*1)
  "1*2": { color: "#2563EB", name: "Royal Blue",     priceMult: 1, timeMult: 2 },
  "1*3": { color: "#059669", name: "Emerald Green",  priceMult: 1, timeMult: 3 },
  "1*4": { color: "#D97706", name: "Burnt Amber",    priceMult: 1, timeMult: 4 },
  "1*5": { color: "#7C3AED", name: "Royal Purple",   priceMult: 1, timeMult: 5 },
  "1*6": { color: "#0891B2", name: "Deep Teal",      priceMult: 1, timeMult: 6 },
  "1*7": { color: "#DB2777", name: "Magenta Rose",   priceMult: 1, timeMult: 7 },
  "1*8": { color: "#334155", name: "Dark Slate",     priceMult: 1, timeMult: 8 },
};

export const STEEP_ANGLE_KEYS: SteepAngleKey[] = ["8*1", "7*1", "6*1", "5*1", "4*1", "3*1", "2*1"];
export const BALANCE_ANGLE_KEYS: BalanceAngleKey[] = ["1*1"];
export const SLOW_ANGLE_KEYS: SlowAngleKey[] = ["1*2", "1*3", "1*4", "1*5", "1*6", "1*7", "1*8"];
export const ALL_PRESET_ANGLE_KEYS: PresetAngleKey[] = [
  ...STEEP_ANGLE_KEYS,
  ...BALANCE_ANGLE_KEYS,
  ...SLOW_ANGLE_KEYS,
];

export const CUSTOM_RATIO_FALLBACK_COLOR = "#6D28D9"; // Deep Violet for arbitrary custom P*T ratios
export const WEAK_MAGNET_RADIUS_PX = 20;
export const ANGLE_HIT_RADIUS_PX = 9;

export interface AngleHitResult {
  angle: CustomGannAngle;
  dist: number;
  projX: number;
  projY: number;
}

export function makeRatioKey(priceMult: number, timeMult: number): string {
  const p = Math.round(priceMult * 100) / 100;
  const t = Math.round(timeMult * 100) / 100;
  return `${p}*${t}`;
}

export function formatAngleLabel(trend: CustomAngleTrend, ratioKey: string): string {
  return `${trend === "BUY" ? "▲" : "▼"} ${ratioKey}`;
}

export function getAngleColor(ratioKey: string): string {
  if (ratioKey in GANN_ANGLE_COLOR_MAP) {
    return GANN_ANGLE_COLOR_MAP[ratioKey as PresetAngleKey].color;
  }
  return CUSTOM_RATIO_FALLBACK_COLOR;
}

export function parseRatioSpec(ratioKey: string): AngleRatioSpec {
  if (ratioKey in GANN_ANGLE_COLOR_MAP) {
    const preset = GANN_ANGLE_COLOR_MAP[ratioKey as PresetAngleKey];
    return { key: ratioKey, priceMult: preset.priceMult, timeMult: preset.timeMult };
  }
  const parts = ratioKey.split(/[x*:/]/i).map((s) => parseFloat(s.trim()));
  if (parts.length === 2 && Number.isFinite(parts[0]) && parts[0] > 0 && Number.isFinite(parts[1]) && parts[1] > 0) {
    return {
      key: makeRatioKey(parts[0], parts[1]),
      priceMult: parts[0],
      timeMult: parts[1],
    };
  }
  return { key: "1*1", priceMult: 1, timeMult: 1 };
}

/**
 * Unified slope formula for all 15 Gann angles (8*1..2*1, 1*1, 1*2..1*8) and custom P*T ratios:
 *  - Anchor (T0, P0) strictly in Quadrant I (anchorCol >= 0, anchorPrice >= 0)
 *  - Active scale S = pricePerUnit (₹/sq)
 *  - BUY Trend  (▲): P0 + ((P / T) * S) * k
 *  - SELL Trend (▼): P0 - ((P / T) * S) * k, clamped cleanly at ₹0 on the 0 baseline.
 */
export function computeCustomAngleEndpoint(
  anchorCol: number,
  anchorPrice: number,
  priceMult: number,
  timeMult: number,
  trend: CustomAngleTrend,
  pricePerUnit: number,
  maxForwardCols: number = 4000
): { endCol: number; endPrice: number; hitsZeroBaseline: boolean } {
  const safeAnchorCol = Math.max(0, anchorCol);
  const safeAnchorPrice = Math.max(0, anchorPrice);
  const safeScale = Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25.0;
  const safeP = Number.isFinite(priceMult) && priceMult > 0 ? priceMult : 1;
  const safeT = Number.isFinite(timeMult) && timeMult > 0 ? timeMult : 1;
  const slopePerCol = (safeP / safeT) * safeScale;

  if (trend === "BUY") {
    // Cap forward span for very steep rays so raster coordinates stay well within finite canvas bounds
    const safeCols = Math.min(maxForwardCols, Math.max(200, Math.round(4000 / Math.max(1, safeP / safeT))));
    return {
      endCol: safeAnchorCol + safeCols,
      endPrice: safeAnchorPrice + slopePerCol * safeCols,
      hitsZeroBaseline: false,
    };
  }

  // SELL Trend: descends until hitting ₹0 baseline cleanly (never negative)
  if (safeAnchorPrice <= 0 || slopePerCol <= 0) {
    return {
      endCol: safeAnchorCol,
      endPrice: 0,
      hitsZeroBaseline: true,
    };
  }

  const colsToZero = safeAnchorPrice / slopePerCol;
  if (colsToZero <= maxForwardCols) {
    return {
      endCol: safeAnchorCol + colsToZero,
      endPrice: 0,
      hitsZeroBaseline: true,
    };
  }

  return {
    endCol: safeAnchorCol + maxForwardCols,
    endPrice: Math.max(0, safeAnchorPrice - slopePerCol * maxForwardCols),
    hitsZeroBaseline: false,
  };
}

/**
 * Resolves the live anchor preview for custom angle placement:
 *  - CANDLE_MAGNET (when Ctrl is NOT held): finds any candle within Weak Magnet radius (~20px)
 *    and latches onto whichever extreme (HIGH or LOW) is closer in vertical/pixel distance.
 *    If outside the 20px radius, cleanly releases into FREE placement.
 *  - GRID_1_8: snaps to the nearest 1/8-inch grid intersection in Quadrant I.
 *  - FREE (or Ctrl bypass): places at exact cursor (col, price) clamped to Quadrant I (>= 0).
 */
export function resolveAngleAnchorPreview(params: {
  screenX: number;
  screenY: number;
  ctrlKey: boolean;
  snapMode: AngleSnapMode;
  candles: CandleData[];
  baseUnit: number;
  pricePerUnit: number;
  screenToWorld: (sx: number, sy: number) => { x: number; y: number };
  worldToScreen: (wx: number, wy: number) => { x: number; y: number };
  priceToWorldY: (price: number) => number;
}): AngleAnchorPreview {
  const {
    screenX,
    screenY,
    ctrlKey,
    snapMode,
    candles,
    baseUnit,
    pricePerUnit,
    screenToWorld,
    worldToScreen,
    priceToWorldY,
  } = params;

  const safeScale = Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25.0;
  const world = screenToWorld(screenX, screenY);
  const clampedCol = Math.max(0, world.x / baseUnit);
  const clampedPrice = Math.max(0, (world.y / baseUnit) * safeScale);

  // 1. Weak Magnet Nearest High/Low Latch (unless bypassed by Ctrl or Magnet Off)
  if (snapMode === "CANDLE_MAGNET" && !ctrlKey && candles.length > 0) {
    let bestCandle: CandleData | null = null;
    let bestLatch: "HIGH" | "LOW" = "LOW";
    let bestDist = Infinity;
    let bestScreenX = screenX;
    let bestScreenY = screenY;

    // Binary search around cursor's gridCol to inspect only nearby candles in O(log n)
    let lo = 0;
    let hi = candles.length - 1;
    let centerIdx = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      centerIdx = mid;
      if (candles[mid].gridCol < clampedCol) {
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    const startIdx = Math.max(0, centerIdx - 6);
    const endIdx = Math.min(candles.length - 1, centerIdx + 6);

    for (let i = startIdx; i <= endIdx; i++) {
      const c = candles[i];
      if (c.gridCol < 0 || c.low < 0) continue;

      const candleScreenX = worldToScreen(c.gridCol * baseUnit, 0).x;
      const dx = Math.abs(screenX - candleScreenX);
      if (dx > WEAK_MAGNET_RADIUS_PX) continue;

      const highScreenY = worldToScreen(c.gridCol * baseUnit, priceToWorldY(c.high)).y;
      const lowScreenY = worldToScreen(c.gridCol * baseUnit, priceToWorldY(c.low)).y;

      const distHigh = Math.hypot(screenX - candleScreenX, screenY - highScreenY);
      const distLow = Math.hypot(screenX - candleScreenX, screenY - lowScreenY);

      if (distHigh <= WEAK_MAGNET_RADIUS_PX && distHigh < bestDist) {
        bestDist = distHigh;
        bestCandle = c;
        bestLatch = "HIGH";
        bestScreenX = candleScreenX;
        bestScreenY = highScreenY;
      }
      if (distLow <= WEAK_MAGNET_RADIUS_PX && distLow < bestDist) {
        bestDist = distLow;
        bestCandle = c;
        bestLatch = "LOW";
        bestScreenX = candleScreenX;
        bestScreenY = lowScreenY;
      }
    }

    if (bestCandle) {
      const latchedPrice = Math.max(0, bestLatch === "HIGH" ? bestCandle.high : bestCandle.low);
      return {
        gridCol: bestCandle.gridCol,
        price: Math.round(latchedPrice * 100) / 100,
        dateLabel: bestCandle.timestamp,
        latchType: bestLatch,
        screenX: bestScreenX,
        screenY: bestScreenY,
        candleId: bestCandle.id,
      };
    }
  }

  // 2. Optional 1/8-Inch Grid Intersection Snap
  if (snapMode === "GRID_1_8" && !ctrlKey) {
    const snappedCol = Math.max(0, Math.round(clampedCol));
    const snappedRow = Math.max(0, Math.round(world.y / baseUnit));
    const snappedPrice = Math.max(0, Math.round(snappedRow * safeScale * 100) / 100);
    const snappedScreen = worldToScreen(snappedCol * baseUnit, snappedRow * baseUnit);

    return {
      gridCol: snappedCol,
      price: snappedPrice,
      dateLabel: `T+${snappedCol}`,
      latchType: "GRID",
      screenX: snappedScreen.x,
      screenY: snappedScreen.y,
    };
  }

  // 3. Free Placement at Exact Cursor Coordinate (Clamped to Quadrant I: x >= 0, price >= 0)
  const roundedCol = Math.round(clampedCol * 100) / 100;
  const roundedPrice = Math.round(clampedPrice * 100) / 100;
  const clampedScreen = worldToScreen(roundedCol * baseUnit, priceToWorldY(roundedPrice));

  return {
    gridCol: roundedCol,
    price: roundedPrice,
    dateLabel: `T+${roundedCol.toFixed(1)}`,
    latchType: "FREE",
    screenX: clampedScreen.x,
    screenY: clampedScreen.y,
  };
}

/**
 * Perpendicular pixel-distance hit-testing against all visible drawn custom Gann angles
 * strictly inside Quadrant I (+x >= 0, +y >= 0). Returns the single closest ray within
 * ANGLE_HIT_RADIUS_PX (~9 px), or null if cursor is over empty space.
 */
export function hitTestCustomAngles(params: {
  screenX: number;
  screenY: number;
  customAngles: CustomGannAngle[];
  baseUnit: number;
  pricePerUnit: number;
  q1Left: number;
  q1Right: number;
  q1Top: number;
  q1Bottom: number;
  worldToScreen: (wx: number, wy: number) => { x: number; y: number };
  priceToWorldY: (price: number) => number;
  hitRadiusPx?: number;
}): AngleHitResult | null {
  const {
    screenX,
    screenY,
    customAngles,
    baseUnit,
    pricePerUnit,
    q1Left,
    q1Right,
    q1Top,
    q1Bottom,
    worldToScreen,
    priceToWorldY,
    hitRadiusPx = ANGLE_HIT_RADIUS_PX,
  } = params;

  if (
    customAngles.length === 0 ||
    screenX < q1Left ||
    screenX > q1Right ||
    screenY < q1Top ||
    screenY > q1Bottom
  ) {
    return null;
  }

  let best: AngleHitResult | null = null;

  for (const angle of customAngles) {
    if (!angle.visible) continue;

    const startScreen = worldToScreen(
      angle.anchorCol * baseUnit,
      priceToWorldY(angle.anchorPrice)
    );
    const endpoint = computeCustomAngleEndpoint(
      angle.anchorCol,
      angle.anchorPrice,
      angle.priceMult,
      angle.timeMult,
      angle.trend,
      pricePerUnit
    );
    const endScreen = worldToScreen(
      endpoint.endCol * baseUnit,
      priceToWorldY(endpoint.endPrice)
    );

    const dx = endScreen.x - startScreen.x;
    const dy = endScreen.y - startScreen.y;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq > 0 ? ((screenX - startScreen.x) * dx + (screenY - startScreen.y) * dy) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));

    const projX = startScreen.x + t * dx;
    const projY = startScreen.y + t * dy;
    const dist = Math.hypot(screenX - projX, screenY - projY);

    if (dist <= hitRadiusPx && (!best || dist < best.dist)) {
      best = { angle, dist, projX, projY };
    }
  }

  return best;
}
