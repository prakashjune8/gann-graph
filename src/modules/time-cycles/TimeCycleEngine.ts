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
  date: string; // YYYY-MM-DD
  label: string;
}

export interface ImportantDateEntry {
  category: ImportantDateCategory;
  categoryName: string;
  color: string;
  tag: string;
}

export interface ImportantDateMarker {
  gridCol: number;
  date: string;      // YYYY-MM-DD
  shortDate: string; // e.g. "21 Mar '24"
  category: ImportantDateCategory;
  categoryName: string;
  color: string;
  tag: string;       // Primary compact badge tag, e.g. "Mar 21", "1Y Anniv", "144d", "45d"
  entries: ImportantDateEntry[]; // All matching categories on this bar (confluence-safe)
}

export const IMPORTANT_DATE_COLORS: Record<
  ImportantDateCategory,
  { color: string; shortName: string; label: string; desc: string }
> = {
  SHORT_TERM: {
    color: "#D97706",
    shortName: "Short-Term",
    label: "Short-Term Corrections",
    desc: "7, 9, 11, 13, 18, 22, 27, 30, 33, 45, 52, 60, 90 calendar days from active seed",
  },
  SEASONAL: {
    color: "#059669",
    shortName: "Seasonal",
    label: "Seasonal Change Dates",
    desc: "Mar 21, Jun 21-22, Sep 23, Dec 21-22 (cardinal) + Feb 5, May 6, Aug 8, Nov 8 (45°)",
  },
  ANNIVERSARY: {
    color: "#2563EB",
    shortName: "Anniversary",
    label: "Anniversary Dates",
    desc: "+365 / +730 / +1095d multi-year echoes (±1-2d snap) from manual seeds",
  },
  LONG_DURATION: {
    color: "#7C3AED",
    shortName: "Long-Duration",
    label: "Long-Duration Cycles",
    desc: "120, 144, 180, 270, 360 calendar days + multi-year structural cycle marks",
  },
  CUSTOM_PINNED: {
    color: "#0D9488",
    shortName: "Pinned",
    label: "Custom Pinned Dates",
    desc: "User-added calendar dates",
  },
};

export const SHORT_TERM_DAY_COUNTS = [7, 9, 11, 13, 18, 22, 27, 30, 33, 45, 52, 60, 90];
export const LONG_DURATION_DAY_COUNTS = [120, 144, 180, 270, 360];
export const MULTI_YEAR_LONG_CYCLES: { days: number; tag: string }[] = [
  { days: 540, tag: "540d" },
  { days: 720, tag: "720d (2Y)" },
  { days: 1080, tag: "1080d (3Y)" },
  { days: 1800, tag: "1800d (5Y)" },
  { days: 2555, tag: "7Y Cyc" },
  { days: 3650, tag: "10Y Cyc" },
];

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

// Display priority when multiple categories land on the same bar or collide on axis pills
export const CATEGORY_PRIORITY: Record<ImportantDateCategory, number> = {
  CUSTOM_PINNED: 5,
  ANNIVERSARY: 4,
  LONG_DURATION: 3,
  SEASONAL: 2,
  SHORT_TERM: 1,
};

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MS_PER_DAY = 86400000;

/**
 * Parses YYYY-MM-DD, YYYY/MM/DD, ISO timestamps, or DD-MM-YYYY into UTC midnight ms.
 */
export function parseISODateUTC(dateStr: string | undefined): number | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();

  // YYYY-MM-DD or YYYY/MM/DD (optionally followed by time)
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const mo = parseInt(isoMatch[2], 10) - 1;
    const d = parseInt(isoMatch[3], 10);
    if (mo >= 0 && mo <= 11 && d >= 1 && d <= 31) {
      const ms = Date.UTC(y, mo, d);
      return Number.isFinite(ms) ? ms : null;
    }
  }

  // DD-MM-YYYY or DD/MM/YYYY fallback
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const d = parseInt(dmyMatch[1], 10);
    const mo = parseInt(dmyMatch[2], 10) - 1;
    const y = parseInt(dmyMatch[3], 10);
    if (mo >= 0 && mo <= 11 && d >= 1 && d <= 31) {
      const ms = Date.UTC(y, mo, d);
      return Number.isFinite(ms) ? ms : null;
    }
  }

  return null;
}

