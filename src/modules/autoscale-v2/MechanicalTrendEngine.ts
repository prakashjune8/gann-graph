/**
 * W.D. Gann 1-Day Mechanical Trend Line Engine
 * Module: src/modules/autoscale-v2/MechanicalTrendEngine.ts
 *
 * Strictly standalone mechanical single-bar (1-day / 1-bar) trend line engine,
 * independent of SwingDetector.ts (3-day swings), Seasonal Cycles, and Sun/Ephemeris overlays.
 *
 * Mechanical Rules:
 *  - Input Validation: Every candle is checked for finite, strictly positive (> 0) OHLC
 *    and valid Quadrant I gridCol >= 0. All emitted prices are clamped >= ₹0.
 *  - UP Leg State: Continuous polyline tracks each bar's high (anchorType: "HIGH").
 *  - DOWN Leg State: Continuous polyline tracks each bar's low (anchorType: "LOW").
 *  - Inside Bars (bar.high <= refHigh && bar.low >= refLow): Neutral — ignored for
 *    trend reversal; polyline holds flat at the last confirmed extreme without flipping leg.
 *  - 1-Bar Reversal Flip:
 *      * In UP leg: bar.low < refLow flips to DOWN and drops polyline to bar.low.
 *      * In DOWN leg: bar.high > refHigh flips to UP and lifts polyline to bar.high.
 *  - Outside Bars (bar.high > refHigh && bar.low < refLow): Resolved deterministically
 *    against the active trend direction (continuation of active leg, no arbitrary close>=open
 *    tie-break) so confirmed historical vertices NEVER repaint when live bars arrive.
 */

import { CandleData } from "../../types/gann";

export type MechanicalTrendLeg = "UP" | "DOWN";
export type MechanicalTrendAnchorType = "HIGH" | "LOW";

export interface MechanicalTrendVertex {
  barIndex: number;
  gridCol: number;
  price: number;
  leg: MechanicalTrendLeg;
  anchorType: MechanicalTrendAnchorType;
  isInsideFlat: boolean;
  isReversalFlip: boolean;
  isIntraBarSwitchover?: boolean;
}

export interface MechanicalTrendResult {
  vertices: MechanicalTrendVertex[];
  currentLeg: MechanicalTrendLeg | null;
  lastPrice: number | null;
  flipCount: number;
}

function isValidOhlcCandle(c: CandleData | undefined | null): c is CandleData {
  if (!c) return false;
  return (
    Number.isFinite(c.gridCol) &&
    c.gridCol >= 0 &&
    Number.isFinite(c.open) &&
    Number.isFinite(c.high) &&
    Number.isFinite(c.low) &&
    Number.isFinite(c.close) &&
    c.open > 0 &&
    c.high > 0 &&
    c.low > 0 &&
    c.close > 0
  );
}

function sanitizeBarRange(c: CandleData): { high: number; low: number } {
  const high = Math.max(0, Math.max(c.high, c.open, c.close));
  const low = Math.max(0, Math.min(c.low, c.open, c.close));
  return { high, low };
}

/**
 * Computes W.D. Gann's 1-Day (single-bar) Mechanical Trend Line vertices
 * strictly from the active timeframe lane's loaded candles.
 */
