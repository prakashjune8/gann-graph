/**
 * W.D. Gann Mechanical Swing Detector with Fractal Timeframe Scaling
 * Auto-Scale V2 Engine — Step 1 & Scaler Fix 4
 *
 * Implements W.D. Gann's strict mechanical swing chart filtering.
 * Evaluates isolated swing highs (Higher Highs / Peaks) and swing lows (Lower Lows / Troughs)
 * with a symmetrical lookback window dynamically adapted to the active timeframe
 * (1m, 5m, 15m, 60m, 1D, 1W, 1M) using Indian market session cadence (375 mins/session).
 */

import { CandleData } from "../../types/gann";

export interface SwingNode {
  col: number;
  price: number;
  type: "HH" | "LL";
  date: string;
}

/**
 * Standard Indian equity trading session duration in minutes (NSE / BSE / MCX equity indices):
 * 09:15 IST to 15:30 IST = 6 hours 15 minutes = 375 minutes.
 */
export const STANDARD_SESSION_MINUTES = 375;
/** MCX Commodity trading session duration in minutes (09:00 IST to 23:30 IST = 870 minutes). */
export const MCX_SESSION_MINUTES = 870;

const MCX_SYMBOL_RE = /(?:CRUDEOIL|NATURALGAS|NATGAS|COPPER|ZINC|ALUMINIUM|ALUMINUM|LEAD|NICKEL|MCX)/i;

/**
 * Returns the trading session duration in minutes for an allowed Indian instrument:
 * 870 min for MCX energy & base metals, 375 min for NSE/BSE equities & indices.
 */
export function getSessionMinutesForSymbol(symbol?: string): number {
  if (symbol && MCX_SYMBOL_RE.test(symbol)) {
    return MCX_SESSION_MINUTES;
  }
  return STANDARD_SESSION_MINUTES;
}

export interface ParsedTimeframeDetails {
  barMinutes: number;
  category: "INTRADAY" | "DAILY" | "WEEKLY" | "MONTHLY";
  sessionDensity: number; // Bars per 375-min session
}

/**
 * Robustly parses diverse timeframe specifications (e.g., "1m", "5m", "15m", "60m", "1D", "1W", "1M")
 * into bar duration in minutes, timeframe category, and session bar density.
 */
export function parseTimeframeToMinutes(
  timeframeOrLookback: string | number,
  sessionMinutes: number = STANDARD_SESSION_MINUTES
): ParsedTimeframeDetails {
  if (typeof timeframeOrLookback === "number") {
    const mins = Number.isFinite(timeframeOrLookback) ? Math.max(0.1, timeframeOrLookback) : sessionMinutes;
    const isIntra = mins < sessionMinutes;
    return {
      barMinutes: mins,
      category: isIntra ? "INTRADAY" : "DAILY",
      sessionDensity: sessionMinutes / mins,
    };
  }

  const raw = String(timeframeOrLookback || "1D").trim();

  // 1. Strict Monthly Check (case-sensitive for '1M', '2M', '3M' vs '1m', handles "1 Month", "Monthly") (P2-2)
  const upperMonthMatch = raw.match(/^(\d+)\s*M$/);
  if (upperMonthMatch || /^(\d+\s*)?(mo|mon|month|months|monthly)$/i.test(raw)) {
    const mult = upperMonthMatch ? Math.max(1, parseInt(upperMonthMatch[1], 10)) : 1;
    const mins = sessionMinutes * 21 * mult;
    return { barMinutes: mins, category: "MONTHLY", sessionDensity: 1 / (21 * mult) };
  }

  const lower = raw.toLowerCase();

  // 2. Strict Weekly Check (handles "1W", "1 Week", "Weekly")
  if (/^(\d+\s*)?(w|wk|week|weeks|weekly)$/i.test(lower)) {
    const mins = sessionMinutes * 5;
    return { barMinutes: mins, category: "WEEKLY", sessionDensity: 1 / 5 };
  }

  // 3. Strict Daily Check (Canonical 1D anchor, handles "1D", "1 Day", "Daily")
  if (/^(\d+\s*)?(d|day|days|daily)$/i.test(lower)) {
    return { barMinutes: sessionMinutes, category: "DAILY", sessionDensity: 1.0 };
  }

  // 4. Intraday Hourly (e.g. "1h", "2h", "4h", "1 hour")
  const hourMatch = lower.match(/^(\d+)\s*(h|hr|hrs|hour|hours)$/);
  if (hourMatch) {
    const mins = Math.max(1, parseInt(hourMatch[1], 10)) * 60;
    const isIntra = mins < sessionMinutes;
    return {
      barMinutes: mins,
      category: isIntra ? "INTRADAY" : "DAILY",
      sessionDensity: sessionMinutes / mins,
    };
  }

  // 5. Intraday Minutes (e.g. "1m", "3m", "5m", "10m", "15m", "30m", "60m")
  const minMatch = lower.match(/^(\d+)\s*(m|min|mins|minute|minutes)?$/);
  if (minMatch) {
    const mins = Math.max(1, parseInt(minMatch[1], 10));
    const isIntra = mins < sessionMinutes;
    return {
      barMinutes: mins,
      category: isIntra ? "INTRADAY" : "DAILY",
      sessionDensity: sessionMinutes / mins,
    };
  }

  // Default fallback: 1D
  return { barMinutes: sessionMinutes, category: "DAILY", sessionDensity: 1.0 };
}

