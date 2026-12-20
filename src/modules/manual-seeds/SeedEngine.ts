import { CandleData, CustomSeedPoint, ManualSeedPoint } from "../../types/gann";
import {
  SEED_COLOR_HIGH,
  SEED_COLOR_LOW,
  SEED_SYMBOL_OPTIONS,
  SeedLane,
  SeedPolarity,
  SeedSymbol,
  SeedTier,
  TieredSeed,
} from "./SeedTypes";

/**
 * Strict bullion exclusion regex — catches plain names, MCX futures (GOLD26DEC, SILVER26MAR),
 * prefixed symbols (MCX_GOLD), ETFs (GOLDBEES, SILVERBEES), and FX pairs (XAUUSD, XAGUSD).
 */
export const BULLION_BLOCKLIST_RE =
  /(GOLD(?:M|MINI|GUINEA|PETAL|TEN|BEES)?|SILVER(?:M|MIC|MINI|BEES)?|BULLION|BULLDEX|MCXBULLDEX|PLATINUM|PALLADIUM|XAU(?:USD|INR|FUT|[0-9])?|XAG(?:USD|INR|FUT|[0-9])?|XPT(?:USD|INR|FUT|[0-9])?|XPD(?:USD|INR|FUT|[0-9])?)/i;

const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const candleMsCache = new WeakMap<readonly CandleData[], number[]>();

export function clampQ1(v: number): number {
  return Number.isFinite(v) ? Math.max(0, v) : 0;
}

export function isAllowedIndianInstrument(symbol: string): boolean {
  const s = (symbol || "").trim();
  if (!s) return false;
  return !BULLION_BLOCKLIST_RE.test(s);
}

/**
 * Preserves exact case for "1m" (1-minute intraday) vs "1M" (Monthly HTF)
 * so 1m never collides with Monthly 1M.
 */
export function normalizeTimeframeKey(tf: string): string {
  const raw = (tf || "1D").trim();
  if (raw === "1m") return "1m";
  const up = raw.toUpperCase();
  if (raw === "1M" || up === "1 MONTH" || up === "MONTHLY" || raw === "M") return "1M";
  if (up === "1W" || up === "1 WEEK" || up === "WEEKLY" || up === "W") return "1W";
  if (up === "1D" || up === "1 DAY" || up === "DAILY" || up === "D") return "1D";
  if (up === "1H" || up === "60M" || up === "HOURLY") return "1H";
  const minMatch = raw.match(/^(\d+)\s*(?:m|min|mins|M)$/i);
  if (minMatch && !(raw.endsWith("M") && parseInt(minMatch[1], 10) === 1)) {
    const mins = parseInt(minMatch[1], 10);
    if (Number.isFinite(mins) && mins >= 1 && mins < 1440) {
      if (mins % 60 === 0) return `${mins / 60}H`;
      return `${mins}m`;
    }
  }
  const hrMatch = raw.match(/^(\d+)\s*(?:h|hr|hrs)$/i);
  if (hrMatch) {
    const hrs = parseInt(hrMatch[1], 10);
    if (Number.isFinite(hrs) && hrs >= 1 && hrs < 24) {
      return `${hrs}H`;
    }
  }
  return raw;
}

const SEED_NAME_CTRL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\uFEFF]+/g;

export function sanitizeSeedName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(SEED_NAME_CTRL_RE, "").replace(/\s+/g, " ").trim().slice(0, 48);
}

export function isHTFTimeframe(tf: string): boolean {
  const norm = normalizeTimeframeKey(tf);
  return norm === "1M" || norm === "1W" || norm === "1D";
}

export function getTierLane(tier: SeedTier): SeedLane {
  return tier === "INTRADAY" ? "INTRADAY" : "HTF";
}

export function getFixedSeedColor(polarity: SeedPolarity): typeof SEED_COLOR_HIGH | typeof SEED_COLOR_LOW {
  return polarity === "HIGH" ? SEED_COLOR_HIGH : SEED_COLOR_LOW;
}

export function getDefaultSeedSymbol(tier: SeedTier, polarity: SeedPolarity): SeedSymbol {
  if (tier === "HISTORIC") return polarity === "HIGH" ? "▲" : "▼";
  if (tier === "INTERMEDIATE") return "◆";
  return "●";
}

export function getTierDisplayName(tier: SeedTier): string {
  if (tier === "HISTORIC") return "Historic";
  if (tier === "INTERMEDIATE") return "Intermediate";
  return "Intraday";
}

