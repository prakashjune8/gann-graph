import {
  ActiveCustomSeedPick,
  CandleData,
  CustomSeedPoint,
  CustomSeedSnapMode,
  CustomSeedType,
  ManualSeedPoint,
} from "../../types/gann";

export type PrimarySeedTool = "NONE" | "PICK_LOWEST" | "PICK_HIGHEST";

export interface DateColResolution {
  ok: boolean;
  gridCol: number;
  resolvedDate: string;
  matchKind: "EXACT" | "COL" | "NEAREST" | "EMPTY" | "NOT_FOUND";
  error?: string;
}

const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatSeedShortDate(raw: string): string {
  const clean = (raw || "").trim().slice(0, 10);
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return clean || "Origin";
  const mm = parseInt(m[2], 10);
  const dd = parseInt(m[3], 10);
  if (mm >= 1 && mm <= 12) {
    return `${String(dd).padStart(2, "0")} ${MONTH_ABBR[mm - 1]} '${m[1].slice(2)}`;
  }
  return clean;
}

/**
 * Strictly clamps any ManualSeedPoint to Quadrant I (+x >= 0, +y >= 0).
 */
export function sanitizeManualSeed(seed: ManualSeedPoint | null | undefined): ManualSeedPoint | null {
  if (!seed || !Number.isFinite(seed.price) || !Number.isFinite(seed.gridCol)) {
    return null;
  }
  return {
    date: typeof seed.date === "string" ? seed.date.trim() : "",
    gridCol: Math.max(0, Math.round(seed.gridCol)),
    price: Math.max(0, Math.round(seed.price * 10000) / 10000),
    ...(seed.barIndex !== undefined && Number.isFinite(seed.barIndex)
      ? { barIndex: Math.max(0, Math.round(seed.barIndex)) }
      : {}),
    ...(seed.exactTimeframe ? { exactTimeframe: seed.exactTimeframe } : {}),
  };
}

/**
 * Strictly clamps any CustomSeedPoint to Quadrant I (+x >= 0, +y >= 0).
 */
