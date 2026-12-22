/**
 * W.D. Gann 2-Day Mechanical Trend Line Engine
 * Module: src/modules/autoscale-v2/TwoDayMechanicalTrendEngine.ts
 *
 * Strictly standalone mechanical 2-day consecutive reversal trend line engine,
 * independent of SwingDetector.ts, MechanicalTrendEngine.ts (1-day),
 * ThreeDayMechanicalTrendEngine.ts (3-day), Seasonal Cycles, and Sun/Ephemeris overlays.
 *
 * Mechanical Rules:
 *  - Input Validation: Every candle is checked for finite, strictly positive (> 0) OHLC
 *    and valid Quadrant I gridCol >= 0. All emitted prices are clamped >= ₹0.
 *  - Active State: UP (tracking swing highs) or DOWN (tracking swing lows) with
 *    counterDays in [0..2] and refExtreme tracking the leg's highest high / lowest low.
 *  - Inside Bars (bar.high <= prevQualifying.high && bar.low >= prevQualifying.low):
 *    Ignored completely — neither increments nor resets counterDays and never updates prevQualifying.
 *  - 2-Day Reversal:
 *      * In UP leg: 2 consecutive qualifying bars making lower lows (bar.low < prevQualifying.low)
 *        confirm reversal to DOWN, anchoring at Day 2 low. Breaking the lower-low sequence resets counterDays = 0.
 *      * In DOWN leg: 2 consecutive qualifying bars making higher highs (bar.high > prevQualifying.high)
 *        confirm reversal to UP, anchoring at Day 2 high. Breaking the higher-high sequence resets counterDays = 0.
 *  - Outside Bars: Resolved deterministically against the active trend direction (no close>=open
 *    tie-break) so confirmed historical vertices never repaint when live bars arrive.
 *  - Prior Swing Extreme Breakout Override: Breaking the prior confirmed swing extreme
 *    before Day 2 flips the trend leg immediately.
 */

import { CandleData } from "../../types/gann";

export type TwoDayTrendLeg = "UP" | "DOWN";
export type TwoDayTrendAnchorType = "HIGH" | "LOW";

export interface TwoDayMechanicalTrendVertex {
  barIndex: number;
  gridCol: number;
  price: number;
  leg: TwoDayTrendLeg;
  anchorType: TwoDayTrendAnchorType;
  isReversalFlip: boolean;
  counterDays: number;
}

export interface TwoDayCountMarker {
  barIndex: number;
  gridCol: number;
  price: number;
  count: 1 | 2;
  direction: "DOWN_COUNT" | "UP_COUNT";
}

export interface TwoDayMechanicalTrendResult {
  vertices: TwoDayMechanicalTrendVertex[];
  countMarkers: TwoDayCountMarker[];
  currentLeg: TwoDayTrendLeg | null;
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
 * Computes W.D. Gann's 2-Day Consecutive Reversal Mechanical Trend Line
 * strictly from the active timeframe lane's loaded candles.
 */
export function computeMechanicalTrend2D(candles: readonly CandleData[]): TwoDayMechanicalTrendResult {
  if (!Array.isArray(candles) || candles.length === 0) {
    return { vertices: [], countMarkers: [], currentLeg: null, lastPrice: null, flipCount: 0 };
  }

  const valid: Array<{ barIndex: number; gridCol: number; high: number; low: number }> = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (!isValidOhlcCandle(c)) continue;
    const { high, low } = sanitizeBarRange(c);
    if (high <= 0 || low <= 0) continue;
    valid.push({
      barIndex: i,
      gridCol: c.gridCol,
      high,
      low,
    });
  }

  if (valid.length === 0) {
    return { vertices: [], countMarkers: [], currentLeg: null, lastPrice: null, flipCount: 0 };
  }

  // Deterministic initial leg bootstrap from first non-inside directional break
  const first = valid[0];
  let initialLeg: TwoDayTrendLeg = "UP";
  for (let i = 1; i < valid.length; i++) {
    const b = valid[i];
    const higherHigh = b.high > first.high;
    const lowerLow = b.low < first.low;
    if (higherHigh && !lowerLow) {
      initialLeg = "UP";
      break;
    }
    if (lowerLow && !higherHigh) {
      initialLeg = "DOWN";
      break;
    }
    if (higherHigh && lowerLow) {
      initialLeg = "UP";
      break;
    }
  }

