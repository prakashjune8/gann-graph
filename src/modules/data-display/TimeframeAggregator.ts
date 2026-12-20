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
import { getTimeframeMinutes, normalizeTimeframe } from "../../utils/indianInstrumentFilter";

const IST_OFFSET_MS = 330 * 60_000;

/**
 * Formats a UTC epoch timestamp as an IST string ("YYYY-MM-DD HH:MM:00" or "YYYY-MM-DD").
 */
function formatIstTimestamp(utcEpochMs: number, includeTime: boolean): string {
  const d = new Date(utcEpochMs + IST_OFFSET_MS);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  if (!includeTime) return `${yyyy}-${mm}-${dd}`;
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mi = String(d.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:00`;
}

/**
 * Returns an ISO week key string (e.g. "2024-W12") for a given UTC-projected Date.
 */
function getIsoWeekKey(d: Date): string {
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

/**
 * Detects the native granularity (in minutes) of raw bars so coarser data (e.g., 1D)
 * can NEVER leak into finer intraday timeframes (60m, 15m, 10m, 8m, 6m, 5m, 4m, 2m, 1m, custom).
 * Handles both ascending and reverse-chronological inputs deterministically.
 */
export function detectSourceGranularityMinutes(bars: RawMarketBar[]): number {
  if (!bars || bars.length === 0) return 1440;

  let hasIntradayClock = false;
  const sampleLimit = Math.min(bars.length, 250);
  const sampleMs: number[] = [];

  for (let i = 0; i < sampleLimit; i++) {
    const ts = bars[i].timestamp;
    if (typeof ts === "string" && /\d{1,2}:\d{2}/.test(ts) && !/00:00(:00)?$/.test(ts.trim())) {
      hasIntradayClock = true;
    }
    const ms = parseDateToEpochMs(ts);
    if (ms > 0) {
      if (ms % 86400000 !== 0) {
        hasIntradayClock = true;
      }
      sampleMs.push(ms);
    }
  }

  if (!hasIntradayClock) {
    return 1440; // Strictly date-only / midnight daily (or higher) bars
  }

  // Single-bar intraday dataset keeps intraday granularity (1m) instead of being dropped as 1440m (P1-8)
  if (sampleMs.length < 2) return 1;
  sampleMs.sort((a, b) => a - b);

  const diffs: number[] = [];
  for (let i = 1; i < sampleMs.length; i++) {
    const diffMin = Math.round(Math.abs(sampleMs[i] - sampleMs[i - 1]) / 60000);
    if (diffMin > 0) diffs.push(diffMin);
  }

  if (diffs.length === 0) return 1440;
  diffs.sort((a, b) => a - b);
  // Use lower-quartile spacing (ignores overnight/weekend gaps cleanly)
  const q1 = diffs[Math.floor(diffs.length * 0.25)];
  return q1 || 1440;
}

/**
 * Aggregates a series of daily or intraday raw bars into higher timeframe bars.
 * - Strictly blocks downward leakage (e.g., 1D bars requesting 15m returns []).
 * - Aligns intraday buckets to NSE/BSE 09:15 IST (or MCX 09:00 IST) session open.
 * - Sorts ascending before grouping so Open/Close are always chronological.
 */
export function aggregateMarketBars(
  bars: RawMarketBar[],
  targetTimeframe: DisplayTimeframe
): RawMarketBar[] {
  if (!bars || bars.length === 0) return [];

  const canonicalTf = (normalizeTimeframe(targetTimeframe) || targetTimeframe) as DisplayTimeframe;
  const targetMinutes = getTimeframeMinutes(canonicalTf) ?? 1440;
  const sourceMinutes = detectSourceGranularityMinutes(bars);

  if (targetMinutes < 1440) {
    // Reject coarser bars or non-divisible granularities leaking into an intraday timeframe (P1-8)
    if (sourceMinutes > targetMinutes || targetMinutes % sourceMinutes !== 0) {
      return [];
    }
  }

  // Only short-circuit 1D when source is already daily-or-coarser; aggregate intraday bars into 1D by IST day
  if (canonicalTf === "1D" && sourceMinutes >= 1440) {
    return bars;
  }

  // Sort chronologically ascending before grouping so first/last open/close are exact
  const withEpoch: { bar: RawMarketBar; epochMs: number }[] = [];
  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];
    const epochMs = parseDateToEpochMs(bar.timestamp);
    if (epochMs > 0) {
      withEpoch.push({ bar, epochMs });
    }
  }
  if (withEpoch.length === 0) return [];
  withEpoch.sort((a, b) => a.epochMs - b.epochMs);

  const isIntradayTarget = targetMinutes < 1440;
  const groups = new Map<string, { bucketUtcMs: number; bars: RawMarketBar[] }>();

  for (let i = 0; i < withEpoch.length; i++) {
    const { bar, epochMs } = withEpoch[i];
    // Shift to IST wall-clock Date (safe for date-only UTC midnight too: 00:00 UTC + 5:30 = 05:30 same day)
    const istDate = new Date(epochMs + IST_OFFSET_MS);
    let groupKey = "";
    let bucketUtcMs = epochMs;

    if (canonicalTf === "1W") {
      groupKey = getIsoWeekKey(istDate);
    } else if (canonicalTf === "1M") {
      groupKey = `${istDate.getUTCFullYear()}-${String(istDate.getUTCMonth() + 1).padStart(2, "0")}`;
    } else if (canonicalTf === "1D") {
      groupKey = `${istDate.getUTCFullYear()}-${String(istDate.getUTCMonth() + 1).padStart(2, "0")}-${String(
        istDate.getUTCDate()
      ).padStart(2, "0")}`;
    } else if (isIntradayTarget) {
      // Align intraday buckets to Indian exchange session open:
      // MCX opens at 09:00 IST (540m); NSE/BSE opens at 09:15 IST (555m).
      // Detect MCX via bar.exchange OR MCX commodity symbol prefix (P1-8).
      const isMcx =
        (bar.exchange || "").toUpperCase().includes("MCX") ||
        /^(CRUDEOIL|CRUDE\s*OIL|NATURALGAS|NATURAL\s*GAS|NATGASMINI|COPPER|ZINC|ALUMINIUM|ALUMINUM|ALUMINI|LEAD|NICKEL)/i.test(
          (bar.symbol || "").trim()
        );
      const sessionOpenMin = isMcx ? 540 : 555;
      const istDayStartMs = Date.UTC(
        istDate.getUTCFullYear(),
        istDate.getUTCMonth(),
        istDate.getUTCDate(),
        0,
        0,
        0
      );
      const minutesFromMidnight = istDate.getUTCHours() * 60 + istDate.getUTCMinutes();
      const relMin = minutesFromMidnight - sessionOpenMin;
      const bucketIdx = Math.floor(relMin / targetMinutes);
      // Clamp >= 0 so pre-session / post-midnight bars never wrap backward into prior day (P1-8)
      const bucketStartMin = Math.max(0, sessionOpenMin + bucketIdx * targetMinutes);
      const bucketStartIstMs = istDayStartMs + bucketStartMin * 60_000;
      bucketUtcMs = bucketStartIstMs - IST_OFFSET_MS;
      groupKey = String(bucketUtcMs);
    } else {
      groupKey = String(epochMs);
    }

    let bucket = groups.get(groupKey);
    if (!bucket) {
      bucket = { bucketUtcMs, bars: [] };
      groups.set(groupKey, bucket);
    }
    bucket.bars.push(bar);
  }

  const aggregatedBars: RawMarketBar[] = [];

  for (const [, bucket] of groups.entries()) {
    const groupBars = bucket.bars;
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
      : formatIstTimestamp(lowestBar.timestamp, isIntradayTarget);
    const highestDateStr = typeof highestBar.timestamp === "string"
      ? highestBar.timestamp
      : formatIstTimestamp(highestBar.timestamp, isIntradayTarget);

    // Intraday bars receive canonical bucket-open IST timestamps; 1D aggregated from intraday receives YYYY-MM-DD
    const barTimestamp = isIntradayTarget
      ? formatIstTimestamp(bucket.bucketUtcMs, true)
      : canonicalTf === "1D"
      ? formatIstTimestamp(bucket.bucketUtcMs, false)
      : last.timestamp;

    aggregatedBars.push({
      timestamp: barTimestamp,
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