export function formatISODateUTC(ms: number): string {
  const dt = new Date(ms);
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function formatShortDate(dateStr: string): string {
  const ms = parseISODateUTC(dateStr);
  if (ms === null) return dateStr.slice(0, 10);
  const dt = new Date(ms);
  const yr = String(dt.getUTCFullYear()).slice(2);
  const moName = MONTH_NAMES[dt.getUTCMonth()] || "";
  const day = dt.getUTCDate();
  return `${day} ${moName} '${yr}`;
}

export function formatCompactDayMonth(dateStr: string): string {
  const ms = parseISODateUTC(dateStr);
  if (ms === null) return dateStr.slice(0, 6);
  const dt = new Date(ms);
  const moName = MONTH_NAMES[dt.getUTCMonth()] || "";
  const day = dt.getUTCDate();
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
      const ms = parseISODateUTC(candles[mid].timestamp);
      return ms !== null ? formatISODateUTC(ms) : candles[mid].timestamp.slice(0, 10);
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
    const ms = parseISODateUTC(nextCandle.timestamp);
    return ms !== null ? formatISODateUTC(ms) : nextCandle.timestamp.slice(0, 10);
  }

  const diffCols = Math.round(gridCol - baseCandle.gridCol);
  const baseMs = parseISODateUTC(baseCandle.timestamp);
  if (diffCols === 0 || baseMs === null) {
    return baseMs !== null ? formatISODateUTC(baseMs) : baseCandle.timestamp.slice(0, 10);
  }

  const daysPerCol = isMonthlyTimeframe(timePerUnit)
    ? 30.4375
    : isWeeklyTimeframe(timePerUnit)
    ? 7
    : 1.4; // ~1.4 calendar days per trading day for 1D / intraday

  return formatISODateUTC(baseMs + Math.round(diffCols * daysPerCol) * MS_PER_DAY);
}

function isMonthlyTimeframe(timePerUnit?: string): boolean {
  const raw = (timePerUnit || "1D").trim();
  return raw === "1M" || raw.toUpperCase().includes("MONTH");
}

function isWeeklyTimeframe(timePerUnit?: string): boolean {
  const raw = (timePerUnit || "1D").trim().toUpperCase();
  return raw === "1W" || raw.includes("WEEK");
}

/**
 * Determines timeframe-appropriate calendar-day snap tolerance:
 * - 1D / intraday (including 1m, 5m, 15m, 60m): ±2 calendar days (exact weekend/holiday trading session snap)
 * - 1W: ±4 calendar days (snaps cleanly to the containing weekly bar)
 * - 1M: ±16 calendar days (snaps cleanly to the containing monthly bar)
 */
function getSnapToleranceDays(timePerUnit?: string): number {
  if (isMonthlyTimeframe(timePerUnit)) return 16;
  if (isWeeklyTimeframe(timePerUnit)) return 4;
  return 2;
}

/**
 * Builds an O(1) lookup map from gridCol -> ImportantDateMarker for hover/cursor readouts.
 */