  const vertices: TwoDayMechanicalTrendVertex[] = [];
  const countMarkers: TwoDayCountMarker[] = [];

  let leg: TwoDayTrendLeg = initialLeg;
  let counterDays = 0;
  let flipCount = 0;
  let prevQualifying = first;
  let refExtreme = {
    barIndex: first.barIndex,
    gridCol: first.gridCol,
    price: Math.max(0, leg === "UP" ? first.high : first.low),
  };
  let priorConfirmedSwingExtreme: number | null = null;

  const pushVertex = (v: TwoDayMechanicalTrendVertex) => {
    const last = vertices[vertices.length - 1];
    if (
      last &&
      last.gridCol === v.gridCol &&
      last.leg === v.leg &&
      Math.abs(last.price - v.price) < 1e-9
    ) {
      return;
    }
    vertices.push({ ...v, price: Math.max(0, v.price) });
  };

  pushVertex({
    barIndex: refExtreme.barIndex,
    gridCol: refExtreme.gridCol,
    price: refExtreme.price,
    leg,
    anchorType: leg === "UP" ? "HIGH" : "LOW",
    isReversalFlip: false,
    counterDays: 0,
  });

  for (let i = 1; i < valid.length; i++) {
    const b = valid[i];

    // Inside bar (including equal-range tie): completely neutral — skip without changing counterDays or prevQualifying
    if (b.high <= prevQualifying.high && b.low >= prevQualifying.low) {
      continue;
    }

    if (leg === "UP") {
      // 1. Prior confirmed swing low breakout override -> instant flip to DOWN
      if (priorConfirmedSwingExtreme !== null && b.low < priorConfirmedSwingExtreme) {
        pushVertex({
          barIndex: refExtreme.barIndex,
          gridCol: refExtreme.gridCol,
          price: refExtreme.price,
          leg: "UP",
          anchorType: "HIGH",
          isReversalFlip: false,
          counterDays: 0,
        });
        priorConfirmedSwingExtreme = refExtreme.price;
        leg = "DOWN";
        flipCount += 1;
        counterDays = 0;
        refExtreme = { barIndex: b.barIndex, gridCol: b.gridCol, price: Math.max(0, b.low) };
        pushVertex({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: refExtreme.price,
          leg: "DOWN",
          anchorType: "LOW",
          isReversalFlip: true,
          counterDays: 0,
        });
        prevQualifying = b;
        continue;
      }

      // 2. Check lower-low counter-day sequence (outside bar resolves deterministically against UP trend)
      if (b.low < prevQualifying.low) {
        if (b.high > refExtreme.price) {
          refExtreme = { barIndex: b.barIndex, gridCol: b.gridCol, price: Math.max(0, b.high) };
        }
        counterDays += 1;
        if (counterDays === 1 || counterDays === 2) {
          countMarkers.push({
            barIndex: b.barIndex,
            gridCol: b.gridCol,
            price: Math.max(0, b.low),
            count: counterDays,
            direction: "DOWN_COUNT",
          });
        }
        if (counterDays >= 2) {
          // Confirm 2-day reversal UP -> DOWN: anchor leg peak first, then drop to Day 2 low
          pushVertex({
            barIndex: refExtreme.barIndex,
            gridCol: refExtreme.gridCol,
            price: refExtreme.price,
            leg: "UP",
            anchorType: "HIGH",
            isReversalFlip: false,
            counterDays: 0,
          });
          priorConfirmedSwingExtreme = refExtreme.price;
          leg = "DOWN";
          flipCount += 1;
          refExtreme = { barIndex: b.barIndex, gridCol: b.gridCol, price: Math.max(0, b.low) };
          pushVertex({
            barIndex: b.barIndex,
            gridCol: b.gridCol,
            price: refExtreme.price,
            leg: "DOWN",
            anchorType: "LOW",
            isReversalFlip: true,
            counterDays: 2,
          });
          counterDays = 0;
        }
      } else {
        // Lower-low sequence broken -> reset counterDays to 0
        counterDays = 0;
        if (b.high > refExtreme.price) {
          refExtreme = { barIndex: b.barIndex, gridCol: b.gridCol, price: Math.max(0, b.high) };
          pushVertex({
            barIndex: b.barIndex,
            gridCol: b.gridCol,
            price: refExtreme.price,
            leg: "UP",
            anchorType: "HIGH",
            isReversalFlip: false,
            counterDays: 0,
          });
        }
      }
      prevQualifying = b;
    } else {
      // leg === "DOWN"
      // 1. Prior confirmed swing high breakout override -> instant flip to UP
      if (priorConfirmedSwingExtreme !== null && b.high > priorConfirmedSwingExtreme) {
        pushVertex({
          barIndex: refExtreme.barIndex,
          gridCol: refExtreme.gridCol,
          price: refExtreme.price,
          leg: "DOWN",
          anchorType: "LOW",
          isReversalFlip: false,
          counterDays: 0,
        });
        priorConfirmedSwingExtreme = refExtreme.price;
        leg = "UP";
        flipCount += 1;
        counterDays = 0;
        refExtreme = { barIndex: b.barIndex, gridCol: b.gridCol, price: Math.max(0, b.high) };
        pushVertex({
          barIndex: b.barIndex,
          gridCol: b.gridCol,
          price: refExtreme.price,
          leg: "UP",
          anchorType: "HIGH",
          isReversalFlip: true,
          counterDays: 0,
        });
        prevQualifying = b;
        continue;
      }

      // 2. Check higher-high counter-day sequence (outside bar resolves deterministically against DOWN trend)
      if (b.high > prevQualifying.high) {
        if (b.low < refExtreme.price) {
          refExtreme = { barIndex: b.barIndex, gridCol: b.gridCol, price: Math.max(0, b.low) };
        }
        counterDays += 1;
        if (counterDays === 1 || counterDays === 2) {
          countMarkers.push({
            barIndex: b.barIndex,
            gridCol: b.gridCol,
            price: Math.max(0, b.high),
            count: counterDays,
            direction: "UP_COUNT",
          });
        }
        if (counterDays >= 2) {
          // Confirm 2-day reversal DOWN -> UP: anchor leg trough first, then lift to Day 2 high
          pushVertex({
            barIndex: refExtreme.barIndex,
            gridCol: refExtreme.gridCol,
            price: refExtreme.price,
            leg: "DOWN",
            anchorType: "LOW",
            isReversalFlip: false,
            counterDays: 0,
          });
          priorConfirmedSwingExtreme = refExtreme.price;
          leg = "UP";
          flipCount += 1;
          refExtreme = { barIndex: b.barIndex, gridCol: b.gridCol, price: Math.max(0, b.high) };
          pushVertex({
            barIndex: b.barIndex,
            gridCol: b.gridCol,
            price: refExtreme.price,
            leg: "UP",
            anchorType: "HIGH",
            isReversalFlip: true,
            counterDays: 2,
          });
          counterDays = 0;
        }
      } else {
        // Higher-high sequence broken -> reset counterDays to 0
        counterDays = 0;
        if (b.low < refExtreme.price) {
          refExtreme = { barIndex: b.barIndex, gridCol: b.gridCol, price: Math.max(0, b.low) };
          pushVertex({
            barIndex: b.barIndex,
            gridCol: b.gridCol,
            price: refExtreme.price,
            leg: "DOWN",
            anchorType: "LOW",
            isReversalFlip: false,
            counterDays: 0,
          });
        }
      }
      prevQualifying = b;
    }
  }

  // Ensure the active leg's latest extreme is emitted
  pushVertex({
    barIndex: refExtreme.barIndex,
    gridCol: refExtreme.gridCol,
    price: refExtreme.price,
    leg,
    anchorType: leg === "UP" ? "HIGH" : "LOW",
    isReversalFlip: false,
    counterDays,
  });

  // Hold flat horizontally to the last valid bar if the leg has not reversed since refExtreme
  const lastValid = valid[valid.length - 1];
  if (lastValid.gridCol > refExtreme.gridCol) {
    pushVertex({
      barIndex: lastValid.barIndex,
      gridCol: lastValid.gridCol,
      price: refExtreme.price,
      leg,
      anchorType: leg === "UP" ? "HIGH" : "LOW",
      isReversalFlip: false,
      counterDays,
    });
  }

  return {
    vertices,
    countMarkers,
    currentLeg: leg,
    lastPrice: refExtreme.price,
    flipCount,
  };
}
