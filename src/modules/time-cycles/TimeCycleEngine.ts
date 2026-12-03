import { CandleData, ManualSeedPoint } from "../../types/gann";

export type XAxisTimeMode = "T_PLUS_ONLY" | "CALENDAR_DATES" | "T_PLUS_KEY_DATES";

export type ImportantDateCategory =
  | "SHORT_TERM"
  | "SEASONAL"
  | "ANNIVERSARY"
  | "LONG_DURATION"
  | "CUSTOM_PINNED";

export interface CustomPinnedDate {
  id: string;
  date: string;  // YYYY-MM-DD
  label: string;
}

export interface ImportantDateMarker {
  gridCol: number;
  date: string;       // YYYY-MM-DD
  shortDate: string;  // e.g. "21 Mar" or "04 Jun '24"
  category: ImportantDateCategory;
  color: string;
  tag: string;        // e.g. "45d", "Mar 21", "1Y Anniv", "144d", "Pin"
}

export const IMPORTANT_DATE_COLORS: Record<ImportantDateCategory, { color: string; label: string; desc: string }> = {
  SHORT_TERM: {
    color: "#D97706",
    label: "Short-Term Corrections",
    desc: "7, 9, 11, 13, 18, 22, 27, 30, 33, 45, 52, 60, 90d",
  },
  SEASONAL: {
    color: "#059669",
    label: "Seasonal Change Dates",
    desc: "Mar 21, Jun 21-22, Sep 23, Dec 21-22 + Feb 5, May 6, Aug 8, Nov 8",
  },
  ANNIVERSARY: {
    color: "#2563EB",
    label: "Anniversary Dates",
    desc: "365-day echoes (±1-2d) from manual seeds",
  },
  LONG_DURATION: {
    color: "#7C3AED",
    label: "Long-Duration Cycles",
    desc: "120, 144, 180, 270, 360 calendar days",
  },
  CUSTOM_PINNED: {
    color: "#0D9488",
    label: "Custom Pinned Dates",
    desc: "User-added calendar dates",
  },
};

export const SHORT_TERM_DAY_COUNTS = [7, 9, 11, 13, 18, 22, 27, 30, 33, 45, 52, 60, 90];
export const LONG_DURATION_DAY_COUNTS = [120, 144, 180, 270, 360];

const SEASONAL_MONTH_DAYS: { month: number; day: number; tag: string }[] = [
  { month: 2, day: 5, tag: "Feb 5 (45°)" },
  { month: 3, day: 21, tag: "Mar 21 (Eq)" },
  { month: 5, day: 6, tag: "May 6 (45°)" },
  { month: 6, day: 21, tag: "Jun 21 (Sol)" },
  { month: 8, day: 8, tag: "Aug 8 (45°)" },
  { month: 9, day: 23, tag: "Sep 23 (Eq)" },
  { month: 11, day: 8, tag: "Nov 8 (45°)" },
  { month: 12, day: 21, tag: "Dec 21 (Sol)" },
];

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MS_PER_DAY = 86400000;

export function parseISODateUTC(dateStr: string | undefined): number | null {
  if (!dateStr) return null;
  const m = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10) - 1;
  const d = parseInt(m[3], 10);
  const ms = Date.UTC(y, mo, d);
  return Number.isFinite(ms) ? ms : null;
}

export function formatShortDate(dateStr: string): string {
  const m = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return dateStr.slice(0, 10);
  const yr = m[1].slice(2);
  const moIdx = parseInt(m[2], 10) - 1;
  const day = parseInt(m[3], 10);
  const moName = MONTH_NAMES[moIdx] || m[2];
  return `${day} ${moName} '${yr}`;
}

export function formatCompactDayMonth(dateStr: string): string {
  const m = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return dateStr.slice(0, 6);
  const moIdx = parseInt(m[2], 10) - 1;
  const day = parseInt(m[3], 10);
  const moName = MONTH_NAMES[moIdx] || m[2];
  return `${day} ${moName}`;
}

/**
 * Resolves the exact Calendar Date string for any grid column >= 0 using O(log n) binary search,
 * extrapolating cleanly into future columns beyond the latest bar if needed.
 */