export function buildMarkerColMap(markers: ImportantDateMarker[]): Map<number, ImportantDateMarker> {
  const map = new Map<number, ImportantDateMarker>();
  for (const m of markers) {
    map.set(m.gridCol, m);
  }
  return map;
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
  timePerUnit?: string;
}): ImportantDateMarker[] {
  const { candles, lowestSeed, highestSeed, toggles, customPinnedDates, timePerUnit } = params;
  if (!candles || candles.length === 0) return [];

  const anyEnabled =
    toggles.SHORT_TERM ||
    toggles.SEASONAL ||
    toggles.ANNIVERSARY ||
    toggles.LONG_DURATION ||
    toggles.CUSTOM_PINNED;
  if (!anyEnabled) return [];

  // Build parsed timestamp table once: O(n), sorted chronologically by ms
  const parsedCandles: { col: number; date: string; ms: number }[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (c.gridCol < 0) continue;
    const ms = parseISODateUTC(c.timestamp);
    if (ms !== null) {
      parsedCandles.push({ col: c.gridCol, date: formatISODateUTC(ms), ms });
    }
  }
  if (parsedCandles.length === 0) return [];

  const minMs = parsedCandles[0].ms;
  const maxMs = parsedCandles[parsedCandles.length - 1].ms;
  const snapTolerance = getSnapToleranceDays(timePerUnit);

  // Binary search helper: find trading session bar closest to targetMs within maxToleranceDays
  const findNearestCandle = (targetMs: number, maxToleranceDays: number = snapTolerance) => {
    const tolMs = maxToleranceDays * MS_PER_DAY;
    if (targetMs < minMs - tolMs || targetMs > maxMs + tolMs) {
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
    return bestDiff <= tolMs ? best : null;
  };

  // Confluence-safe marker map: preserves ALL matching categories on a bar while picking
  // primary display color/tag by CATEGORY_PRIORITY (CUSTOM_PINNED > ANNIVERSARY > LONG_DURATION > SEASONAL > SHORT_TERM)
  const markerMap = new Map<number, ImportantDateMarker>();
  const addMarker = (
    c: { col: number; date: string },
    category: ImportantDateCategory,
    tag: string
  ) => {
    const info = IMPORTANT_DATE_COLORS[category];
    const entry: ImportantDateEntry = {
      category,
      categoryName: info.shortName,
      color: info.color,
      tag,
    };

    const existing = markerMap.get(c.col);
    if (!existing) {
      markerMap.set(c.col, {
        gridCol: c.col,
        date: c.date,
        shortDate: formatShortDate(c.date),
        category,
        categoryName: info.shortName,
        color: info.color,
        tag,
        entries: [entry],
      });
      return;
    }

    // Avoid duplicate identical category+tag on same bar
    if (!existing.entries.some((e) => e.category === category && e.tag === tag)) {
      existing.entries.push(entry);
    }

    // Upgrade primary display color/tag if new category has strictly higher priority
    if (CATEGORY_PRIORITY[category] > CATEGORY_PRIORITY[existing.category]) {
      existing.category = category;
      existing.categoryName = info.shortName;
      existing.color = info.color;
      existing.tag = tag;
    }
  };

  // 1. SEASONAL CHANGE DATES (Green #059669): Cardinal + 45° mid-seasonal across every loaded year
  if (toggles.SEASONAL) {
    const startYear = new Date(minMs).getUTCFullYear();
    const endYear = new Date(maxMs).getUTCFullYear();
    for (let yr = startYear; yr <= endYear; yr++) {
      for (const s of SEASONAL_MONTH_DAYS) {
        const targetMs = Date.UTC(yr, s.month - 1, s.day);
        const match = findNearestCandle(targetMs, snapTolerance);
        if (match) {
          addMarker(match, "SEASONAL", s.tag);
        }
      }
    }
  }

  // Collect active manual seeds (read-only; falls back to origin bar only when no manual seed is set)
  const manualSeeds: { ms: number; prefix: string }[] = [];
  if (lowestSeed?.date) {
    const ms = parseISODateUTC(lowestSeed.date);
    if (ms !== null) manualSeeds.push({ ms, prefix: "L" });
  }
  if (highestSeed?.date) {
    const ms = parseISODateUTC(highestSeed.date);
    if (ms !== null) manualSeeds.push({ ms, prefix: "H" });
  }
  const hasManualSeeds = manualSeeds.length > 0;
  const activeSeeds = hasManualSeeds
    ? manualSeeds
    : [{ ms: parsedCandles[0].ms, prefix: "O" }];

  // 2. SHORT-TERM CORRECTIONS (Orange #D97706): 7..90 calendar days from active seeds
  if (toggles.SHORT_TERM) {
    for (const seed of activeSeeds) {
      for (const days of SHORT_TERM_DAY_COUNTS) {
        const match = findNearestCandle(seed.ms + days * MS_PER_DAY, snapTolerance);
        if (match) {
          addMarker(match, "SHORT_TERM", `${days}d`);
        }
      }
    }
  }

  // 3. LONG-DURATION CYCLES (Violet #7C3AED): 120, 144, 180, 270, 360d + multi-year structural marks
  if (toggles.LONG_DURATION) {
    for (const seed of activeSeeds) {
      for (const days of LONG_DURATION_DAY_COUNTS) {
        const match = findNearestCandle(seed.ms + days * MS_PER_DAY, snapTolerance);
        if (match) {
          addMarker(match, "LONG_DURATION", `${days}d`);
        }
      }
      for (const cyc of MULTI_YEAR_LONG_CYCLES) {
        const match = findNearestCandle(seed.ms + cyc.days * MS_PER_DAY, snapTolerance);
        if (match) {
          addMarker(match, "LONG_DURATION", cyc.tag);
        }
      }
    }
  }

  // 4. ANNIVERSARY DATES (Blue #2563EB): +365 / +730 / +1095d multi-year echoes (±1-2d snap)
  if (toggles.ANNIVERSARY) {
    for (const seed of activeSeeds) {
      const seedDate = new Date(seed.ms);
      const seedYr = seedDate.getUTCFullYear();
      const firstYr = new Date(minMs).getUTCFullYear();
      const lastYr = new Date(maxMs).getUTCFullYear();

      // Forward multi-year anniversaries (+365, +730, +1095, ...)
      for (let yrOffset = 1; seedYr + yrOffset <= lastYr + 1; yrOffset++) {
        // Use exact calendar anniversary date (aligns with +365/+730/+1095 within ±1d on leap years)
        const targetMs = Date.UTC(
          seedYr + yrOffset,
          seedDate.getUTCMonth(),
          seedDate.getUTCDate()
        );
        const match = findNearestCandle(targetMs, snapTolerance);
        if (match) {
          addMarker(match, "ANNIVERSARY", `${yrOffset}Y Anniv`);
        }
      }

      // Backward historical anniversaries if a manual seed is placed on a later swing
      if (hasManualSeeds) {
        for (let yrOffset = 1; seedYr - yrOffset >= firstYr - 1; yrOffset++) {
          const targetMs = Date.UTC(
            seedYr - yrOffset,
            seedDate.getUTCMonth(),
            seedDate.getUTCDate()
          );
          const match = findNearestCandle(targetMs, snapTolerance);
          if (match) {
            addMarker(match, "ANNIVERSARY", `-${yrOffset}Y Anniv`);
          }
        }
      }
    }
  }

  // 5. CUSTOM PINNED DATES (Teal #0D9488)
  if (toggles.CUSTOM_PINNED && customPinnedDates.length > 0) {
    for (const pin of customPinnedDates) {
      const ms = parseISODateUTC(pin.date);
      if (ms === null) continue;
      const match = findNearestCandle(ms, snapTolerance);
      if (match) {
        addMarker(match, "CUSTOM_PINNED", pin.label || "Pin");
      }
    }
  }

  return Array.from(markerMap.values()).sort((a, b) => a.gridCol - b.gridCol);
}