/**
 * Computes lookback bar count dynamically from the active timeframe and session bar density
 * rather than relying on a single static constant.
 *
 * Mathematical Derivation:
 * - Daily (1D): 3 bars (Canonical W.D. Gann 3-day swing chart rule; 3 full trading sessions flank).
 * - Weekly (1W): 2 bars (2-week flank ~ 10 trading sessions).
 * - Monthly (1M): 2 bars (2-month flank ~ 42 trading sessions).
 * - Intraday: Dynamically adapts across bar density D = sessionMinutes / barMinutes:
 *     * 1m (D = 375 bars/session)  -> 15 bars (15-min micro-swing = 1/25th session)
 *     * 5m (D = 75 bars/session)   -> 10 bars (50-min swing = 2/15th session)
 *     * 15m (D = 25 bars/session)  -> 5 bars (75-min swing = 1/5th session)
 *     * 60m (D = 6.25 bars/session)-> 4 bars (4-hour swing = ~2/3 session)
 *
 * For arbitrary custom intraday intervals (e.g. 2m, 3m, 10m, 30m, 45m), lookback is
 * smoothly interpolated along the harmonic session density curve.
 */
export function computeDynamicSwingLookback(
  timeframeOrLookback: string | number = "1D",
  candleCount?: number,
  sessionMinutes: number = STANDARD_SESSION_MINUTES
): number {
  if (typeof timeframeOrLookback === "number") {
    // Handle all numeric inputs cleanly including NaN / sub-1 values (Gamma P2)
    if (!Number.isFinite(timeframeOrLookback)) return 3;
    const nominal = Math.max(1, Math.min(50, Math.round(timeframeOrLookback)));
    if (candleCount !== undefined && Number.isFinite(candleCount) && candleCount > 0) {
      const maxSafe = Math.max(1, Math.floor((candleCount - 1) / 2));
      return Math.min(nominal, maxSafe);
    }
    return nominal;
  }

  const parsed = parseTimeframeToMinutes(timeframeOrLookback, sessionMinutes);
  let nominal = 3;

  if (parsed.category === "MONTHLY") {
    nominal = 2;
  } else if (parsed.category === "WEEKLY") {
    nominal = 2;
  } else if (parsed.category === "DAILY") {
    nominal = 3; // Canonical W.D. Gann 3-day swing chart rule
  } else {
    // INTRADAY: Dynamically computed from session bar density
    const d = parsed.sessionDensity;
    if (d >= 75) {
      // High density range: 5m (75 bars/session) to 1m (375 NSE / 870 MCX bars/session)
      // Scales smoothly from 10 up to a safe cap of 18 bars
      nominal = Math.min(18, Math.round(10 + ((d - 75) / (375 - 75)) * 5));
    } else if (d >= 25) {
      // Intermediate density range: 15m (25 bars/session) to 5m (75 bars/session)
      // Scales smoothly from 5 to 10 bars
      nominal = Math.round(5 + ((d - 25) / (75 - 25)) * 5);
    } else if (d >= 6.25) {
      // Hourly density range: 60m (6.25 bars/session) to 15m (25 bars/session)
      // Scales smoothly from 4 to 5 bars
      nominal = Math.round(4 + ((d - 6.25) / (25 - 6.25)) * 1);
    } else {
      // Low intraday density (> 60m): minimum 3 bars
      nominal = Math.max(3, Math.round(d));
    }
  }

  // Safe Dynamic Clamping Guard: ensure loaded slices never fail if candleCount >= 3
  if (candleCount !== undefined && Number.isFinite(candleCount) && candleCount > 0) {
    const maxSafe = Math.max(1, Math.floor((candleCount - 1) / 2));
    return Math.min(nominal, maxSafe);
  }

  return nominal;
}

