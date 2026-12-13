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

const BULLION_BLOCKLIST_RE =
  /\b(GOLD|SILVER|BULLION|XAU|XAG|GOLDM|GOLDGUINEA|GOLDPETAL|SILVERM|SILVERMIC)\b/i;

const CROSS_SECTOR_HISTORIC_KEY = "gann_historic_seeds_cross_sector_v1";
const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function isAllowedIndianInstrument(symbol: string): boolean {
  const s = (symbol || "").trim();
  if (!s) return false;
  return !BULLION_BLOCKLIST_RE.test(s);
}

export function normalizeTimeframeKey(tf: string): string {
  const raw = (tf || "1D").trim();
  const up = raw.toUpperCase();
  if (up === "1M" || up === "MONTHLY" || up === "M") return "1M";
  if (up === "1W" || up === "WEEKLY" || up === "W") return "1W";
  if (up === "1D" || up === "DAILY" || up === "D") return "1D";
  if (up === "1H" || up === "60M" || up === "HOURLY") return "1H";
  return raw; // Preserve exact lowercase/custom intraday keys like "1m", "2m", "4m", "5m", "8m", "15m"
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
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}:\d{2}))?/);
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
 * Dynamic per-seed timeframe visibility resolution.
 * Supports arbitrary custom & Gann intraday timeframes (2m, 4m, 8m, 1H, custom, etc.)
 * without hardcoded static lists.
 */
export function isSeedVisibleOnTimeframe(seed: TieredSeed, currentTf: string): boolean {
  if (seed.showOnAllTimeframes) return true;
  const tf = normalizeTimeframeKey(currentTf);
  if (seed.visibilityByTimeframe && tf in seed.visibilityByTimeframe) {
    return Boolean(seed.visibilityByTimeframe[tf]);
  }
  // Tier defaults when a timeframe key is not explicitly set:
  if (seed.tier === "HISTORIC") {
    return tf === "1M" || tf === "1W" || tf === "1D";
  }
  if (seed.tier === "INTERMEDIATE") {
    return tf === "1W" || tf === "1D";
  }
  // INTRADAY: visible by default on all intraday timeframes; hidden on 1M / 1W / 1D
  return !isHTFTimeframe(tf);
}

/**
 * Strictly sanitizes and clamps any TieredSeed to Quadrant I (+x >= 0, +y >= 0).
 */
