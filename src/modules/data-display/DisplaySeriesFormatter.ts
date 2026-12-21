/**
 * W.D. Gann Drafting Desk — Display Series Formatter
 * Module: src/modules/data-display/DisplaySeriesFormatter.ts
 *
 * Implements strict data normalization and K&E 8x8 coordinate projection:
 * 1. Zero-OHL Close-Only Normalization (maps O=H=L=C for early historical years).
 * 2. Ascending Chronological Sorting & Deduplication.
 * 3. True Natural Calendar Time Grid Column Projection (preserves weekends & holidays).
 * 4. Candlestick Pattern Recognition & Gann 2-Bar Swing Extraction.
 */

import { CandleData, SwingPoint } from "../../types/gann";
import { RawMarketBar, DisplayTimeframe } from "./DisplayTypes";
import { detectGannSwings, getSessionMinutesForSymbol } from "../autoscale-v2/SwingDetector";
import { getTimeframeMinutes, isBullionOrExcluded } from "../../utils/indianInstrumentFilter";

const IST_OFFSET_MS = 330 * 60_000;

function formatNumericEpochAsIst(epochMs: number, includeTime: boolean): string {
  const d = new Date(epochMs + IST_OFFSET_MS);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  if (!includeTime) return `${yyyy}-${mm}-${dd}`;
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mi = String(d.getUTCMinutes()).padStart(2, "0");
  const ss = String(d.getUTCSeconds()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
}

/**
 * Parses diverse date representations (DD-MM-YYYY, DD/MM/YYYY, YYYY-MM-DD, ISO, epoch ms)
 * into a normalized UTC timestamp.
 */
export function parseDateToEpochMs(dateVal: string | number): number {
  if (typeof dateVal === "number") {
    return Number.isFinite(dateVal) ? dateVal : 0;
  }
  if (!dateVal || typeof dateVal !== "string") return 0;
  const trimmed = dateVal.trim();

  // 1. Strict regex for DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10);
    const year = parseInt(dmyMatch[3], 10);
    if (dmyMatch[4] === undefined) {
      // Date-only HTF bar: keep exact calendar date at 00:00:00 UTC (never shift backward to previous day)
      return Date.UTC(year, month - 1, day, 0, 0, 0);
    }
    const hours = parseInt(dmyMatch[4], 10);
    const minutes = dmyMatch[5] ? parseInt(dmyMatch[5], 10) : 0;
    const seconds = dmyMatch[6] ? parseInt(dmyMatch[6], 10) : 0;
    if (hours === 0 && minutes === 0 && seconds === 0) {
      // Midnight timestamp (e.g. "18-03-2024 00:00:00"): treat as date-only HTF bar (no -5:30 day shift)
      return Date.UTC(year, month - 1, day, 0, 0, 0);
    }
    return Date.UTC(year, month - 1, day, hours - 5, minutes - 30, seconds);
  }

  // 2. Strict regex for YYYY-MM-DD or YYYY/MM/DD
  const ymdMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/);
  if (ymdMatch) {
    const year = parseInt(ymdMatch[1], 10);
    const month = parseInt(ymdMatch[2], 10);
    const day = parseInt(ymdMatch[3], 10);
    if (ymdMatch[4] === undefined) {
      // Date-only HTF bar: keep exact calendar date at 00:00:00 UTC (never shift backward to previous day)
      return Date.UTC(year, month - 1, day, 0, 0, 0);
    }
    const hours = parseInt(ymdMatch[4], 10);
    const minutes = ymdMatch[5] ? parseInt(ymdMatch[5], 10) : 0;
    const seconds = ymdMatch[6] ? parseInt(ymdMatch[6], 10) : 0;
    if (hours === 0 && minutes === 0 && seconds === 0) {
      // Midnight timestamp (e.g. "2024-03-18 00:00:00"): treat as date-only HTF bar (no -5:30 day shift)
      return Date.UTC(year, month - 1, day, 0, 0, 0);
    }
    return Date.UTC(year, month - 1, day, hours - 5, minutes - 30, seconds);
  }

  // 3. Fallback standard Date.parse
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Normalizes raw market bars into clean, zero-OHL safeguarded,
 * deduplicated, and chronologically ascending bars.
 */