/**
 * Returns the fractal swing lookback parameter dynamically computed from timeframe bar density.
 * Direct alias and backward-compatible entry point for computeDynamicSwingLookback.
 */
export function getFractalSwingLookback(
  timeframeOrLookback: string | number = "1D",
  candleCount?: number,
  sessionMinutes: number = STANDARD_SESSION_MINUTES
): number {
  return computeDynamicSwingLookback(timeframeOrLookback, candleCount, sessionMinutes);
}

/**
 * Detects mechanical W.D. Gann N-bar swing nodes using a forward-only reversal state machine (P0-1):
 * - Daily (1D): 3 consecutive lower lows reverse an uptrend; 3 consecutive higher highs reverse a downtrend.
 * - Weekly (1W) / Monthly (1M): 2-bar reversal rule; Intraday: dynamically scaled from session bar density.
 * - Strictly ignores inside bars (high <= refHigh && low >= refLow) so consolidation never triggers false pivots.
 * - Resolves outside bars (high > refHigh && low < refLow) against the active trend first.
 * - Eliminates first/last-bar blind spots and guarantees confirmed pivots are immutable (zero historical repainting).
 *
 * @param candles Full array of chronological OHLC candlestick data
 * @param lookbackOrTimeframe Lookback number or timeframe string (e.g., 3, "1D", "15m", "5m", "1m")
 * @param sessionMinutes Optional trading session duration in minutes (375 NSE / 870 MCX)
 * @returns Strictly alternating array of confirmed Gann swing nodes (HH / LL)
 */