export function resolveDateForGridCol(
  candles: CandleData[],
  gridCol: number,
  timePerUnit: string = "1D"
): string {
  if (!candles || candles.length === 0 || gridCol < 0) {
    return `T+${Math.max(0, Math.round(gridCol))}`;
  }

  let lo = 0;
  let hi = candles.length - 1;
  let bestIdx = 0;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cCol = candles[mid].gridCol;
    if (cCol === gridCol) {
      return candles[mid].timestamp.slice(0, 10);
    }
    if (cCol < gridCol) {
      bestIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const baseCandle = candles[bestIdx];
  const nextCandle = bestIdx + 1 < candles.length ? candles[bestIdx + 1] : null;
  if (nextCandle && Math.abs(nextCandle.gridCol - gridCol) < Math.abs(baseCandle.gridCol - gridCol)) {
    return nextCandle.timestamp.slice(0, 10);
  }

  const diffCols = Math.round(gridCol - baseCandle.gridCol);
  if (diffCols === 0) return baseCandle.timestamp.slice(0, 10);

  // Extrapolate calendar date for future/gap columns cleanly
  const baseMs = parseISODateUTC(baseCandle.timestamp);
  if (baseMs === null) return baseCandle.timestamp.slice(0, 10);

  const daysPerCol =
    timePerUnit === "1M" ? 30.4375 :
    timePerUnit === "1W" ? 7 :
    1.4; // ~1.4 calendar days per trading day for 1D

  const estDate = new Date(baseMs + Math.round(diffCols * daysPerCol) * MS_PER_DAY);
  const yyyy = estDate.getUTCFullYear();
  const mm = String(estDate.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(estDate.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Computes all active Important Date Markers across the loaded candles for the enabled categories.
 * Strictly read-only: never modifies manual seeds or candle prices.
 */
export function computeImportantDateMarkers(params: {
  candles: CandleData[];
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  toggles: Record<ImportantDateCategory, boolean>;
  customPinnedDates: CustomPinnedDate[];
}): ImportantDateMarker[] {
  const { candles, lowestSeed, highestSeed, toggles, customPinnedDates } = params;
  if (!candles || candles.length === 0) return [];

  const anyEnabled =
    toggles.SHORT_TERM ||
    toggles.SEASONAL ||
    toggles.ANNIVERSARY ||
    toggles.LONG_DURATION ||
    toggles.CUSTOM_PINNED;
  if (!anyEnabled) return [];

  // Build parsed timestamp table once: O(n)
  const parsedCandles: { col: number; date: string; ms: number }[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (c.gridCol < 0) continue;
    const ms = parseISODateUTC(c.timestamp);
    if (ms !== null) {
      parsedCandles.push({ col: c.gridCol, date: c.timestamp.slice(0, 10), ms });
    }
  }
  if (parsedCandles.length === 0) return [];

  const minMs = parsedCandles[0].ms;
  const maxMs = parsedCandles[parsedCandles.length - 1].ms;

  // Binary search helper: find candle closest to targetMs within maxToleranceDays
  const findNearestCandle = (targetMs: number, maxToleranceDays: number = 2) => {
    if (targetMs < minMs - maxToleranceDays * MS_PER_DAY || targetMs > maxMs + maxToleranceDays * MS_PER_DAY) {
      return null;
    }
    let lo = 0;
    let hi = parsedCandles.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (parsedCandles[mid].ms < targetMs) lo = mid + 1;
      else hi = mid;
    }
    let best = parsedCandles[lo];
    let bestDiff = Math.abs(best.ms - targetMs);
    if (lo > 0) {
      const prev = parsedCandles[lo - 1];
      const prevDiff = Math.abs(prev.ms - targetMs);
      if (prevDiff < bestDiff) {
        best = prev;
        bestDiff = prevDiff;
      }
    }
    return bestDiff <= maxToleranceDays * MS_PER_DAY ? best : null;
  };

  // Deduplicate by gridCol (priority: CUSTOM_PINNED > ANNIVERSARY > LONG_DURATION > SHORT_TERM > SEASONAL)
  const markerMap = new Map<number, ImportantDateMarker>();
  const addMarker = (
    c: { col: number; date: string },
    category: ImportantDateCategory,
    tag: string
  ) => {
    markerMap.set(c.col, {
      gridCol: c.col,
      date: c.date,
      shortDate: formatShortDate(c.date),
      category,
      color: IMPORTANT_DATE_COLORS[category].color,
      tag,
    });
  };

  // 1. SEASONAL CHANGE DATES (Green #059669)
  if (toggles.SEASONAL) {
    const startYear = new Date(minMs).getUTCFullYear();
    const endYear = new Date(maxMs).getUTCFullYear();
    for (let yr = startYear; yr <= endYear; yr++) {
      for (const s of SEASONAL_MONTH_DAYS) {
        const targetMs = Date.UTC(yr, s.month - 1, s.day);
        const match = findNearestCandle(targetMs, 2);
        if (match) {
          addMarker(match, "SEASONAL", s.tag);
        }
      }
    }
  }

  // Collect reference seed timestamps (manual seeds if set; fallback to first candle only for relative counts)
  const seedTimestamps: { ms: number; prefix: string }[] = [];
  if (lowestSeed?.date) {
    const ms = parseISODateUTC(lowestSeed.date);
    if (ms !== null) seedTimestamps.push({ ms, prefix: "L" });
  }
  if (highestSeed?.date) {
    const ms = parseISODateUTC(highestSeed.date);
    if (ms !== null) seedTimestamps.push({ ms, prefix: "H" });
  }
  const relativeSeeds =
    seedTimestamps.length > 0
      ? seedTimestamps
      : [{ ms: parsedCandles[0].ms, prefix: "O" }];

  // 2. SHORT-TERM CORRECTIONS (Orange #D97706): 7..90 days from active seed
  if (toggles.SHORT_TERM) {
    for (const seed of relativeSeeds) {
      for (const days of SHORT_TERM_DAY_COUNTS) {
        const match = findNearestCandle(seed.ms + days * MS_PER_DAY, 2);
        if (match) {
          addMarker(match, "SHORT_TERM", `${days}d`);
        }
      }
    }
  }

  // 3. LONG-DURATION CYCLES (Violet #7C3AED): 120, 144, 180, 270, 360 days
  if (toggles.LONG_DURATION) {
    for (const seed of relativeSeeds) {
      for (const days of LONG_DURATION_DAY_COUNTS) {
        const match = findNearestCandle(seed.ms + days * MS_PER_DAY, 2);
        if (match) {
          addMarker(match, "LONG_DURATION", `${days}d`);
        }
      }
    }
  }

  // 4. ANNIVERSARY DATES (Blue #2563EB): 365-day echoes (±1-2 days) from manual seeds
  if (toggles.ANNIVERSARY && seedTimestamps.length > 0) {
    for (const seed of seedTimestamps) {
      const seedDate = new Date(seed.ms);
      const startYr = seedDate.getUTCFullYear();
      const endYr = new Date(maxMs).getUTCFullYear();
      for (let yrOffset = 1; startYr + yrOffset <= endYr; yrOffset++) {
        const targetMs = Date.UTC(
          startYr + yrOffset,
          seedDate.getUTCMonth(),
          seedDate.getUTCDate()
        );
        const match = findNearestCandle(targetMs, 2);
        if (match) {
          addMarker(match, "ANNIVERSARY", `${yrOffset}Y Anniv`);
        }
      }
    }
  }

  // 5. CUSTOM PINNED DATES (Teal #0D9488)
  if (toggles.CUSTOM_PINNED && customPinnedDates.length > 0) {
    for (const pin of customPinnedDates) {
      const ms = parseISODateUTC(pin.date);
      if (ms === null) continue;
      const match = findNearestCandle(ms, 2);
      if (match) {
        addMarker(match, "CUSTOM_PINNED", pin.label || "Pin");
      }
    }
  }

  return Array.from(markerMap.values()).sort((a, b) => a.gridCol - b.gridCol);
}
