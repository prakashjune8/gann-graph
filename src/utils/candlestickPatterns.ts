import { CandleData } from "../types/gann";

function isValidOhlc(c: CandleData | null | undefined): c is CandleData {
  if (!c) return false;
  return (
    Number.isFinite(c.open) &&
    Number.isFinite(c.high) &&
    Number.isFinite(c.low) &&
    Number.isFinite(c.close) &&
    c.low >= 0 &&
    c.high >= c.low
  );
}

/**
 * Computes local swing high/low bounds around bar `idx` to evaluate whether a candlestick
 * sits at a genuine Swing Top or Swing Bottom rather than mid-range / in-between noise.
 */
function computeLocalSwingBounds(
  arr: CandleData[],
  idx: number,
  lookback = 5,
  lookahead = 3
): { localHigh: number; localLow: number; localSpan: number } {
  const start = Math.max(0, idx - lookback);
  const end = Math.min(arr.length - 1, idx + lookahead);
  let localHigh = -Infinity;
  let localLow = Infinity;
  for (let i = start; i <= end; i++) {
    const c = arr[i];
    if (!isValidOhlc(c)) continue;
    if (c.high > localHigh) localHigh = c.high;
    if (c.low < localLow) localLow = c.low;
  }
  if (!Number.isFinite(localHigh) || !Number.isFinite(localLow) || localHigh <= localLow) {
    return { localHigh: 0, localLow: 0, localSpan: 0 };
  }
  return { localHigh, localLow, localSpan: localHigh - localLow };
}

/**
 * Technical Candlestick Pattern Recognition Engine (Location-Aware Swing Top / Swing Bottom)
 *
 * - Strictly guards finite OHLC values and rejects Zero-OHL (O=H=L=C) false positives.
 * - Evaluates local swing context so only patterns aligned with a Swing Top or Swing Bottom
 *   are surfaced (`patternLocation: "SWING_TOP" | "SWING_BOTTOM"`), suppressing mid-range noise.
 * - Always clears stale pattern tags when a bar does not qualify.
 */