export function computeMechanicalTrend1D(candles: readonly CandleData[]): MechanicalTrendResult {
  if (!Array.isArray(candles) || candles.length === 0) {
    return { vertices: [], currentLeg: null, lastPrice: null, flipCount: 0 };
  }

  // Collect valid Quadrant I candles with their original barIndex
  const valid: Array<{ barIndex: number; gridCol: number; open: number; high: number; low: number; close: number }> = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (!isValidOhlcCandle(c)) continue;
    const { high, low } = sanitizeBarRange(c);
    if (high <= 0 || low <= 0) continue;
    valid.push({
      barIndex: i,
      gridCol: c.gridCol,
      open: Math.max(0, c.open),
      high,
      low,
      close: Math.max(0, c.close),
    });
  }

  if (valid.length === 0) {
    return { vertices: [], currentLeg: null, lastPrice: null, flipCount: 0 };
  }

  // Determine initial leg deterministically from the first non-inside directional break
  let initialLeg: MechanicalTrendLeg = "UP";
  const first = valid[0];
  let probeRefHigh = first.high;
  let probeRefLow = first.low;
  for (let i = 1; i < valid.length; i++) {
    const b = valid[i];
    const higherHigh = b.high > probeRefHigh;
    const lowerLow = b.low < probeRefLow;
    if (higherHigh && !lowerLow) {
      initialLeg = "UP";
      break;
    }
    if (lowerLow && !higherHigh) {
      initialLeg = "DOWN";
      break;
    }
    if (higherHigh && lowerLow) {
      initialLeg = b.close < b.open ? "UP" : "DOWN";
      break;
    }
    // Inside bar: keep probing without changing probeRefHigh/probeRefLow
  }

  const vertices: MechanicalTrendVertex[] = [];
  let leg: MechanicalTrendLeg = initialLeg;
  let refHigh = first.high;
  let refLow = first.low;
  let lastAnchorPrice = Math.max(0, leg === "UP" ? first.high : first.low);
  let flipCount = 0;

  vertices.push({
    barIndex: first.barIndex,
    gridCol: first.gridCol,
    price: lastAnchorPrice,
    leg,
    anchorType: leg === "UP" ? "HIGH" : "LOW",
    isInsideFlat: false,
    isReversalFlip: false,
    isIntraBarSwitchover: false,
  });

  for (let i = 1; i < valid.length; i++) {
    const b = valid[i];
    const isInside = b.high <= refHigh && b.low >= refLow;
    const isOutside = b.high > refHigh && b.low < refLow;

    if (isInside) {
      // Neutral inside bar: ignore for reversal, hold polyline flat at last confirmed extreme, keep refHigh/refLow unchanged
      vertices.push({
        barIndex: b.barIndex,
        gridCol: b.gridCol,
        price: Math.max(0, lastAnchorPrice),
        leg,
        anchorType: leg === "UP" ? "HIGH" : "LOW",
        isInsideFlat: true,
        isReversalFlip: false,
        isIntraBarSwitchover: false,
      });
      continue;
    }

    if (isOutside) {
      // Outside-bar same-day two-point switchover rule:
      // - Red outside bar (close < open, or doji closing nearer low / tie in UP leg):
      //   connects to HIGH first (forming the true top) then switches same-day to LOW -> DOWN leg.
      // - Green outside bar (close > open, or doji closing nearer high / tie in DOWN leg):
      //   connects to LOW first (forming the true bottom) then switches same-day to HIGH -> UP leg.
      const distToLow = b.close - b.low;
      const distToHigh = b.high - b.close;
      const highFirstThenLow =
        b.close < b.open
          ? true
          : b.close > b.open
          ? false
          : distToLow < distToHigh
          ? true
          : distToHigh < distToLow
          ? false
          : leg === "UP";

      if (highFirstThenLow) {
        const firstFlips = leg === "DOWN";
        if (firstFlips) flipCount += 1;
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: Math.max(0, b.high),
          leg: "UP",
          anchorType: "HIGH",
          isInsideFlat: false,
          isReversalFlip: firstFlips,
          isIntraBarSwitchover: true,
        });
        flipCount += 1;
        leg = "DOWN";
        lastAnchorPrice = Math.max(0, b.low);
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: lastAnchorPrice,
          leg: "DOWN",
          anchorType: "LOW",
          isInsideFlat: false,
          isReversalFlip: true,
          isIntraBarSwitchover: true,
        });
      } else {
        const firstFlips = leg === "UP";
        if (firstFlips) flipCount += 1;
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: Math.max(0, b.low),
          leg: "DOWN",
          anchorType: "LOW",
          isInsideFlat: false,
          isReversalFlip: firstFlips,
          isIntraBarSwitchover: true,
        });
        flipCount += 1;
        leg = "UP";
        lastAnchorPrice = Math.max(0, b.high);
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: lastAnchorPrice,
          leg: "UP",
          anchorType: "HIGH",
          isInsideFlat: false,
          isReversalFlip: true,
          isIntraBarSwitchover: true,
        });
      }
      refHigh = b.high;
      refLow = b.low;
      continue;
    }

    if (leg === "UP") {
      if (b.low < refLow) {
        // 1-Bar Reversal Flip: UP -> DOWN
        leg = "DOWN";
        flipCount += 1;
        lastAnchorPrice = Math.max(0, b.low);
        refHigh = b.high;
        refLow = b.low;
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: lastAnchorPrice,
          leg: "DOWN",
          anchorType: "LOW",
          isInsideFlat: false,
          isReversalFlip: true,
        });
      } else {
        // UP continuation: track bar's high
        lastAnchorPrice = Math.max(0, b.high);
        refHigh = b.high;
        refLow = b.low;
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: lastAnchorPrice,
          leg: "UP",
          anchorType: "HIGH",
          isInsideFlat: false,
          isReversalFlip: false,
        });
      }
    } else {
      // leg === "DOWN"
      if (b.high > refHigh) {
        // 1-Bar Reversal Flip: DOWN -> UP
        leg = "UP";
        flipCount += 1;
        lastAnchorPrice = Math.max(0, b.high);
        refHigh = b.high;
        refLow = b.low;
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: lastAnchorPrice,
          leg: "UP",
          anchorType: "HIGH",
          isInsideFlat: false,
          isReversalFlip: true,
        });
      } else {
        // DOWN continuation: track bar's low
        lastAnchorPrice = Math.max(0, b.low);
        refHigh = b.high;
        refLow = b.low;
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: lastAnchorPrice,
          leg: "DOWN",
          anchorType: "LOW",
          isInsideFlat: false,
          isReversalFlip: false,
        });
      }
    }
  }

  return {
    vertices,
    currentLeg: leg,
    lastPrice: lastAnchorPrice,
    flipCount,
  };
}