export function normalizeRawMarketBars(rawBars: RawMarketBar[]): RawMarketBar[] {
  if (!rawBars || rawBars.length === 0) return [];

  const parsedBars: (RawMarketBar & { epochMs: number })[] = [];

  for (let i = 0; i < rawBars.length; i++) {
    const b = rawBars[i];
    if (!b || typeof b !== "object") continue;
    // Defensive bullion exclusion even if formatter is invoked directly (P1-9)
    if (b.symbol && isBullionOrExcluded(b.symbol)) continue;
    const epochMs = parseDateToEpochMs(b.timestamp);
    if (epochMs <= 0) continue;

    let open = Number(b.open);
    let high = Number(b.high);
    let low = Number(b.low);
    const close = Number(b.close);
    const rawVolume = Number(b.volume);
    const volume = Number.isFinite(rawVolume) && rawVolume > 0 ? rawVolume : 0;

    if (!Number.isFinite(close) || close <= 0) continue;

    // Zero-OHL normalization & positive inverted high < low envelope clamping (P1-9)
    if (!Number.isFinite(open) || open <= 0) open = close;
    if (!Number.isFinite(high) || high <= 0) high = Math.max(open, close);
    if (!Number.isFinite(low) || low <= 0) low = Math.min(open, close);
    high = Math.max(high, open, close);
    low = Math.min(low, open, close);

    parsedBars.push({
      ...b,
      open,
      high,
      low,
      close,
      volume,
      epochMs,
    });
  }

  // Deduplicate overlapping timestamps with last-write-wins (preserves latest live candle update)
  const dedupMap = new Map<number, RawMarketBar & { epochMs: number }>();
  for (const bar of parsedBars) {
    dedupMap.set(bar.epochMs, bar);
  }

  // Sort strictly ascending by epoch timestamp
  return Array.from(dedupMap.values()).sort((a, b) => a.epochMs - b.epochMs);
}

/**
 * Formats normalized raw market bars into K&E 8x8 CandleData with
 * Natural Calendar Time discrete column coordinates.
 */