export function sanitizeTieredSeed(
  raw: Partial<TieredSeed> & Pick<TieredSeed, "tier" | "polarity" | "price" | "gridCol">
): TieredSeed {
  const tier: SeedTier =
    raw.tier === "HISTORIC" || raw.tier === "INTERMEDIATE" || raw.tier === "INTRADAY"
      ? raw.tier
      : "HISTORIC";
  const polarity: SeedPolarity = raw.polarity === "HIGH" ? "HIGH" : "LOW";
  const symbol: SeedSymbol =
    raw.symbol && (SEED_SYMBOL_OPTIONS as readonly string[]).includes(raw.symbol)
      ? raw.symbol
      : getDefaultSeedSymbol(tier, polarity);

  const cleanVis: Record<string, boolean> = {};
  if (raw.visibilityByTimeframe && typeof raw.visibilityByTimeframe === "object") {
    for (const [k, v] of Object.entries(raw.visibilityByTimeframe)) {
      if (typeof k === "string" && k.trim()) {
        cleanVis[normalizeTimeframeKey(k)] = Boolean(v);
      }
    }
  }

  return {
    id: raw.id || `tseed-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tier,
    polarity,
    lane: getTierLane(tier),
    name: typeof raw.name === "string" ? raw.name.trim() : "",
    symbol,
    color: getFixedSeedColor(polarity), // Strictly enforced: High = Green, Low = Red
    date: typeof raw.date === "string" ? raw.date.trim() : "",
    gridCol: Math.max(0, Math.round(Number.isFinite(raw.gridCol) ? raw.gridCol : 0)),
    price: Math.max(0, Math.round((Number.isFinite(raw.price) ? raw.price : 0) * 10000) / 10000),
    sourceTimeframe: normalizeTimeframeKey(raw.sourceTimeframe || (tier === "HISTORIC" ? "1M" : tier === "INTERMEDIATE" ? "1W" : "1H")),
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
    .filter((s) => s && Number.isFinite(s.price) && Number.isFinite(s.gridCol))
    .map((s) => sanitizeTieredSeed(s));
}

/**
 * Projects ONLY Active tiered seeds into the read-only anchor fields
 * (`lowestSeed`, `highestSeed`, `customSeeds`) consumed by non-seed modules
 * (Gann Angles, Time Cycles, Overlays, SutraScale) without modifying those modules.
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

  // Prefer HTF seeds for primary Bull/Bear anchors, falling back to any active seed of that polarity
  const htfLows = activeSeeds.filter((s) => s.lane === "HTF" && s.polarity === "LOW");
  const allLows = htfLows.length > 0 ? htfLows : activeSeeds.filter((s) => s.polarity === "LOW");
  const primaryLow =
    allLows.length > 0
      ? allLows.reduce((best, cur) => (cur.price < best.price ? cur : best), allLows[0])
      : null;

  const htfHighs = activeSeeds.filter((s) => s.lane === "HTF" && s.polarity === "HIGH");
  const allHighs = htfHighs.length > 0 ? htfHighs : activeSeeds.filter((s) => s.polarity === "HIGH");
  const primaryHigh =
    allHighs.length > 0
      ? allHighs.reduce((best, cur) => (cur.price > best.price ? cur : best), allHighs[0])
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

  const customSeeds: CustomSeedPoint[] = activeSeeds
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
  let lo = 0;
  let hi = candles.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].gridCol < targetCol) lo = mid + 1;
    else hi = mid;
  }
  let best = candles[lo];
  let bestDiff = Math.abs(best.gridCol - targetCol);
  if (lo > 0) {
    const prev = candles[lo - 1];
    const prevDiff = Math.abs(prev.gridCol - targetCol);
    if (prevDiff < bestDiff) {
      best = prev;
      bestDiff = prevDiff;
    }
  }
  return { candle: best, colDiff: bestDiff };
}

/**
 * Magnetic drilldown resolution on chart click WITHOUT leaving the user's current chart:
 * - Historic (1M -> 1W -> 1D): extracts exact daily turning bar (exactHighestDate/Price or exactLowestDate/Price)
 * - Intermediate (1W -> 1D): extracts exact daily turning bar
 * - Intraday (-> 1m): extracts exact 1m turning bar if attached or snaps to clicked bar's extreme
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
  const safeCol = Math.max(0, Math.round(params.clickedCol));
  const safePrice = Math.max(0, Math.round(params.clickedPrice * 100) / 100);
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
    const exactPrice = isHigh
      ? candle.exactHighestPrice ?? candle.high
      : candle.exactLowestPrice ?? candle.low;
    return {
      date: exactDate.slice(0, 10),
      gridCol: Math.max(0, candle.gridCol),
      price: Math.max(0, Math.round(exactPrice * 10000) / 10000),
      nearCandle: candle,
    };
  }

  // INTRADAY: preserve full timestamp (YYYY-MM-DD HH:MM) and candle high/low
  const exactTs = isHigh
    ? candle.exactHighestDate || candle.timestamp
    : candle.exactLowestDate || candle.timestamp;
  const exactPrice = isHigh
    ? candle.exactHighestPrice ?? candle.high
    : candle.exactLowestPrice ?? candle.low;
  return {
    date: exactTs.trim(),
    gridCol: Math.max(0, candle.gridCol),
    price: Math.max(0, Math.round(exactPrice * 10000) / 10000),
    nearCandle: candle,
  };
}

/**
 * Resolves a seed's horizontal column on ANY currently displayed timeframe (`1M`, `1W`, `1D`, `1H`, `15m`, `5m`, `1m`, etc.)
 * so a Historic 1D-locked seed renders on the exact corresponding bar on 1M, 1W, and 1D.
 */
export function resolveSeedDisplayCol(
  seed: TieredSeed,
  candles: readonly CandleData[],
  currentTf: string
): number {
  if (candles.length === 0 || !seed.date) {
    return Math.max(0, seed.gridCol);
  }

  const tf = normalizeTimeframeKey(currentTf);
  const seedDate10 = seed.date.slice(0, 10);

  // 1. Exact timestamp or exact magnetic extreme match
  for (const c of candles) {
    if (
      c.timestamp === seed.date ||
      c.timestamp.slice(0, 10) === seedDate10 ||
      c.exactLowestDate?.slice(0, 10) === seedDate10 ||
      c.exactHighestDate?.slice(0, 10) === seedDate10
    ) {
      return Math.max(0, c.gridCol);
    }
  }

  // 2. Monthly chart match by YYYY-MM
  if (tf === "1M" && seedDate10.length >= 7) {
    const ym = seedDate10.slice(0, 7);
    const hit = candles.find((c) => c.timestamp.startsWith(ym));
    if (hit) return Math.max(0, hit.gridCol);
  }

  // 3. Nearest candle by timestamp (for 1W or intraday bars containing the seed date)
  const targetMs = Date.parse(seed.date.includes("T") ? seed.date : seed.date.replace(" ", "T"));
  if (Number.isFinite(targetMs)) {
    let best: CandleData | null = null;
    let bestDiff = Infinity;
    for (const c of candles) {
      const cMs = Date.parse(c.timestamp.includes("T") ? c.timestamp : c.timestamp.replace(" ", "T"));
      if (!Number.isFinite(cMs)) continue;
      const diff = Math.abs(cMs - targetMs);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = c;
      }
    }
    if (best) return Math.max(0, best.gridCol);
  }

  return Math.max(0, seed.gridCol);
}

export function parseIntradayBarMinutes(tf: string): number {
  const norm = normalizeTimeframeKey(tf);
  if (norm === "1H") return 60;
  const m = norm.match(/^(\d+)\s*m$/i);
  if (m) return Math.max(1, parseInt(m[1], 10));
  const h = norm.match(/^(\d+)\s*h$/i);
  if (h) return Math.max(1, parseInt(h[1], 10) * 60);
  return 15;
}

function formatLocalTimestamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
}

/**
 * True 1m Magnetic Drilldown for Intraday Seeds:
 * Queries underlying 1m vault candles within the clicked aggregated bar's time window
 * (60m, 15m, 8m, 5m, 4m, 2m, or custom) to lock the exact 1-minute turning high/low.
 */
export async function resolveExact1mTurningBarAsync(params: {
  symbol: string;
  clickedTimestamp: string;
  sourceTimeframe: string;
  polarity: SeedPolarity;
  fallbackDate: string;
  fallbackPrice: number;
}): Promise<{ date: string; price: number; refined: boolean }> {
  const normTf = normalizeTimeframeKey(params.sourceTimeframe);
  if (normTf === "1m" || !params.clickedTimestamp) {
    return { date: params.fallbackDate, price: Math.max(0, params.fallbackPrice), refined: false };
  }
  if (typeof window === "undefined" || typeof window.pywebview?.api?.query_vault_candles !== "function") {
    return { date: params.fallbackDate, price: Math.max(0, params.fallbackPrice), refined: false };
  }

  const normalizedTs = params.clickedTimestamp.trim().replace(" ", "T");
  const startMs = Date.parse(normalizedTs);
  if (!Number.isFinite(startMs)) {
    return { date: params.fallbackDate, price: Math.max(0, params.fallbackPrice), refined: false };
  }

  const barMinutes = parseIntradayBarMinutes(normTf);
  const endMs = startMs + barMinutes * 60 * 1000;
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
    const rows: Array<{ timestamp?: string; high?: number; low?: number }> =
      res && res.success && Array.isArray(res.candles) ? res.candles : [];
    if (rows.length === 0) {
      return { date: params.fallbackDate, price: Math.max(0, params.fallbackPrice), refined: false };
    }

    const isHigh = params.polarity === "HIGH";
    let bestTs = params.fallbackDate;
    let bestPrice = isHigh ? -Infinity : Infinity;
    let found = false;

    for (const r of rows) {
      const val = isHigh ? Number(r.high) : Number(r.low);
      if (!Number.isFinite(val) || val < 0) continue;
      if ((isHigh && val > bestPrice) || (!isHigh && val < bestPrice)) {
        bestPrice = val;
        bestTs = typeof r.timestamp === "string" && r.timestamp.trim() ? r.timestamp.trim() : bestTs;
        found = true;
      }
    }

    if (found && Number.isFinite(bestPrice)) {
      return {
        date: bestTs,
        price: Math.max(0, Math.round(bestPrice * 10000) / 10000),
        refined: true,
      };
    }
  } catch {
    // Graceful fallback if 1m bars are not in vault for this symbol/window
  }
  return { date: params.fallbackDate, price: Math.max(0, params.fallbackPrice), refined: false };
}

/**
 * Cross-Sector Historic Seed Reference Store (strictly excluding gold, silver, and bullion).
 * Mirrors to localStorage (and permanent disk via SeedDiskBridge).
 */
export function saveHistoricCrossSectorSeeds(symbol: string, seeds: readonly TieredSeed[]): void {
  if (typeof window === "undefined" || !isAllowedIndianInstrument(symbol)) return;
  const sym = symbol.trim().toUpperCase();
  const historic = seeds.filter((s) => s.tier === "HISTORIC");
  try {
    const raw = window.localStorage.getItem(CROSS_SECTOR_HISTORIC_KEY);
    const map: Record<string, TieredSeed[]> = raw ? JSON.parse(raw) : {};
    if (historic.length > 0) {
      map[sym] = historic;
    } else {
      delete map[sym];
    }
    window.localStorage.setItem(CROSS_SECTOR_HISTORIC_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function loadCrossSectorHistoricReferences(excludeSymbol: string): TieredSeed[] {
  if (typeof window === "undefined") return [];
  const ex = (excludeSymbol || "").trim().toUpperCase();
  try {
    const raw = window.localStorage.getItem(CROSS_SECTOR_HISTORIC_KEY);
    if (!raw) return [];
    const map: Record<string, TieredSeed[]> = JSON.parse(raw);
    const results: TieredSeed[] = [];
    for (const [sym, list] of Object.entries(map)) {
      if (sym === ex || !isAllowedIndianInstrument(sym) || !Array.isArray(list)) continue;
      for (const s of list) {
        if (s && s.tier === "HISTORIC") {
          results.push(sanitizeTieredSeed({ ...s, originSymbol: sym }));
        }
      }
    }
    return results;
  } catch {
    return [];
  }
}