/**
 * Test 1 Variant: W.D. Gann 1-Day Mechanical Trend Line with Same-Day Two-Point
 * Intra-Bar Switchover Sequencing.
 *
 * When a bar breaks both sides of the prior qualifying bar (outside bar):
 *  - UP -> DOWN switchover (high reached first, close finishes near low):
 *    emits (gridCol, high) then (gridCol, low) on the same bar.
 *  - DOWN -> UP switchover (low reached first, close finishes near high):
 *    emits (gridCol, low) then (gridCol, high) on the same bar.
 * Inside bars stay flat; confirmed historical vertices never repaint; all prices >= ₹0.
 */
export function computeMechanicalTrend1DTest1(candles: readonly CandleData[]): MechanicalTrendResult {
  if (!Array.isArray(candles) || candles.length === 0) {
    return { vertices: [], currentLeg: null, lastPrice: null, flipCount: 0 };
  }

  const valid: Array<{ barIndex: number; gridCol: number; open: number; high: number; low: number; close: number }> = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (!isValidOhlcCandle(c)) continue;
    const { high, low } = sanitizeBarRange(c);
    if (high <= 0 || low <= 0) continue;
    valid.push({
      barIndex: i,
      gridCol: c.gridCol,
      open: Math.max(0, c.open),
      high,
      low,
      close: Math.max(0, c.close),
    });
  }

  if (valid.length === 0) {
    return { vertices: [], currentLeg: null, lastPrice: null, flipCount: 0 };
  }

  // Deterministic initial leg bootstrap from first non-inside directional break
  let initialLeg: MechanicalTrendLeg = "UP";
  const first = valid[0];
  const probeRefHigh = first.high;
  const probeRefLow = first.low;
  for (let i = 1; i < valid.length; i++) {
    const b = valid[i];
    const higherHigh = b.high > probeRefHigh;
    const lowerLow = b.low < probeRefLow;
    if (higherHigh && !lowerLow) {
      initialLeg = "UP";
      break;
    }
    if (lowerLow && !higherHigh) {
      initialLeg = "DOWN";
      break;
    }
    if (higherHigh && lowerLow) {
      initialLeg = b.high - b.close <= b.close - b.low ? "DOWN" : "UP";
      break;
    }
  }

  const vertices: MechanicalTrendVertex[] = [];
  let leg: MechanicalTrendLeg = initialLeg;
  let refHigh = first.high;
  let refLow = first.low;
  let lastAnchorPrice = Math.max(0, leg === "UP" ? first.high : first.low);
  let flipCount = 0;

  vertices.push({
    barIndex: first.barIndex,
    gridCol: first.gridCol,
    price: lastAnchorPrice,
    leg,
    anchorType: leg === "UP" ? "HIGH" : "LOW",
    isInsideFlat: false,
    isReversalFlip: false,
    isIntraBarSwitchover: false,
  });

  for (let i = 1; i < valid.length; i++) {
    const b = valid[i];
    const isInside = b.high <= refHigh && b.low >= refLow;
    const isOutside = b.high > refHigh && b.low < refLow;

    if (isInside) {
      vertices.push({
        barIndex: b.barIndex,
        gridCol: b.gridCol,
        price: Math.max(0, lastAnchorPrice),
        leg,
        anchorType: leg === "UP" ? "HIGH" : "LOW",
        isInsideFlat: true,
        isReversalFlip: false,
        isIntraBarSwitchover: false,
      });
      continue;
    }

    if (isOutside) {
      const distToLow = b.close - b.low;
      const distToHigh = b.high - b.close;
      // Close near low => high reached first, then dropped to low (UP -> DOWN two-point sequence)
      // Close near high => low reached first, then rallied to high (DOWN -> UP two-point sequence)
      // Exact midpoint tie breaks deterministically opposite to active leg
      const highFirstThenLow =
        distToLow < distToHigh ? true : distToHigh < distToLow ? false : leg === "UP";

      if (highFirstThenLow) {
        // Point 1: (gridCol, high) [UP], Point 2: (gridCol, low) [DOWN]
        const firstFlips = leg === "DOWN";
        if (firstFlips) flipCount += 1;
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: Math.max(0, b.high),
          leg: "UP",
          anchorType: "HIGH",
          isInsideFlat: false,
          isReversalFlip: firstFlips,
          isIntraBarSwitchover: true,
        });
        flipCount += 1;
        leg = "DOWN";
        lastAnchorPrice = Math.max(0, b.low);
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: lastAnchorPrice,
          leg: "DOWN",
          anchorType: "LOW",
          isInsideFlat: false,
          isReversalFlip: true,
          isIntraBarSwitchover: true,
        });
      } else {
        // Point 1: (gridCol, low) [DOWN], Point 2: (gridCol, high) [UP]
        const firstFlips = leg === "UP";
        if (firstFlips) flipCount += 1;
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: Math.max(0, b.low),
          leg: "DOWN",
          anchorType: "LOW",
          isInsideFlat: false,
          isReversalFlip: firstFlips,
          isIntraBarSwitchover: true,
        });
        flipCount += 1;
        leg = "UP";
        lastAnchorPrice = Math.max(0, b.high);
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: lastAnchorPrice,
          leg: "UP",
          anchorType: "HIGH",
          isInsideFlat: false,
          isReversalFlip: true,
          isIntraBarSwitchover: true,
        });
      }
      refHigh = b.high;
      refLow = b.low;
      continue;
    }

    if (leg === "UP") {
      if (b.low < refLow) {
        leg = "DOWN";
        flipCount += 1;
        lastAnchorPrice = Math.max(0, b.low);
        refHigh = b.high;
        refLow = b.low;
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: lastAnchorPrice,
          leg: "DOWN",
          anchorType: "LOW",
          isInsideFlat: false,
          isReversalFlip: true,
          isIntraBarSwitchover: false,
        });
      } else {
        lastAnchorPrice = Math.max(0, b.high);
        refHigh = b.high;
        refLow = b.low;
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: lastAnchorPrice,
          leg: "UP",
          anchorType: "HIGH",
          isInsideFlat: false,
          isReversalFlip: false,
          isIntraBarSwitchover: false,
        });
      }
    } else {
      if (b.high > refHigh) {
        leg = "UP";
        flipCount += 1;
        lastAnchorPrice = Math.max(0, b.high);
        refHigh = b.high;
        refLow = b.low;
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: lastAnchorPrice,
          leg: "UP",
          anchorType: "HIGH",
          isInsideFlat: false,
          isReversalFlip: true,
          isIntraBarSwitchover: false,
        });
      } else {
        lastAnchorPrice = Math.max(0, b.low);
        refHigh = b.high;
        refLow = b.low;
        vertices.push({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: lastAnchorPrice,
          leg: "DOWN",
          anchorType: "LOW",
          isInsideFlat: false,
          isReversalFlip: false,
          isIntraBarSwitchover: false,
        });
      }
    }
  }

  return {
    vertices,
    currentLeg: leg,
    lastPrice: lastAnchorPrice,
    flipCount,
  };
}