export function detectGannSwings(
  candles: CandleData[],
  lookbackOrTimeframe: number | string = 3,
  sessionMinutes: number = STANDARD_SESSION_MINUTES
): SwingNode[] {
  if (!candles || candles.length < 3) {
    return [];
  }

  const requiredBars = Math.max(
    1,
    getFractalSwingLookback(lookbackOrTimeframe, candles.length, sessionMinutes)
  );

  interface BarExtreme {
    col: number;
    price: number;
    date: string;
  }

  const confirmed: SwingNode[] = [];
  let trend: "UP" | "DOWN" | null = null;
  let refHigh = NaN;
  let refLow = NaN;
  let extremeBar: BarExtreme | null = null;
  let revCount = 0;
  let revExtremeBar: BarExtreme | null = null;

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (
      !c ||
      !Number.isFinite(c.gridCol) ||
      c.gridCol < 0 ||
      !Number.isFinite(c.high) ||
      !Number.isFinite(c.low) ||
      c.high <= 0 ||
      c.low <= 0
    ) {
      continue;
    }

    const openOk = Number.isFinite(c.open) && c.open > 0;
    const closeOk = Number.isFinite(c.close) && c.close > 0;
    const hi = Math.max(c.high, c.low, openOk ? c.open : c.high, closeOk ? c.close : c.high);
    const lo = Math.min(c.high, c.low, openOk ? c.open : c.low, closeOk ? c.close : c.low);
    const col = c.gridCol;
    const date = c.timestamp || "";

    // Seed initial reference bar from the first valid candle (zero leading blind spot)
    if (!Number.isFinite(refHigh) || !Number.isFinite(refLow)) {
      refHigh = hi;
      refLow = lo;
      extremeBar = { col, price: hi, date };
      continue;
    }

    // 1. Inside bar: strictly ignored per W.D. Gann mechanical swing rules
    if (hi <= refHigh && lo >= refLow) {
      continue;
    }

    const madeHH = hi > refHigh;
    const madeLL = lo < refLow;
    const isOutside = madeHH && madeLL;

    // 2. Establish initial trend direction from first non-inside bar
    if (trend === null) {
      if (madeHH && !madeLL) {
        trend = "UP";
        extremeBar = { col, price: hi, date };
      } else if (madeLL && !madeHH) {
        trend = "DOWN";
        extremeBar = { col, price: lo, date };
      } else {
        const bullishOutside = openOk && closeOk ? c.close >= c.open : true;
        if (bullishOutside) {
          trend = "UP";
          extremeBar = { col, price: hi, date };
        } else {
          trend = "DOWN";
          extremeBar = { col, price: lo, date };
        }
      }
      revCount = 0;
      revExtremeBar = null;
      refHigh = hi;
      refLow = lo;
      continue;
    }

    if (trend === "UP") {
      if (madeHH) {
        if (!extremeBar || hi >= extremeBar.price) {
          extremeBar = { col, price: hi, date };
        }
        if (isOutside && openOk && closeOk && c.close < c.open) {
          // Bearish outside reversal: advance UP extreme first, then count 1 reversal bar
          revCount = 1;
          revExtremeBar = { col, price: lo, date };
          if (revCount >= requiredBars && extremeBar) {
            confirmed.push({
              col: extremeBar.col,
              price: extremeBar.price,
              type: "HH",
              date: extremeBar.date,
            });
            trend = "DOWN";
            extremeBar = revExtremeBar;
            revCount = 0;
            revExtremeBar = null;
          }
        } else {
          revCount = 0;
          revExtremeBar = null;
        }
      } else if (madeLL) {
        revCount++;
        if (!revExtremeBar || lo <= revExtremeBar.price) {
          revExtremeBar = { col, price: lo, date };
        }
        if (revCount >= requiredBars && extremeBar && revExtremeBar) {
          // Confirm immutable HH pivot (never mutated again — zero historical repaint)
          confirmed.push({
            col: extremeBar.col,
            price: extremeBar.price,
            type: "HH",
            date: extremeBar.date,
          });
          trend = "DOWN";
          extremeBar = revExtremeBar;
          revCount = 0;
          revExtremeBar = null;
        }
      }
    } else {
      // trend === "DOWN"
      if (madeLL) {
        if (!extremeBar || lo <= extremeBar.price) {
          extremeBar = { col, price: lo, date };
        }
        if (isOutside && openOk && closeOk && c.close > c.open) {
          // Bullish outside reversal: advance DOWN extreme first, then count 1 reversal bar
          revCount = 1;
          revExtremeBar = { col, price: hi, date };
          if (revCount >= requiredBars && extremeBar) {
            confirmed.push({
              col: extremeBar.col,
              price: extremeBar.price,
              type: "LL",
              date: extremeBar.date,
            });
            trend = "UP";
            extremeBar = revExtremeBar;
            revCount = 0;
            revExtremeBar = null;
          }
        } else {
          revCount = 0;
          revExtremeBar = null;
        }
      } else if (madeHH) {
        revCount++;
        if (!revExtremeBar || hi >= revExtremeBar.price) {
          revExtremeBar = { col, price: hi, date };
        }
        if (revCount >= requiredBars && extremeBar && revExtremeBar) {
          // Confirm immutable LL pivot (never mutated again — zero historical repaint)
          confirmed.push({
            col: extremeBar.col,
            price: extremeBar.price,
            type: "LL",
            date: extremeBar.date,
          });
          trend = "UP";
          extremeBar = revExtremeBar;
          revCount = 0;
          revExtremeBar = null;
        }
      }
    }

    refHigh = hi;
    refLow = lo;
  }

  return confirmed;
}