export function formatSeedDateLabel(raw: string): string {
  const clean = (raw || "").trim();
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s]+(\d{2}:\d{2}))?/);
  if (!m) return clean || "Origin";
  const mm = parseInt(m[2], 10);
  const dd = parseInt(m[3], 10);
  if (mm >= 1 && mm <= 12) {
    const base = `${String(dd).padStart(2, "0")} ${MONTH_ABBR[mm - 1]} '${m[1].slice(2)}`;
    return m[4] ? `${base} ${m[4]}` : base;
  }
  return clean;
}

/**
 * Parses YYYY-MM-DD or YYYY-MM-DD HH:MM(:SS) into DST-free UTC wall-clock epoch ms
 * so IST naive timestamps never suffer local-timezone DST shifts (P1-5).
 */
export function parseWallClockMs(ts: string): number {
  const m = (ts || "")
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return NaN;
  return Date.UTC(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    m[4] ? Number(m[4]) : 0,
    m[5] ? Number(m[5]) : 0,
    m[6] ? Number(m[6]) : 0
  );
}

function getCandleMsArray(candles: readonly CandleData[]): number[] {
  let arr = candleMsCache.get(candles);
  if (!arr) {
    arr = candles.map((c) => parseWallClockMs(c.timestamp));
    candleMsCache.set(candles, arr);
  }
  return arr;
}

/**
 * Dynamic per-seed timeframe visibility resolution with strict HTF vs INTRADAY lane isolation (P0-1).
 * HTF (HISTORIC/INTERMEDIATE) seeds NEVER appear on INTRADAY charts, and INTRADAY seeds NEVER appear on 1M/1W/1D.
 */
export function isSeedVisibleOnTimeframe(seed: TieredSeed, currentTf: string): boolean {
  const tf = normalizeTimeframeKey(currentTf);
  const targetLane: SeedLane = isHTFTimeframe(tf) ? "HTF" : "INTRADAY";
  const seedLane: SeedLane = getTierLane(seed.tier);
  if (seedLane !== targetLane) return false;

  if (seed.showOnAllTimeframes) return true;
  if (seed.visibilityByTimeframe && tf in seed.visibilityByTimeframe) {
    return Boolean(seed.visibilityByTimeframe[tf]);
  }
  if (seed.tier === "HISTORIC") {
    return tf === "1M" || tf === "1W" || tf === "1D";
  }
  if (seed.tier === "INTERMEDIATE") {
    return tf === "1W" || tf === "1D";
  }
  return true;
}

/**
 * Strictly sanitizes and clamps any TieredSeed to Quadrant I (+x >= 0, +y >= 0)
 * and strips any cross-lane visibilityByTimeframe keys (P0-1, P1-11).
 */