export function formatBarsForDisplay(
  bars: RawMarketBar[],
  timeframe: DisplayTimeframe = "1D",
  columnSpacing: number = 2
): CandleData[] {
  if (!bars || bars.length === 0) return [];

  const normalized = normalizeRawMarketBars(bars);
  if (normalized.length === 0) return [];

  const anchorTime = parseDateToEpochMs(normalized[0].timestamp);
  const hasValidAnchor = anchorTime > 0;
  // Project HTF calendar boundaries in IST wall-clock (matches TimeframeAggregator — P1-9)
  const anchorDate = hasValidAnchor ? new Date(anchorTime + IST_OFFSET_MS) : null;

  const getIsoMondayMs = (epochMs: number): number => {
    const d = new Date(epochMs + IST_OFFSET_MS);
    const dayNum = d.getUTCDay() || 7; // Mon=1 .. Sun=7
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - (dayNum - 1));
  };
  const anchorMondayMs = hasValidAnchor ? getIsoMondayMs(anchorTime) : 0;

  const tfMinutes = getTimeframeMinutes(timeframe) ?? 1440;
  const isIntraday = tfMinutes < 1440;
  const intervalMs = 86400000; // 1 Day natural calendar interval for 1D HTF

  const rawCandles: CandleData[] = normalized.map((bar, idx) => {
    let gridCol = idx * columnSpacing;

    if (isIntraday) {
      // Intraday session-compressed columns (eliminates 1,065-col overnight / 3,945-col weekend empty voids)
      gridCol = idx;
    } else if (hasValidAnchor && anchorDate) {
      const barTime = parseDateToEpochMs(bar.timestamp);
      if (barTime > 0) {
        if (timeframe === "1M") {
          // Exact IST calendar month offset: guarantees every month gets its own unique column (P1-9)
          const barDate = new Date(barTime + IST_OFFSET_MS);
          const monthOffset =
            (barDate.getUTCFullYear() - anchorDate.getUTCFullYear()) * 12 +
            (barDate.getUTCMonth() - anchorDate.getUTCMonth());
          gridCol = Math.max(0, monthOffset);
        } else if (timeframe === "1W") {
          // Exact IST ISO-week Monday offset: guarantees partial latest week never collides with prior week (P1-9)
          const weekOffset = Math.round((getIsoMondayMs(barTime) - anchorMondayMs) / (7 * 86400000));
          gridCol = Math.max(0, weekOffset);
        } else {
          const offset = Math.round((barTime - anchorTime) / intervalMs);
          gridCol = Math.max(0, offset);
        }
      }
    }

    const timeStr =
      typeof bar.timestamp === "string"
        ? bar.timestamp
        : formatNumericEpochAsIst(bar.timestamp, isIntraday);

    const safeExactLow =
      typeof bar.exactLowestPrice === "number" && Number.isFinite(bar.exactLowestPrice) && bar.exactLowestPrice > 0
        ? bar.exactLowestPrice
        : bar.low;
    const safeExactHigh =
      typeof bar.exactHighestPrice === "number" && Number.isFinite(bar.exactHighestPrice) && bar.exactHighestPrice > 0
        ? bar.exactHighestPrice
        : bar.high;

    return {
      id: `disp-c-${idx}`,
      timestamp: timeStr,
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
      volume: bar.volume || 0,
      gridCol,
      exactLowestDate: bar.exactLowestDate || timeStr,
      exactLowestPrice: safeExactLow,
      exactHighestDate: bar.exactHighestDate || timeStr,
      exactHighestPrice: safeExactHigh,
      underlyingBarsCount: bar.underlyingBarsCount ?? 1,
    };
  });

  return rawCandles;
}

/**
 * Extracts Gann Swing Indicator Points adapted to the active timeframe
 * and locks them to discrete K&E grid coordinates.
 * Achieves 100% mathematical parity with autoscale-v2 swing detection.
 */
