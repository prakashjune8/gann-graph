import { CandleData } from "../../types/gann";

export type CustomAngleRatio = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type CustomAngleTrend = "BUY" | "SELL";
export type AngleSnapMode = "CANDLE_MAGNET" | "GRID_1_8" | "FREE";
export type AngleLatchType = "HIGH" | "LOW" | "FREE" | "GRID" | "SEED_LOW" | "SEED_HIGH";

export interface CustomGannAngle {
  id: string;
  ratio: CustomAngleRatio;
  trend: CustomAngleTrend;
  color: string;
  label: string;          // e.g. "▲ 1*1" or "▼ 1*2"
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
 * Permanent fixed per-angle color map across both Buy and Sell trends.
 */
export const GANN_ANGLE_COLOR_MAP: Record<CustomAngleRatio, { color: string; name: string }> = {
  1: { color: "#DC2626", name: "Crimson Red" },
  2: { color: "#2563EB", name: "Royal Blue" },
  3: { color: "#059669", name: "Emerald Green" },
  4: { color: "#D97706", name: "Burnt Amber" },
  5: { color: "#7C3AED", name: "Royal Purple" },
  6: { color: "#0891B2", name: "Deep Teal" },
  7: { color: "#DB2777", name: "Magenta Rose" },
  8: { color: "#334155", name: "Dark Slate" },
};

export const ALL_ANGLE_RATIOS: CustomAngleRatio[] = [1, 2, 3, 4, 5, 6, 7, 8];

export const WEAK_MAGNET_RADIUS_PX = 20;

export function formatAngleLabel(trend: CustomAngleTrend, ratio: CustomAngleRatio): string {
  return `${trend === "BUY" ? "▲" : "▼"} 1*${ratio}`;
}

export function getAngleColor(ratio: CustomAngleRatio): string {
  return GANN_ANGLE_COLOR_MAP[ratio].color;
}

/**
 * Computes the projected endpoint (in gridCol and price) for a custom Gann angle ray
 * starting strictly in Quadrant I (anchorCol >= 0, anchorPrice >= 0):
 *  - BUY Trend:  P(k) = P0 + (scale / N) * k
 *  - SELL Trend: P(k) = P0 - (scale / N) * k, clamped cleanly at ₹0 on the baseline.
 */
export function computeCustomAngleEndpoint(
  anchorCol: number,
  anchorPrice: number,
  ratio: CustomAngleRatio,
  trend: CustomAngleTrend,
  pricePerUnit: number,
  maxForwardCols: number = 4000
): { endCol: number; endPrice: number; hitsZeroBaseline: boolean } {
  const safeAnchorCol = Math.max(0, anchorCol);
  const safeAnchorPrice = Math.max(0, anchorPrice);
  const safeScale = Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25.0;
  const slopePerCol = safeScale / ratio;

  if (trend === "BUY") {
    return {
      endCol: safeAnchorCol + maxForwardCols,
      endPrice: safeAnchorPrice + slopePerCol * maxForwardCols,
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