export function sanitizeTieredSeed(
  raw: Partial<TieredSeed> & Pick<TieredSeed, "tier" | "polarity" | "price" | "gridCol">
): TieredSeed {
  const tier: SeedTier =
    raw.tier === "HISTORIC" || raw.tier === "INTERMEDIATE" || raw.tier === "INTRADAY"
      ? raw.tier
      : "HISTORIC";
  const lane = getTierLane(tier);
  const polarity: SeedPolarity = raw.polarity === "HIGH" ? "HIGH" : "LOW";
  const symbol: SeedSymbol =
    raw.symbol && (SEED_SYMBOL_OPTIONS as readonly string[]).includes(raw.symbol)
      ? raw.symbol
      : getDefaultSeedSymbol(tier, polarity);

  const cleanVis: Record<string, boolean> = {};
  if (raw.visibilityByTimeframe && typeof raw.visibilityByTimeframe === "object") {
    for (const [k, v] of Object.entries(raw.visibilityByTimeframe)) {
      if (typeof k === "string" && k.trim()) {
        const normKey = normalizeTimeframeKey(k);
        const keyLane: SeedLane = isHTFTimeframe(normKey) ? "HTF" : "INTRADAY";
        if (keyLane === lane) {
          cleanVis[normKey] = Boolean(v);
        }
      }
    }
  }

  return {
    id: raw.id || `tseed-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tier,
    polarity,
    lane,
    name: sanitizeSeedName(raw.name),
    symbol,
    color: getFixedSeedColor(polarity),
    date: typeof raw.date === "string" ? raw.date.trim() : "",
    gridCol: Math.round(clampQ1(raw.gridCol)),
    price: Math.round(clampQ1(raw.price) * 10000) / 10000,
    sourceTimeframe: normalizeTimeframeKey(
      raw.sourceTimeframe || (tier === "HISTORIC" ? "1M" : tier === "INTERMEDIATE" ? "1W" : "1H")
    ),
    resolvedTimeframe: tier === "INTRADAY" ? "1m" : "1D",
    originSymbol: (raw.originSymbol || "NIFTY 50").trim().toUpperCase(),
    active: raw.active !== false,
    visibilityByTimeframe: cleanVis,
    showOnAllTimeframes: Boolean(raw.showOnAllTimeframes),
    createdAt: Number.isFinite(raw.createdAt) ? (raw.createdAt as number) : Date.now(),
  };
}

export function sanitizeTieredSeedsList(list: TieredSeed[] | null | undefined): TieredSeed[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      (s) =>
        s &&
        Number.isFinite(s.price) &&
        Number.isFinite(s.gridCol) &&
        isAllowedIndianInstrument(s.originSymbol || "NIFTY 50")
    )
    .map((s) => sanitizeTieredSeed(s));
}

/**
 * Projects ONLY Active tiered seeds into the read-only anchor fields
 * (`lowestSeed`, `highestSeed`, `customSeeds`) consumed by non-seed modules.
 */
export function deriveLegacyAnchorsFromTieredSeeds(seeds: readonly TieredSeed[]): {
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  customSeeds: CustomSeedPoint[];
} {
  const activeSeeds = seeds.filter((s) => s.active);
  if (activeSeeds.length === 0) {
    return { lowestSeed: null, highestSeed: null, customSeeds: [] };
  }

  // Keep legacy anchor fields strictly HTF-only so INTRADAY seeds never leak into HTF anchor slots (P1-4)
  const htfActive = activeSeeds.filter((s) => getTierLane(s.tier) === "HTF");
  const htfLows = htfActive.filter((s) => s.polarity === "LOW");
  const primaryLow =
    htfLows.length > 0
      ? htfLows.reduce((best, cur) => (cur.price < best.price ? cur : best), htfLows[0])
      : null;

  const htfHighs = htfActive.filter((s) => s.polarity === "HIGH");
  const primaryHigh =
    htfHighs.length > 0
      ? htfHighs.reduce((best, cur) => (cur.price > best.price ? cur : best), htfHighs[0])
      : null;

  const lowestSeed: ManualSeedPoint | null = primaryLow
    ? {
        date: primaryLow.date,
        gridCol: primaryLow.gridCol,
        price: primaryLow.price,
        exactTimeframe: primaryLow.resolvedTimeframe,
      }
    : null;

  const highestSeed: ManualSeedPoint | null = primaryHigh
    ? {
        date: primaryHigh.date,
        gridCol: primaryHigh.gridCol,
        price: primaryHigh.price,
        exactTimeframe: primaryHigh.resolvedTimeframe,
      }
    : null;

  const customSeeds: CustomSeedPoint[] = htfActive
    .filter((s) => s.id !== primaryLow?.id && s.id !== primaryHigh?.id)
    .map((s) => ({
      id: s.id,
      type: s.polarity === "HIGH" ? "HIGHER_HIGH" : "LOWER_LOW",
      label: s.name || `${getTierDisplayName(s.tier)} ${s.polarity}`,
      date: s.date,
      gridCol: s.gridCol,
      price: s.price,
      exactTimeframe: s.resolvedTimeframe,
      locked: true,
    }));

  return { lowestSeed, highestSeed, customSeeds };
}

/**
 * O(log N) binary search for nearest candle to a discrete Quadrant I grid column.
 */
export function findNearestCandleByCol(
  candles: readonly CandleData[],
  targetCol: number
): { candle: CandleData | null; colDiff: number } {
  if (candles.length === 0) return { candle: null, colDiff: Infinity };
  const safeTarget = clampQ1(targetCol);
  let lo = 0;
  let hi = candles.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].gridCol < safeTarget) lo = mid + 1;
    else hi = mid;
  }
  let best = candles[lo];
  let bestDiff = Math.abs(best.gridCol - safeTarget);
  if (lo > 0) {
    const prev = candles[lo - 1];
    const prevDiff = Math.abs(prev.gridCol - safeTarget);
    if (prevDiff < bestDiff) {
      best = prev;
      bestDiff = prevDiff;
    }
  }
  return { candle: best, colDiff: bestDiff };
}

/**
 * Magnetic drilldown resolution on chart click WITHOUT leaving the user's current chart.
 */
export function resolveMagneticSeedPick(params: {
  candles: readonly CandleData[];
  clickedCol: number;
  clickedPrice: number;
  tier: SeedTier;
  polarity: SeedPolarity;
  currentTimeframe: string;
}): {
  date: string;
  gridCol: number;
  price: number;
  nearCandle: CandleData | null;
} {
  const safeCol = Math.round(clampQ1(params.clickedCol));
  const safePrice = Math.round(clampQ1(params.clickedPrice) * 100) / 100;
  const { candle, colDiff } = findNearestCandleByCol(params.candles, safeCol);
  const isNear = candle !== null && colDiff <= 4;

  if (!isNear || !candle) {
    return {
      date: "",
      gridCol: safeCol,
      price: safePrice,
      nearCandle: null,
    };
  }

  const isHigh = params.polarity === "HIGH";
  if (params.tier === "HISTORIC" || params.tier === "INTERMEDIATE") {
    const exactDate = isHigh
      ? candle.exactHighestDate || candle.timestamp
      : candle.exactLowestDate || candle.timestamp;
    const rawPrice = isHigh
      ? candle.exactHighestPrice ?? candle.high
      : candle.exactLowestPrice ?? candle.low;
    return {
      date: exactDate.slice(0, 10),
      gridCol: Math.round(clampQ1(candle.gridCol)),
      price: Math.round(clampQ1(rawPrice) * 10000) / 10000,
      nearCandle: candle,
    };
  }

  const exactTs = isHigh
    ? candle.exactHighestDate || candle.timestamp
    : candle.exactLowestDate || candle.timestamp;
  const rawPrice = isHigh
    ? candle.exactHighestPrice ?? candle.high
    : candle.exactLowestPrice ?? candle.low;
  return {
    date: exactTs.trim(),
    gridCol: Math.round(clampQ1(candle.gridCol)),
    price: Math.round(clampQ1(rawPrice) * 10000) / 10000,
    nearCandle: candle,
  };
}

/**
 * Resolves a seed's horizontal column on ANY currently displayed timeframe (`1M`, `1W`, `1D`, `1H`, `15m`, `5m`, `1m`, etc.)
 * using O(log N) containing-bar binary search on cached local wall-clock timestamps.
 * Never snaps intraday seeds to the 09:15 session open via date-only prefix matching.
 */
/**
 * Resolves a seed's display column strictly within the loaded candle window,
 * returning `null` if the seed's date/timestamp lies outside the loaded range
 * or on a missing intraday session day (prevents false bar-0 / last-bar pinning — P0-2).
 */
export function resolveSeedDisplayColInRange(
  seed: TieredSeed,
  candles: readonly CandleData[],
  currentTf: string
): number | null {
  if (candles.length === 0) return null;
  if (!seed.date) {
    return Math.round(clampQ1(seed.gridCol));
  }

  const tf = normalizeTimeframeKey(currentTf);
  const htfChart = isHTFTimeframe(tf);
  const seedDateClean = seed.date.trim();
  const seedDate10 = seedDateClean.slice(0, 10);

  // 1. Exact timestamp or HTF magnetic extreme match
  if (htfChart) {
    for (const c of candles) {
      if (
        c.timestamp === seedDateClean ||
        c.timestamp.slice(0, 10) === seedDate10 ||
        c.exactLowestDate?.slice(0, 10) === seedDate10 ||
        c.exactHighestDate?.slice(0, 10) === seedDate10
      ) {
        return Math.round(clampQ1(c.gridCol));
      }
    }
    // Monthly chart fallback by YYYY-MM
    if (tf === "1M" && seedDate10.length >= 7) {
      const ym = seedDate10.slice(0, 7);
      const hit = candles.find((c) => c.timestamp.startsWith(ym));
      if (hit) return Math.round(clampQ1(hit.gridCol));
    }
  }

  // 2. O(log N) containing-bar binary search with strict window & intraday-day bounds
  const targetMs = parseWallClockMs(seedDateClean);
  if (!Number.isFinite(targetMs)) {
    return Math.round(clampQ1(seed.gridCol));
  }

  const msArr = getCandleMsArray(candles);
  const firstMs = msArr[0];
  const lastMs = msArr[msArr.length - 1];
  const barDurationMs = htfChart
    ? (tf === "1M" ? 31 : tf === "1W" ? 7 : 1) * 86400 * 1000
    : Math.max(1, parseIntradayBarMinutes(tf)) * 60 * 1000;

  if (Number.isFinite(firstMs) && targetMs < firstMs) {
    return null;
  }
  if (Number.isFinite(lastMs) && targetMs >= lastMs + barDurationMs) {
    return null;
  }

  let lo = 0;
  let hi = msArr.length - 1;
  let bestIdx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const mVal = msArr[mid];
    if (!Number.isFinite(mVal)) {
      lo = mid + 1;
      continue;
    }
    if (mVal <= targetMs) {
      bestIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (bestIdx < 0) return null;

  // On intraday charts, verify the matched candle is on the exact same session date
  if (!htfChart && candles[bestIdx].timestamp.slice(0, 10) !== seedDate10) {
    return null;
  }

  return Math.round(clampQ1(candles[bestIdx].gridCol));
}

export function resolveSeedDisplayCol(
  seed: TieredSeed,
  candles: readonly CandleData[],
  currentTf: string
): number {
  const inRange = resolveSeedDisplayColInRange(seed, candles, currentTf);
  if (inRange !== null) return inRange;
  return Math.round(clampQ1(seed.gridCol));
}

export function parseIntradayBarMinutes(tf: string): number {
  const norm = normalizeTimeframeKey(tf);
  if (isHTFTimeframe(norm)) return 0;
  if (norm === "1H") return 60;
  const m = norm.match(/^(\d+)\s*m(?:in(?:s)?)?$/i);
  if (m) return Math.max(1, parseInt(m[1], 10));
  const h = norm.match(/^(\d+)\s*h(?:r(?:s)?)?$/i);
  if (h) return Math.max(1, parseInt(h[1], 10) * 60);
  return 0;
}

function formatLocalTimestamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

/**
 * True 1m Magnetic Drilldown for Intraday Seeds:
 * Queries underlying 1m vault candles within the clicked aggregated bar's inclusive
 * [start, start + barMinutes*60s - 1s] window (zero next-bar fencepost leak),
 * rejecting Zero-OHL (<= 0) and non-finite ticks.
 */
export async function resolveExact1mTurningBarAsync(params: {
  symbol: string;
  clickedTimestamp: string;
  sourceTimeframe: string;
  polarity: SeedPolarity;
  fallbackDate: string;
  fallbackPrice: number;
  signal?: AbortSignal;
}): Promise<{ date: string; price: number; refined: boolean }> {
  const safeFallbackPrice = Math.round(clampQ1(params.fallbackPrice) * 10000) / 10000;
  const normTf = normalizeTimeframeKey(params.sourceTimeframe);
  if (
    normTf === "1m" ||
    isHTFTimeframe(normTf) ||
    !params.clickedTimestamp ||
    !isAllowedIndianInstrument(params.symbol) ||
    params.signal?.aborted
  ) {
    return { date: params.fallbackDate, price: safeFallbackPrice, refined: false };
  }
  if (typeof window === "undefined" || typeof window.pywebview?.api?.query_vault_candles !== "function") {
    return { date: params.fallbackDate, price: safeFallbackPrice, refined: false };
  }

  const startMs = parseWallClockMs(params.clickedTimestamp);
  const barMinutes = parseIntradayBarMinutes(normTf);
  if (!Number.isFinite(startMs) || barMinutes <= 1) {
    return { date: params.fallbackDate, price: safeFallbackPrice, refined: false };
  }

  // Inclusive HH:MM:59 end bound — never leaks next bar's opening :00 minute
  const endMs = startMs + (barMinutes * 60 - 1) * 1000;
  const startStr = formatLocalTimestamp(startMs);
  const endStr = formatLocalTimestamp(endMs);

  try {
    const res = await window.pywebview.api.query_vault_candles(
      params.symbol,
      startStr,
      endStr,
      Math.max(120, barMinutes + 10),
      "1m"
    );
    if (params.signal?.aborted) {
      return { date: params.fallbackDate, price: safeFallbackPrice, refined: false };
    }
    const rows: Array<{ timestamp?: string; high?: number; low?: number }> =
      res && res.success && Array.isArray(res.candles) ? res.candles : [];
    if (rows.length === 0) {
      return { date: params.fallbackDate, price: safeFallbackPrice, refined: false };
    }

    const isHigh = params.polarity === "HIGH";
    let bestTs = params.fallbackDate;
    let bestPrice = isHigh ? -Infinity : Infinity;
    let found = false;

    for (const r of rows) {
      const val = isHigh ? Number(r.high) : Number(r.low);
      // Reject NaN, Infinity, negative, and Zero-OHL (<= 0) bad ticks
      if (!Number.isFinite(val) || val <= 0) continue;
      if ((isHigh && val > bestPrice) || (!isHigh && val < bestPrice)) {
        bestPrice = val;
        bestTs = typeof r.timestamp === "string" && r.timestamp.trim() ? r.timestamp.trim() : bestTs;
        found = true;
      }
    }

    if (found && Number.isFinite(bestPrice) && bestPrice > 0) {
      return {
        date: bestTs,
        price: Math.round(clampQ1(bestPrice) * 10000) / 10000,
        refined: true,
      };
    }
  } catch {
    // Graceful fallback if 1m bars are not in vault for this symbol/window
  }
  return { date: params.fallbackDate, price: safeFallbackPrice, refined: false };
}