export function identifyCandlestickPatterns(candles: CandleData[]): CandleData[] {
  if (candles.length === 0) return [];

  return candles.map((curr, idx, arr) => {
    const cleared: CandleData = {
      ...curr,
      pattern: undefined,
      patternType: undefined,
      patternDescription: undefined,
      patternLocation: undefined,
    };

    if (!isValidOhlc(curr)) {
      return cleared;
    }

    const { open, high, low, close } = curr;
    const totalRange = high - low;
    if (!Number.isFinite(totalRange) || totalRange <= 0) {
      return cleared;
    }

    const bodySize = Math.abs(close - open);
    const upperWick = Math.max(0, high - Math.max(open, close));
    const lowerWick = Math.max(0, Math.min(open, close) - low);
    const isBull = close >= open;

    const bodyRatio = bodySize / totalRange;
    const upperWickRatio = upperWick / totalRange;
    const lowerWickRatio = lowerWick / totalRange;

    // Local Swing Top / Swing Bottom Location Context
    const { localHigh, localLow, localSpan } = computeLocalSwingBounds(arr, idx, 5, 3);
    if (localSpan <= 0) {
      return cleared;
    }

    const topTolerance = localSpan * 0.08;
    const bottomTolerance = localSpan * 0.08;
    const prev = idx > 0 && isValidOhlc(arr[idx - 1]) ? arr[idx - 1] : null;
    const first = idx >= 2 && isValidOhlc(arr[idx - 2]) ? arr[idx - 2] : null;

    const atSwingTop1Bar = high >= localHigh - topTolerance && high > localLow + localSpan * 0.7;
    const atSwingBottom1Bar = low <= localLow + bottomTolerance && low < localHigh - localSpan * 0.7;

    const atSwingTop2Bar =
      atSwingTop1Bar ||
      (prev !== null && prev.high >= localHigh - topTolerance && Math.max(high, prev.high) > localLow + localSpan * 0.7);
    const atSwingBottom2Bar =
      atSwingBottom1Bar ||
      (prev !== null && prev.low <= localLow + bottomTolerance && Math.min(low, prev.low) < localHigh - localSpan * 0.7);

    const atSwingTop3Bar =
      atSwingTop2Bar ||
      (first !== null && first.high >= localHigh - topTolerance && Math.max(high, first.high) > localLow + localSpan * 0.7);
    const atSwingBottom3Bar =
      atSwingBottom2Bar ||
      (first !== null && first.low <= localLow + bottomTolerance && Math.min(low, first.low) < localHigh - localSpan * 0.7);

    // Quick exit: if this bar and its 2/3-bar lookback are completely mid-range, suppress all patterns
    if (!atSwingTop3Bar && !atSwingBottom3Bar) {
      return cleared;
    }

    let pattern: string | undefined;
    let patternType: "BULLISH" | "BEARISH" | "NEUTRAL" | undefined;
    let patternDescription: string | undefined;
    let patternLocation: "SWING_TOP" | "SWING_BOTTOM" | undefined;

    // 1. DOJI (Body <= 8% of total range) — only at Swing Top or Swing Bottom
    if (bodyRatio <= 0.08) {
      if (lowerWickRatio >= 0.65 && upperWickRatio <= 0.15 && atSwingBottom1Bar) {
        pattern = "Dragonfly Doji";
        patternType = "BULLISH";
        patternDescription = "Strong buyer rejection at swing bottom";
        patternLocation = "SWING_BOTTOM";
      } else if (upperWickRatio >= 0.65 && lowerWickRatio <= 0.15 && atSwingTop1Bar) {
        pattern = "Gravestone Doji";
        patternType = "BEARISH";
        patternDescription = "Seller rejection at swing top";
        patternLocation = "SWING_TOP";
      } else if (atSwingTop1Bar || atSwingBottom1Bar) {
        pattern = "Doji";
        patternType = "NEUTRAL";
        patternDescription = atSwingTop1Bar
          ? "Equilibrium / indecision at swing top"
          : "Equilibrium / indecision at swing bottom";
        patternLocation = atSwingTop1Bar ? "SWING_TOP" : "SWING_BOTTOM";
      }
    }
    // 2. HAMMER (at Swing Bottom) & HANGING MAN (at Swing Top)
    else if (lowerWickRatio >= 0.55 && upperWickRatio <= 0.12 && bodyRatio >= 0.15 && bodyRatio <= 0.38) {
      if (atSwingBottom1Bar) {
        pattern = isBull ? "Bullish Hammer" : "Hammer";
        patternType = "BULLISH";
        patternDescription = "Bullish swing reversal off bottom support";
        patternLocation = "SWING_BOTTOM";
      } else if (atSwingTop1Bar) {
        pattern = "Hanging Man";
        patternType = "BEARISH";
        patternDescription = "Warning of buyer exhaustion at swing top";
        patternLocation = "SWING_TOP";
      }
    }
    // 3. SHOOTING STAR (at Swing Top) & INVERTED HAMMER (at Swing Bottom)
    else if (upperWickRatio >= 0.55 && lowerWickRatio <= 0.12 && bodyRatio >= 0.15 && bodyRatio <= 0.38) {
      if (atSwingTop1Bar) {
        pattern = "Shooting Star";
        patternType = "BEARISH";
        patternDescription = "Bearish rejection pin bar at swing top";
        patternLocation = "SWING_TOP";
      } else if (atSwingBottom1Bar) {
        pattern = "Inverted Hammer";
        patternType = "BULLISH";
        patternDescription = "Potential bullish reversal attempt at swing bottom";
        patternLocation = "SWING_BOTTOM";
      }
    }
    // 4. MARUBOZU (Body >= 88% of range) — only launching off bottom or rejecting off top
    else if (bodyRatio >= 0.88) {
      if (isBull && atSwingBottom1Bar) {
        pattern = "Bullish Marubozu";
        patternType = "BULLISH";
        patternDescription = "Strong buyer conviction launching from swing bottom";
        patternLocation = "SWING_BOTTOM";
      } else if (!isBull && atSwingTop1Bar) {
        pattern = "Bearish Marubozu";
        patternType = "BEARISH";
        patternDescription = "Strong seller liquidation rejecting swing top";
        patternLocation = "SWING_TOP";
      }
    }

    // 5. TWO-BAR PATTERNS: ENGULFING & HARAMI (requires valid non-Zero-OHL prior body)
    if (prev) {
      const prevRange = prev.high - prev.low;
      const prevBody = Math.abs(prev.close - prev.open);
      const prevIsBull = prev.close > prev.open;
      const prevIsBear = prev.close < prev.open;

      if (prevRange > 0 && prevBody > 0) {
        // Bullish Engulfing at Swing Bottom
        if (
          atSwingBottom2Bar &&
          prevIsBear &&
          isBull &&
          close > open &&
          open <= prev.close &&
          close >= prev.open &&
          bodySize > prevBody * 1.05
        ) {
          pattern = "Bullish Engulfing";
          patternType = "BULLISH";
          patternDescription = "Buyer takeover engulfing prior bear candle at swing bottom";
          patternLocation = "SWING_BOTTOM";
        }
        // Bearish Engulfing at Swing Top
        else if (
          atSwingTop2Bar &&
          prevIsBull &&
          !isBull &&
          close < open &&
          open >= prev.close &&
          close <= prev.open &&
          bodySize > prevBody * 1.05
        ) {
          pattern = "Bearish Engulfing";
          patternType = "BEARISH";
          patternDescription = "Seller dump engulfing prior bull candle at swing top";
          patternLocation = "SWING_TOP";
        }
        // True Real-Body Harami (only if no stronger 1-bar reversal already matched, requires substantial mother body)
        else if (!pattern && prevBody / prevRange >= 0.45 && bodySize > 0) {
          const prevBodyTop = Math.max(prev.open, prev.close);
          const prevBodyBot = Math.min(prev.open, prev.close);
          const currBodyTop = Math.max(open, close);
          const currBodyBot = Math.min(open, close);
          const insideMotherBody = currBodyTop < prevBodyTop && currBodyBot > prevBodyBot;

          if (insideMotherBody && prevIsBear && isBull && atSwingBottom2Bar) {
            pattern = "Bullish Harami";
            patternType = "BULLISH";
            patternDescription = "Bullish inside-body compression at swing bottom";
            patternLocation = "SWING_BOTTOM";
          } else if (insideMotherBody && prevIsBull && !isBull && atSwingTop2Bar) {
            pattern = "Bearish Harami";
            patternType = "BEARISH";
            patternDescription = "Bearish inside-body compression at swing top";
            patternLocation = "SWING_TOP";
          }
        }
      }
    }

    // 6. THREE-BAR PATTERNS: MORNING STAR (Swing Bottom) / EVENING STAR (Swing Top)
    if (first && prev) {
      const firstRange = first.high - first.low;
      const firstBody = Math.abs(first.close - first.open);
      const secondRange = prev.high - prev.low;
      const secondBody = Math.abs(prev.close - prev.open);

      if (firstRange > 0 && secondRange > 0 && firstBody / firstRange >= 0.48 && bodyRatio >= 0.45) {
        const firstIsBear = first.close < first.open;
        const firstIsBull = first.close > first.open;
        const secondIsSmall = secondBody / secondRange <= 0.35;
        const thirdIsBull = close > open;
        const thirdIsBear = close < open;
        const secondBodyTop = Math.max(prev.open, prev.close);
        const secondBodyBot = Math.min(prev.open, prev.close);

        if (
          atSwingBottom3Bar &&
          firstIsBear &&
          secondIsSmall &&
          thirdIsBull &&
          secondBodyTop <= first.close + firstBody * 0.25 &&
          close > (first.open + first.close) / 2
        ) {
          pattern = "Morning Star";
          patternType = "BULLISH";
          patternDescription = "Classic 3-bar bottom reversal confluence";
          patternLocation = "SWING_BOTTOM";
        } else if (
          atSwingTop3Bar &&
          firstIsBull &&
          secondIsSmall &&
          thirdIsBear &&
          secondBodyBot >= first.close - firstBody * 0.25 &&
          close < (first.open + first.close) / 2
        ) {
          pattern = "Evening Star";
          patternType = "BEARISH";
          patternDescription = "Classic 3-bar top exhaustion reversal";
          patternLocation = "SWING_TOP";
        }
      }
    }

    if (!pattern || !patternLocation) {
      return cleared;
    }

    return {
      ...curr,
      pattern,
      patternType,
      patternDescription,
      patternLocation,
    };
  });
}