export function sanitizeCustomSeed(
  seed: Omit<CustomSeedPoint, "id"> & { id?: string }
): CustomSeedPoint {
  const defaultSnap: CustomSeedSnapMode =
    seed.type === "HIGHER_HIGH"
      ? "CANDLE_HIGH"
      : seed.type === "LOWER_LOW"
      ? "CANDLE_LOW"
      : "EXACT_XY";
  const defaultLabel =
    seed.type === "HIGHER_HIGH" ? "HH" : seed.type === "LOWER_LOW" ? "LL" : "Seed";

  return {
    id: seed.id || `cseed-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: seed.type,
    label: (seed.label || "").trim() || defaultLabel,
    date: typeof seed.date === "string" ? seed.date.trim() : "",
    gridCol: Math.max(0, Math.round(Number.isFinite(seed.gridCol) ? seed.gridCol : 0)),
    price: Math.max(0, Math.round((Number.isFinite(seed.price) ? seed.price : 0) * 10000) / 10000),
    ...(seed.barIndex !== undefined && Number.isFinite(seed.barIndex)
      ? { barIndex: Math.max(0, Math.round(seed.barIndex)) }
      : {}),
    exactTimeframe: seed.exactTimeframe || "1D",
    locked: seed.locked !== false,
    snapMode: seed.snapMode || defaultSnap,
  };
}

export function sanitizeCustomSeedsList(list: CustomSeedPoint[] | null | undefined): CustomSeedPoint[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((cs) => cs && Number.isFinite(cs.price) && Number.isFinite(cs.gridCol))
    .map((cs) => sanitizeCustomSeed(cs));
}

export function areManualSeedsEqual(a: ManualSeedPoint | null, b: ManualSeedPoint | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.gridCol === b.gridCol && a.price === b.price && (a.date || "") === (b.date || "");
}

/**
 * Accurate frontline seed badge count: counts all active primary & secondary seeds
 * regardless of lock state so unlocking for Re-pick never causes the badge to flicker.
 */
export function countActiveSeeds(
  lowestSeed: ManualSeedPoint | null,
  highestSeed: ManualSeedPoint | null,
  customSeeds: readonly CustomSeedPoint[]
): number {
  return (lowestSeed ? 1 : 0) + (highestSeed ? 1 : 0) + customSeeds.length;
}

/**
 * O(log N) binary search for the nearest candle to a discrete Quadrant I grid column.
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
 * Validates and resolves a manual Date (YYYY-MM-DD) or Column (Col N / T+N) entry
 * against the active candles array without silently falling back to origin (0).
 */
export function resolveManualDateOrCol(
  rawInput: string,
  candles: readonly CandleData[]
): DateColResolution {
  const trimmed = (rawInput || "").trim();
  if (!trimmed) {
    return {
      ok: false,
      gridCol: 0,
      resolvedDate: "",
      matchKind: "EMPTY",
      error: "Enter a date (YYYY-MM-DD) or column (e.g. Col 45).",
    };
  }

  // 1. Explicit column syntax: "Col 45", "T+45", or plain integer >= 0
  const colMatch = trimmed.match(/^(?:col|t\+?|x)\s*(\d+)$/i) || trimmed.match(/^(\d{1,5})$/);
  if (colMatch) {
    const col = Math.max(0, parseInt(colMatch[1], 10));
    const exactCol = candles.find((c) => c.gridCol === col);
    return {
      ok: true,
      gridCol: col,
      resolvedDate: exactCol ? exactCol.timestamp.slice(0, 10) : `Col ${col}`,
      matchKind: "COL",
    };
  }

  // 2. Reject obviously invalid negative columns
  if (/^-/.test(trimmed)) {
    return {
      ok: false,
      gridCol: 0,
      resolvedDate: "",
      matchKind: "NOT_FOUND",
      error: "Quadrant I only: column must be >= 0.",
    };
  }

  if (candles.length === 0) {
    return {
      ok: false,
      gridCol: 0,
      resolvedDate: "",
      matchKind: "NOT_FOUND",
      error: "No candles loaded yet. Load a chart or enter Col N.",
    };
  }

  // 3. Exact or prefix timestamp match
  const exact = candles.find(
    (c) => c.timestamp === trimmed || c.timestamp.startsWith(trimmed) || trimmed.startsWith(c.timestamp)
  );
  if (exact) {
    return {
      ok: true,
      gridCol: Math.max(0, exact.gridCol),
      resolvedDate: exact.timestamp.slice(0, 10),
      matchKind: "EXACT",
    };
  }

  // 4. Nearest trading day within ±5 calendar days for valid ISO dates (handles weekends/holidays)
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const targetMs = Date.UTC(
      parseInt(isoMatch[1], 10),
      parseInt(isoMatch[2], 10) - 1,
      parseInt(isoMatch[3], 10)
    );
    let best: CandleData | null = null;
    let minDiffMs = Infinity;
    for (const c of candles) {
      const m = c.timestamp.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!m) continue;
      const ms = Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
      const diff = Math.abs(ms - targetMs);
      if (diff < minDiffMs) {
        minDiffMs = diff;
        best = c;
      }
    }
    const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;
    if (best && minDiffMs <= FIVE_DAYS_MS) {
      return {
        ok: true,
        gridCol: Math.max(0, best.gridCol),
        resolvedDate: best.timestamp.slice(0, 10),
        matchKind: "NEAREST",
      };
    }
    return {
      ok: false,
      gridCol: 0,
      resolvedDate: "",
      matchKind: "NOT_FOUND",
      error: `Date "${trimmed}" is outside loaded bars (switch to 1D or use Pick on Chart).`,
    };
  }

  return {
    ok: false,
    gridCol: 0,
    resolvedDate: "",
    matchKind: "NOT_FOUND",
    error: `Unrecognized date/col "${trimmed}". Use YYYY-MM-DD or Col N.`,
  };
}

export function validateManualPrice(rawPrice: string): { ok: boolean; price: number; error?: string } {
  const trimmed = (rawPrice || "").trim();
  if (!trimmed) {
    return { ok: false, price: 0, error: "Enter a non-negative price (₹ >= 0)." };
  }
  const val = parseFloat(trimmed);
  if (!Number.isFinite(val) || val < 0) {
    return { ok: false, price: 0, error: "Price must be a valid number >= ₹0 (Quadrant I)." };
  }
  return { ok: true, price: Math.round(val * 10000) / 10000 };
}

export function getSeedTypeColor(type: CustomSeedType): string {
  if (type === "HIGHER_HIGH") return "#C2410C";
  if (type === "LOWER_LOW") return "#4338CA";
  return "#0F766E";
}

export function getDefaultSnapForType(type: CustomSeedType): CustomSeedSnapMode {
  if (type === "HIGHER_HIGH") return "CANDLE_HIGH";
  if (type === "LOWER_LOW") return "CANDLE_LOW";
  return "EXACT_XY";
}

/**
 * Resolves a single Quadrant I chart click into a clean (date, gridCol, price) seed point.
 */
export function resolveChartClickSeedPoint(params: {
  candles: readonly CandleData[];
  clickedCol: number;
  clickedPrice: number;
  snapMode: CustomSeedSnapMode;
  fallbackDate?: string;
}): { date: string; gridCol: number; price: number; nearCandle: CandleData | null } {
  const safeCol = Math.max(0, Math.round(params.clickedCol));
  const safePrice = Math.max(0, Math.round(params.clickedPrice * 100) / 100);
  const { candle, colDiff } = findNearestCandleByCol(params.candles, safeCol);
  const isNear = candle !== null && colDiff <= 4;

  const gridCol = Math.max(0, isNear ? candle!.gridCol : safeCol);
  const date = isNear
    ? candle!.timestamp.slice(0, 10)
    : (params.fallbackDate || "").slice(0, 10);

  let price = safePrice;
  if (isNear && params.snapMode === "CANDLE_LOW") {
    price = Math.max(0, candle!.low);
  } else if (isNear && params.snapMode === "CANDLE_HIGH") {
    price = Math.max(0, candle!.high);
  }

  return { date, gridCol, price, nearCandle: isNear ? candle : null };
}

export function isHTFDrilldownStep(timeframe: string): "1M" | "1W" | null {
  const tf = (timeframe || "1D").trim().toUpperCase();
  if (tf === "1M" || tf.includes("MONTH")) return "1M";
  if (tf === "1W" || tf.includes("WEEK")) return "1W";
  return null;
}

export function describeActivePickTarget(
  activeSeedTool: PrimarySeedTool,
  activeCustomSeedPick: ActiveCustomSeedPick | null
): string {
  if (activeSeedTool === "PICK_LOWEST") return "Lowest Seed (Bull Anchor)";
  if (activeSeedTool === "PICK_HIGHEST") return "Highest Seed (Bear Anchor)";
  if (activeCustomSeedPick) return `Secondary Seed [${activeCustomSeedPick.label}]`;
  return "";
}