export function extractDisplaySwings(
  candles: CandleData[],
  basePrice: number,
  pricePerGridUnit: number = 25.0,
  timeframe: DisplayTimeframe = "1D",
  symbol?: string
): SwingPoint[] {
  if (!candles || candles.length < 2) return [];

  const safePPU = Math.max(
    0.0001,
    Number.isFinite(pricePerGridUnit) && pricePerGridUnit > 0 ? pricePerGridUnit : 25.0
  );
  const safeBase = Number.isFinite(basePrice) ? basePrice : 0;

  // 1. Try fractal Gann swing detection with exact mathematical parity to autoscale-v2 (including MCX 870m sessions — P2-4)
  const sessionMins = symbol ? getSessionMinutesForSymbol(symbol) : 375;
  const gannNodes = detectGannSwings(candles, timeframe, sessionMins);
  if (gannNodes && gannNodes.length > 0) {
    let lastConfirmedHigh = -Infinity;
    let lastConfirmedLow = Infinity;
    let hCount = 0;
    let lCount = 0;

    return gannNodes.map((node, idx) => {
      let label = "";

      if (node.type === "HH") {
        hCount++;
        if (Number.isFinite(lastConfirmedHigh) && lastConfirmedHigh > 0) {
          const isHigher = node.price >= lastConfirmedHigh;
          label = `${isHigher ? "HH" : "LH"}${hCount}`;
        } else {
          label = `H${hCount}`;
        }
        lastConfirmedHigh = node.price;
      } else {
        lCount++;
        if (Number.isFinite(lastConfirmedLow) && lastConfirmedLow < Infinity) {
          const isHigher = node.price >= lastConfirmedLow;
          label = `${isHigher ? "HL" : "LL"}${lCount}`;
        } else {
          label = `L${lCount}`;
        }
        lastConfirmedLow = node.price;
      }

      return {
        id: `disp-sw-${node.type.toLowerCase()}-${idx + 1}`,
        timeStr: node.date,
        price: node.price,
        gridCol: node.col,
        gridRow: Math.round((node.price - safeBase) / safePPU),
        type: node.type === "HH" ? "SWING_HIGH" : "SWING_LOW",
        label,
      };
    });
  }

  // 2. Fallback to 2-Bar Swing Indicator for very short datasets
  const swings: SwingPoint[] = [];
  let isUpTrend: boolean | null = null;
  let extremeBar = candles[0];
  let fallbackLastHigh = -Infinity;
  let fallbackLastLow = Infinity;
  let fbHighCount = 0;
  let fbLowCount = 0;

  for (let i = 1; i < candles.length; i++) {
    const prev = candles[i - 1];
    const curr = candles[i];
    if (
      !prev ||
      !curr ||
      !Number.isFinite(prev.high) ||
      !Number.isFinite(prev.low) ||
      prev.high <= 0 ||
      prev.low <= 0 ||
      !Number.isFinite(curr.high) ||
      !Number.isFinite(curr.low) ||
      curr.high <= 0 ||
      curr.low <= 0
    ) {
      continue;
    }

    if (isUpTrend === null) {
      if (curr.high > prev.high) {
        isUpTrend = true;
        extremeBar = curr;
      } else if (curr.low < prev.low) {
        isUpTrend = false;
        extremeBar = curr;
      }
      continue;
    }

    if (isUpTrend) {
      if (curr.high > extremeBar.high) {
        extremeBar = curr;
      }
      // 2-Bar Down Reversal
      if (curr.low < prev.low && i >= 2 && Number.isFinite(candles[i - 2]?.low) && prev.low < candles[i - 2].low) {
        fbHighCount++;
        const row = Math.round((extremeBar.high - safeBase) / safePPU);
        const isHigher = Number.isFinite(fallbackLastHigh) && fallbackLastHigh > 0
          ? extremeBar.high >= fallbackLastHigh
          : true;
        swings.push({
          id: `disp-sw-high-${swings.length + 1}`,
          timeStr: extremeBar.timestamp,
          price: extremeBar.high,
          gridCol: extremeBar.gridCol,
          gridRow: row,
          type: "SWING_HIGH",
          label: `${isHigher ? "HH" : "LH"}${fbHighCount}`,
        });
        fallbackLastHigh = extremeBar.high;
        isUpTrend = false;
        extremeBar = curr;
      }
    } else {
      if (curr.low < extremeBar.low) {
        extremeBar = curr;
      }
      // 2-Bar Up Reversal
      if (curr.high > prev.high && i >= 2 && Number.isFinite(candles[i - 2]?.high) && prev.high > candles[i - 2].high) {
        fbLowCount++;
        const row = Math.round((extremeBar.low - safeBase) / safePPU);
        const isHigher = Number.isFinite(fallbackLastLow) && fallbackLastLow < Infinity
          ? extremeBar.low >= fallbackLastLow
          : false;
        swings.push({
          id: `disp-sw-low-${swings.length + 1}`,
          timeStr: extremeBar.timestamp,
          price: extremeBar.low,
          gridCol: extremeBar.gridCol,
          gridRow: row,
          type: "SWING_LOW",
          label: `${isHigher ? "HL" : "LL"}${fbLowCount}`,
        });
        fallbackLastLow = extremeBar.low;
        isUpTrend = true;
        extremeBar = curr;
      }
    }
  }

  return swings;
}
