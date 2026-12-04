/**
 * W.D. Gann Drafting Desk — Timeframe Aggregator
 * Module: src/modules/data-display/TimeframeAggregator.ts
 *
 * Implements hierarchical multi-timeframe aggregation:
 * - Daily (1D)
 * - Weekly (1W): ISO calendar week aggregation (Open of Mon, High/Low extremes, Close of Fri).
 * - Monthly (1M): Calendar month aggregation.
 * - Intraday Multi-Period Grouping (60m, 15m, 5m).
 */

import { RawMarketBar, DisplayTimeframe } from "./DisplayTypes";
import { parseDateToEpochMs } from "./DisplaySeriesFormatter";

/**
 * Returns an ISO week key string (e.g. "2024-W12") for a given Date.
 */
function getIsoWeekKey(d: Date): string {
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

const TIMEFRAME_MINUTES: Record<DisplayTimeframe, number> = {
  "1m": 1,
  "5m": 5,
  "15m": 15,
  "60m": 60,
  "1D": 1440,
  "1W": 10080,
  "1M": 43200,
};

/**
 * Detects the native granularity (in minutes) of raw bars so coarser data (e.g., 1D)
 * can NEVER leak into finer intraday timeframes (60m, 15m, 5m, 1m).
 */
export function detectSourceGranularityMinutes(bars: RawMarketBar[]): number {
  if (!bars || bars.length === 0) return 1440;

  let hasIntradayClock = false;
  const sampleLimit = Math.min(bars.length, 250);
  const diffs: number[] = [];
  let prevMs = 0;

  for (let i = 0; i < sampleLimit; i++) {
    const ts = bars[i].timestamp;
    if (typeof ts === "string" && /\d{2}:\d{2}/.test(ts) && !/00:00(:00)?$/.test(ts.trim())) {
      hasIntradayClock = true;
    }
    const ms = parseDateToEpochMs(ts);
    if (ms > 0) {
      const d = new Date(ms);
      if (d.getUTCHours() !== 0 || d.getUTCMinutes() !== 0) {
        hasIntradayClock = true;
      }
      if (prevMs > 0 && ms > prevMs) {
        const diffMin = Math.round((ms - prevMs) / 60000);
        if (diffMin > 0) diffs.push(diffMin);
      }
      prevMs = ms;
    }
  }

  if (!hasIntradayClock) {
    return 1440; // Strictly date-only / midnight daily (or higher) bars
  }

  if (diffs.length === 0) return 1440;
  diffs.sort((a, b) => a - b);
  // Use lower-quartile spacing (ignores overnight/weekend gaps cleanly)
  const q1 = diffs[Math.floor(diffs.length * 0.25)];
  return q1 || 1440;
}

/**
 * Aggregates a series of daily or intraday raw bars into higher timeframe bars.
 * Strictly blocks downward leakage (e.g., 1D bars requesting 15m returns []).
 */
export function aggregateMarketBars(
  bars: RawMarketBar[],
  targetTimeframe: DisplayTimeframe
): RawMarketBar[] {
  if (!bars || bars.length === 0) return [];

  const targetMinutes = TIMEFRAME_MINUTES[targetTimeframe] ?? 1440;
  if (targetMinutes < 1440) {
    const sourceMinutes = detectSourceGranularityMinutes(bars);
    // Reject coarser bars leaking into a finer intraday timeframe
    if (sourceMinutes > targetMinutes) {
      return [];
    }
  }

  if (targetTimeframe === "1D") return bars;

  const groups = new Map<string, RawMarketBar[]>();

  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];
    const epochMs = parseDateToEpochMs(bar.timestamp);
    if (epochMs <= 0) continue;

    const d = new Date(epochMs);
    let groupKey = "";

    if (targetTimeframe === "1W") {
      groupKey = getIsoWeekKey(d);
    } else if (targetTimeframe === "1M") {
      groupKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    } else if (targetTimeframe === "60m") {
      const bucketMs = Math.floor(epochMs / 3600000) * 3600000;
      groupKey = String(bucketMs);
    } else if (targetTimeframe === "15m") {
      const bucketMs = Math.floor(epochMs / 900000) * 900000;
      groupKey = String(bucketMs);
    } else if (targetTimeframe === "5m") {
      const bucketMs = Math.floor(epochMs / 300000) * 300000;
      groupKey = String(bucketMs);
    } else if (targetTimeframe === "1m") {
      const bucketMs = Math.floor(epochMs / 60000) * 60000;
      groupKey = String(bucketMs);
    } else {
      groupKey = String(epochMs);
    }

    if (!groups.has(groupKey)) {
      groups.set(groupKey, []);
    }
    groups.get(groupKey)!.push(bar);
  }

  const aggregatedBars: RawMarketBar[] = [];

  for (const [, groupBars] of groups.entries()) {
    if (groupBars.length === 0) continue;

    const first = groupBars[0];
    const last = groupBars[groupBars.length - 1];

    let high = -Infinity;
    let low = Infinity;
    let volumeSum = 0;
    let firstValidOpen: number | null = null;
    let lastValidClose: number | null = null;
    let lowestBar = first;
    let highestBar = first;

    for (let j = 0; j < groupBars.length; j++) {
      const b = groupBars[j];
      if (!Number.isFinite(b.close) || b.close <= 0) continue;
      const bOpen = Number.isFinite(b.open) && b.open > 0 ? b.open : b.close;
      const bHigh = Math.max(bOpen, b.close, Number.isFinite(b.high) && b.high > 0 ? b.high : b.close);
      const bLow = Math.min(bOpen, b.close, Number.isFinite(b.low) && b.low > 0 ? b.low : b.close);

      if (firstValidOpen === null) firstValidOpen = bOpen;
      lastValidClose = b.close;

      if (bHigh > high) {
        high = bHigh;
        highestBar = b;
      }
      if (bLow < low) {
        low = bLow;
        lowestBar = b;
      }
      const bVol = b.volume ?? 0;
      volumeSum += Number.isFinite(bVol) && bVol > 0 ? bVol : 0;
    }

    if (lastValidClose === null || firstValidOpen === null) continue;

    const lowestDateStr = typeof lowestBar.timestamp === "string"
      ? lowestBar.timestamp
      : new Date(lowestBar.timestamp).toISOString().slice(0, 10);
    const highestDateStr = typeof highestBar.timestamp === "string"
      ? highestBar.timestamp
      : new Date(highestBar.timestamp).toISOString().slice(0, 10);

    aggregatedBars.push({
      timestamp: last.timestamp,
      open: firstValidOpen,
      high: Number.isFinite(high) ? high : firstValidOpen,
      low: Number.isFinite(low) ? low : firstValidOpen,
      close: lastValidClose,
      volume: volumeSum,
      symbol: first.symbol,
      exchange: first.exchange,
      exactLowestDate: lowestDateStr,
      exactLowestPrice: Number.isFinite(low) ? low : firstValidOpen,
      exactHighestDate: highestDateStr,
      exactHighestPrice: Number.isFinite(high) ? high : firstValidOpen,
      underlyingBarsCount: groupBars.length,
    });
  }

  return aggregatedBars;
}
