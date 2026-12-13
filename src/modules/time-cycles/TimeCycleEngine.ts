import { CandleData, ManualSeedPoint } from "../../types/gann";
import { getTimeframeMinutes } from "../../utils/indianInstrumentFilter";

export type XAxisTimeMode = "T_PLUS_ONLY" | "CALENDAR_DATES" | "T_PLUS_KEY_DATES";

export type ImportantDateCategory =
  | "SHORT_TERM"
  | "SEASONAL"
  | "INTERMEDIATE_SEASONAL"
  | "ANNIVERSARY"
  | "LONG_DURATION"
  | "CUSTOM_PINNED";

export type ShortTermRangeId = "D7_14" | "D21_28" | "D28_34";

export interface ShortTermRangeSpec {
  id: ShortTermRangeId;
  label: string;
  shortLabel: string;
  startDay: number;
  endDay: number;
  highlightDay?: number;
  highlightLabel?: string;
  desc: string;
}

export const SHORT_TERM_RANGE_SPECS: ShortTermRangeSpec[] = [
  {
    id: "D7_14",
    label: "7–14d",
    shortLabel: "7–14d",
    startDay: 7,
    endDay: 14,
    desc: "1–2 week minor pullback / counter-trend exhaustion zone",
  },
  {
    id: "D21_28",
    label: "21–28d (~23d 1/16 Yr)",
    shortLabel: "21–28d (~23d)",
    startDay: 21,
    endDay: 28,
    highlightDay: 23,
    highlightLabel: "~23d (1/16 Yr)",
    desc: "3–4 week counter-trend reaction/rally window centered on Gann's ~23-day (1/16th year) rule",
  },
  {
    id: "D28_34",
    label: "28–34d Drift",
    shortLabel: "28–34d Drift",
    startDay: 28,
    endDay: 34,
    highlightDay: 33,
    highlightLabel: "33–34d",
    desc: "28-day to 33–34-day monthly drift & time-overbalance watch zone",
  },
];

export interface ShortTermCorrectionBand {
  id: ShortTermRangeId;
  label: string;
  shortLabel: string;
  seedPrefix: string;
  startCol: number;
  endCol: number;
  startDate: string;
  endDate: string;
  highlightCol?: number;
  highlightLabel?: string;
}

export interface TimeCycleCategorySummary {
  category: ImportantDateCategory;
  count: number;
  nextDate: string;
  nextTag: string;
}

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
  SEASONAL: {
    color: "#059669",
    shortName: "Cardinal",
    label: "Solar Cardinal Dates",
    desc: "Mar 21 (Cardinal 0° Spring Eq), Jun 22 (Cardinal 90° Summer Sol), Sep 23 (Cardinal 180° Fall Eq), Dec 22 (Cardinal 270° Winter Sol)",
  },
  INTERMEDIATE_SEASONAL: {
    color: "#0D9488",
    shortName: "Seasonal",
    label: "Intermediate Seasonal Dates",
    desc: "Jan 5-6 (Seas), Feb 5 (7/8 Yr • 315°), May 6 (1/8 Yr • 45°), Jul 7 (Seas), Aug 8 (3/8 Yr • 135°), Nov 8 (5/8 Yr • 225°)",
  },
  SHORT_TERM: {
    color: "#D97706",
    shortName: "Month Dur",
    label: "Important Month Durations",
    desc: "30d–360d monthly durations (1 Mo..12 Mo with fractions) + ~23d (1/16 Yr) + 7/10/14/20/21 sub-checkpoints",
  },
  LONG_DURATION: {
    color: "#7C3AED",
    shortName: "Circle Deg",
    label: "Circle Degree Dates (° & 1/8)",
    desc: "45° (1/8), 90° (2/8), 120° (1/3), 135° (3/8), 180° (4/8), 225° (5/8), 240° (2/3), 270° (6/8), 315° (7/8), 360° (8/8) + multi-year",
  },
  ANNIVERSARY: {
    color: "#2563EB",
    shortName: "Anniversary",
    label: "Seed & Instrument Anniversaries",
    desc: "Manual seed +365/+730/+1095d echoes + Indian instrument base/listing anniversary offsets",
  },
  CUSTOM_PINNED: {
    color: "#BE185D",
    shortName: "Pinned",
    label: "Custom Pinned Dates",
    desc: "User-added calendar dates",
  },
};

export const SHORT_TERM_DAY_COUNTS = [7, 10, 14, 20, 21, 23, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360];
export const MONTH_DURATION_SPECS: { days: number; tag: string }[] = [
  { days: 7, tag: "7d (1W)" },
  { days: 10, tag: "10d" },
  { days: 14, tag: "14d (2W)" },
  { days: 20, tag: "20d" },
  { days: 21, tag: "21d (3W)" },
  { days: 23, tag: "23d (1/16 Yr)" },
  { days: 30, tag: "1 Mo • 1/12" },
  { days: 60, tag: "2 Mo • 1/6" },
  { days: 90, tag: "3 Mo • 1/4" },
  { days: 120, tag: "4 Mo • 1/3" },
  { days: 150, tag: "5 Mo • 5/12" },
  { days: 180, tag: "6 Mo • 1/2" },
  { days: 210, tag: "7 Mo • 7/12" },
  { days: 240, tag: "8 Mo • 2/3" },
  { days: 270, tag: "9 Mo • 3/4" },
  { days: 300, tag: "10 Mo • 5/6" },
  { days: 330, tag: "11 Mo • 11/12" },
  { days: 360, tag: "12 Mo • 1 Yr" },
];

export const LONG_DURATION_DAY_COUNTS = [45, 90, 120, 135, 144, 180, 225, 240, 270, 315, 360];
export const CIRCLE_DEGREE_SPECS: { days: number; tag: string }[] = [
  { days: 45, tag: "45° (1/8)" },
  { days: 90, tag: "90° (2/8)" },
  { days: 120, tag: "120° (1/3)" },
  { days: 135, tag: "135° (3/8)" },
  { days: 144, tag: "144d (Sq12)" },
  { days: 180, tag: "180° (4/8)" },
  { days: 225, tag: "225° (5/8)" },
  { days: 240, tag: "240° (2/3)" },
  { days: 270, tag: "270° (6/8)" },
  { days: 315, tag: "315° (7/8)" },
  { days: 360, tag: "360° (8/8)" },
];

export const MULTI_YEAR_LONG_CYCLES: { days: number; tag: string }[] = [
  { days: 540, tag: "540d (1.5Y)" },
  { days: 720, tag: "720d (2Y)" },
  { days: 1080, tag: "1080d (3Y)" },
  { days: 1800, tag: "1800d (5Y)" },
  { days: 2555, tag: "7Y Cyc" },
  { days: 3650, tag: "10Y Cyc" },
];

export interface NaturalSeasonalPeriod {
  fraction: string;
  spanLabel: string;
  startMonth: number;
  startDay: number;
  endMonth: number;
  endDay: number;
  boundaryTag: string;
}

/**
 * W.D. Gann "Time Periods, Seasonal and Yearly" — March 21-anchored natural seasonal spans
 * dividing the solar year into 1/8, 1/4, 1/3, 3/8, 1/2, 5/8, 2/3, 7/8, and 1 full seasonal year.
 */
export const NATURAL_SEASONAL_PERIODS: NaturalSeasonalPeriod[] = [
  { fraction: "1/8", spanLabel: "Mar 21–May 5", startMonth: 3, startDay: 21, endMonth: 5, endDay: 5, boundaryTag: "May 6 (1/8 Yr • 45°)" },
  { fraction: "1/4", spanLabel: "May 6–Jun 20", startMonth: 5, startDay: 6, endMonth: 6, endDay: 20, boundaryTag: "Cardinal 90° Summer Sol" },
  { fraction: "1/3", spanLabel: "Jun 21–Jul 23", startMonth: 6, startDay: 21, endMonth: 7, endDay: 23, boundaryTag: "Jul 23 (1/3 Yr)" },
  { fraction: "3/8", spanLabel: "Jul 24–Aug 8", startMonth: 7, startDay: 24, endMonth: 8, endDay: 8, boundaryTag: "Aug 8 (3/8 Yr • 135°)" },
  { fraction: "1/2", spanLabel: "Aug 9–Sep 23", startMonth: 8, startDay: 9, endMonth: 9, endDay: 23, boundaryTag: "Cardinal 180° Fall Eq" },
  { fraction: "5/8", spanLabel: "Sep 24–Nov 8", startMonth: 9, startDay: 24, endMonth: 11, endDay: 8, boundaryTag: "Nov 8 (5/8 Yr • 225°)" },
  { fraction: "2/3", spanLabel: "Nov 8–Nov 22", startMonth: 11, startDay: 8, endMonth: 11, endDay: 22, boundaryTag: "Nov 22 (2/3 Yr)" },
  { fraction: "7/8", spanLabel: "Nov 23–Feb 4", startMonth: 11, startDay: 23, endMonth: 2, endDay: 4, boundaryTag: "Feb 5 (7/8 Yr • 315°)" },
  { fraction: "1", spanLabel: "Feb 5–Mar 20", startMonth: 2, startDay: 5, endMonth: 3, endDay: 20, boundaryTag: "Mar 20 (1 Yr)" },
];

export const SEASONAL_MONTH_DAYS: {
  month: number;
  day: number;
  kind: "CARDINAL" | "INTERMEDIATE" | "NATURAL_BOUNDARY";
  tag: string;
}[] = [
  // Solar Cardinal Dates (#059669 Emerald)
  { month: 3, day: 21, kind: "CARDINAL", tag: "Cardinal 0° Spring Eq" },
  { month: 6, day: 22, kind: "CARDINAL", tag: "Cardinal 90° Summer Sol" },
  { month: 9, day: 23, kind: "CARDINAL", tag: "Cardinal 180° Fall Eq" },
  { month: 12, day: 22, kind: "CARDINAL", tag: "Cardinal 270° Winter Sol" },
  // Intermediate Seasonal Dates (#0D9488 Teal)
  { month: 1, day: 5, kind: "INTERMEDIATE", tag: "Jan 5-6 (Seas)" },
  { month: 2, day: 5, kind: "INTERMEDIATE", tag: "Feb 5 (7/8 Yr • 315°)" },
  { month: 5, day: 6, kind: "INTERMEDIATE", tag: "May 6 (1/8 Yr • 45°)" },
  { month: 7, day: 7, kind: "INTERMEDIATE", tag: "Jul 7 (Seas)" },
  { month: 7, day: 23, kind: "NATURAL_BOUNDARY", tag: "Jul 23 (1/3 Yr)" },
  { month: 8, day: 8, kind: "INTERMEDIATE", tag: "Aug 8 (3/8 Yr • 135°)" },
  { month: 11, day: 8, kind: "INTERMEDIATE", tag: "Nov 8 (5/8 Yr • 225°)" },
  { month: 11, day: 22, kind: "NATURAL_BOUNDARY", tag: "Nov 22 (2/3 Yr)" },
];

export interface InstrumentAnniversaryBase {
  symbolKey: string;
  month: number;
  day: number;
  baseYear: number;
  tag: string;
  description: string;
}

/**
 * Authenticated Indian market instrument incorporation / listing / base anniversary dates
 * (NSE/BSE broad indices, MCX energy, MCX base metals — strictly excluding gold, silver, and bullion).
 */
export const INDIAN_INSTRUMENT_ANNIVERSARY_BASES: Record<string, InstrumentAnniversaryBase[]> = {
  "NIFTY 50": [
    { symbolKey: "NIFTY 50", month: 11, day: 3, baseYear: 1995, tag: "NIFTY Base Anniv", description: "NSE Nifty 50 Base Date (Nov 3, 1995)" },
    { symbolKey: "NIFTY 50", month: 4, day: 22, baseYear: 1996, tag: "NIFTY List Anniv", description: "NSE Nifty 50 Launch Date (Apr 22, 1996)" },
  ],
  "BANKNIFTY": [
    { symbolKey: "BANKNIFTY", month: 1, day: 1, baseYear: 2000, tag: "BNF Base Anniv", description: "Nifty Bank Base Date (Jan 1, 2000)" },
    { symbolKey: "BANKNIFTY", month: 9, day: 15, baseYear: 2003, tag: "BNF List Anniv", description: "Nifty Bank Launch Date (Sep 15, 2003)" },
  ],
  "SENSEX": [
    { symbolKey: "SENSEX", month: 1, day: 1, baseYear: 1986, tag: "SENSEX List Anniv", description: "BSE Sensex Launch Date (Jan 1, 1986)" },
  ],
  "CRUDEOIL": [
    { symbolKey: "CRUDEOIL", month: 2, day: 9, baseYear: 2005, tag: "Crude List Anniv", description: "MCX Crude Oil Launch Date (Feb 9, 2005)" },
  ],
  "NATURALGAS": [
    { symbolKey: "NATURALGAS", month: 7, day: 4, baseYear: 2006, tag: "NatGas List Anniv", description: "MCX Natural Gas Launch Date (Jul 4, 2006)" },
  ],
  "COPPER": [
    { symbolKey: "COPPER", month: 5, day: 16, baseYear: 2005, tag: "Copper List Anniv", description: "MCX Copper Launch Date (May 16, 2005)" },
  ],
  "ZINC": [
    { symbolKey: "ZINC", month: 8, day: 1, baseYear: 2006, tag: "Zinc List Anniv", description: "MCX Zinc Launch Date (Aug 1, 2006)" },
  ],
  "ALUMINIUM": [
    { symbolKey: "ALUMINIUM", month: 5, day: 29, baseYear: 2006, tag: "Alum List Anniv", description: "MCX Aluminium Launch Date (May 29, 2006)" },
  ],
  "LEAD": [
    { symbolKey: "LEAD", month: 11, day: 10, baseYear: 2006, tag: "Lead List Anniv", description: "MCX Lead Launch Date (Nov 10, 2006)" },
  ],
};

const BULLION_BLOCKLIST_RE = /\b(GOLD|SILVER|BULLION|XAU|XAG|GOLDM|GOLDGUINEA|GOLDPETAL|SILVERM|SILVERMIC)\b/i;

export function getInstrumentAnniversaryBases(symbol?: string): InstrumentAnniversaryBase[] {
  const norm = (symbol || "NIFTY 50").trim().toUpperCase();
  if (BULLION_BLOCKLIST_RE.test(norm)) return [];
  if (INDIAN_INSTRUMENT_ANNIVERSARY_BASES[norm]) {
    return INDIAN_INSTRUMENT_ANNIVERSARY_BASES[norm];
  }
  if (norm.includes("NIFTY") && norm.includes("BANK")) return INDIAN_INSTRUMENT_ANNIVERSARY_BASES["BANKNIFTY"];
  if (norm.includes("NIFTY")) return INDIAN_INSTRUMENT_ANNIVERSARY_BASES["NIFTY 50"];
  if (norm.includes("SENSEX")) return INDIAN_INSTRUMENT_ANNIVERSARY_BASES["SENSEX"];
  if (norm.includes("CRUDE")) return INDIAN_INSTRUMENT_ANNIVERSARY_BASES["CRUDEOIL"];
  if (norm.includes("NATURAL") || norm.includes("NATGAS")) return INDIAN_INSTRUMENT_ANNIVERSARY_BASES["NATURALGAS"];
  if (norm.includes("COPPER")) return INDIAN_INSTRUMENT_ANNIVERSARY_BASES["COPPER"];
  if (norm.includes("ZINC")) return INDIAN_INSTRUMENT_ANNIVERSARY_BASES["ZINC"];
  if (norm.includes("ALUM")) return INDIAN_INSTRUMENT_ANNIVERSARY_BASES["ALUMINIUM"];
  if (norm.includes("LEAD")) return INDIAN_INSTRUMENT_ANNIVERSARY_BASES["LEAD"];
  return [];
}

// Display priority when multiple categories land on the same bar or collide on axis pills
export const CATEGORY_PRIORITY: Record<ImportantDateCategory, number> = {
  CUSTOM_PINNED: 6,
  ANNIVERSARY: 5,
  SEASONAL: 4,
  LONG_DURATION: 3,
  INTERMEDIATE_SEASONAL: 2,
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

function parseWallClockMs(ts: string | undefined): number | null {
  if (!ts) return null;
  const trimmed = ts.trim();
  const ymd = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (ymd) {
    const y = parseInt(ymd[1], 10);
    const mo = parseInt(ymd[2], 10) - 1;
    const d = parseInt(ymd[3], 10);
    const hh = ymd[4] ? parseInt(ymd[4], 10) : 0;
    const mi = ymd[5] ? parseInt(ymd[5], 10) : 0;
    const ss = ymd[6] ? parseInt(ymd[6], 10) : 0;
    const ms = Date.UTC(y, mo, d, hh, mi, ss);
    return Number.isFinite(ms) ? ms : null;
  }
  return parseISODateUTC(trimmed);
}

function formatWallClockDateTime(ms: number): string {
  const dt = new Date(ms);
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  const hh = String(dt.getUTCHours()).padStart(2, "0");
  const mi = String(dt.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

/**
 * Resolves the exact Calendar Date (or Date + HH:MM for intraday) string for any grid column >= 0
 * using O(log n) binary search, extrapolating cleanly into future columns beyond the latest bar.
 */
export function resolveDateForGridCol(
  candles: CandleData[],
  gridCol: number,
  timePerUnit: string = "1D"
): string {
  if (!candles || candles.length === 0 || gridCol < 0) {
    return `T+${Math.max(0, Math.round(gridCol))}`;
  }

  const tfMinutes = getTimeframeMinutes(timePerUnit) ?? 1440;
  const isIntraday = tfMinutes < 1440;

  let lo = 0;
  let hi = candles.length - 1;
  let bestIdx = 0;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cCol = candles[mid].gridCol;
    if (cCol === gridCol) {
      if (isIntraday) {
        const wc = parseWallClockMs(candles[mid].timestamp);
        return wc !== null ? formatWallClockDateTime(wc) : candles[mid].timestamp.slice(0, 16);
      }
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
    if (isIntraday) {
      const wc = parseWallClockMs(nextCandle.timestamp);
      return wc !== null ? formatWallClockDateTime(wc) : nextCandle.timestamp.slice(0, 16);
    }
    const ms = parseISODateUTC(nextCandle.timestamp);
    return ms !== null ? formatISODateUTC(ms) : nextCandle.timestamp.slice(0, 10);
  }

  const diffCols = Math.round(gridCol - baseCandle.gridCol);
  if (isIntraday) {
    const baseWc = parseWallClockMs(baseCandle.timestamp);
    if (baseWc === null) return baseCandle.timestamp.slice(0, 16);
    if (diffCols === 0) return formatWallClockDateTime(baseWc);
    return formatWallClockDateTime(baseWc + diffCols * tfMinutes * 60_000);
  }

  const baseMs = parseISODateUTC(baseCandle.timestamp);
  if (diffCols === 0 || baseMs === null) {
    return baseMs !== null ? formatISODateUTC(baseMs) : baseCandle.timestamp.slice(0, 10);
  }

  // Exact calendar-column scaling: 1D uses 1.0 calendar day per column (natural calendar grid)
  const daysPerCol = isMonthlyTimeframe(timePerUnit)
    ? 30.4375
    : isWeeklyTimeframe(timePerUnit)
    ? 7
    : 1.0;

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
  activeSymbol?: string;
}): ImportantDateMarker[] {
  const { candles, lowestSeed, highestSeed, toggles, customPinnedDates, timePerUnit, activeSymbol } = params;
  if (!candles || candles.length === 0) return [];

  const anyEnabled =
    toggles.SHORT_TERM ||
    toggles.SEASONAL ||
    toggles.INTERMEDIATE_SEASONAL ||
    toggles.ANNIVERSARY ||
    toggles.LONG_DURATION ||
    toggles.CUSTOM_PINNED;
  if (!anyEnabled) return [];

  // Build parsed timestamp table once: O(n), deduplicating intraday bars to the session-open bar per day
  const parsedCandles: { col: number; date: string; ms: number }[] = [];
  let lastAddedDayMs = -1;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (c.gridCol < 0) continue;
    const ms = parseISODateUTC(c.timestamp);
    if (ms !== null) {
      if (ms === lastAddedDayMs) continue; // Keep session-open bar for each calendar day
      lastAddedDayMs = ms;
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

  // 1a. SOLAR CARDINAL DATES (Emerald #059669): Mar 21 (0°), Jun 22 (90°), Sep 23 (180°), Dec 22 (270°)
  // 1b. INTERMEDIATE SEASONAL DATES (Teal #0D9488): Jan 5-6, Feb 5 (7/8 • 315°), May 6 (1/8 • 45°), Jul 7, Aug 8 (3/8 • 135°), Nov 8 (5/8 • 225°)
  if (toggles.SEASONAL || toggles.INTERMEDIATE_SEASONAL) {
    const startYear = new Date(minMs).getUTCFullYear();
    const endYear = new Date(maxMs).getUTCFullYear();
    for (let yr = startYear; yr <= endYear; yr++) {
      for (const s of SEASONAL_MONTH_DAYS) {
        const isCardinal = s.kind === "CARDINAL";
        if (isCardinal && !toggles.SEASONAL) continue;
        if (!isCardinal && !toggles.INTERMEDIATE_SEASONAL) continue;
        const targetMs = Date.UTC(yr, s.month - 1, s.day);
        const match = findNearestCandle(targetMs, snapTolerance);
        if (match) {
          addMarker(match, isCardinal ? "SEASONAL" : "INTERMEDIATE_SEASONAL", s.tag);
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

  // 2. IMPORTANT MONTH DURATIONS (Amber #D97706): 30d..360d monthly steps + 23d (1/16 Yr) + 7/10/14/20/21 sub-checkpoints
  if (toggles.SHORT_TERM) {
    for (const seed of activeSeeds) {
      for (const spec of MONTH_DURATION_SPECS) {
        const match = findNearestCandle(seed.ms + spec.days * MS_PER_DAY, snapTolerance);
        if (match) {
          addMarker(match, "SHORT_TERM", spec.tag);
        }
      }
    }
  }

  // 3. CIRCLE DEGREE DATES (Violet #7C3AED): 45° (1/8) .. 360° (8/8) + 144d + multi-year structural marks
  if (toggles.LONG_DURATION) {
    for (const seed of activeSeeds) {
      for (const spec of CIRCLE_DEGREE_SPECS) {
        const match = findNearestCandle(seed.ms + spec.days * MS_PER_DAY, snapTolerance);
        if (match) {
          addMarker(match, "LONG_DURATION", spec.tag);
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

  // 4. ANNIVERSARY DATES (Blue #2563EB):
  //    (a) Manual-seed +365/+730/+1095d multi-year echoes
  //    (b) Indian instrument incorporation / listing / base anniversary offsets (excluding bullion)
  if (toggles.ANNIVERSARY) {
    const firstYr = new Date(minMs).getUTCFullYear();
    const lastYr = new Date(maxMs).getUTCFullYear();

    for (const seed of activeSeeds) {
      const seedDate = new Date(seed.ms);
      const seedYr = seedDate.getUTCFullYear();

      // Forward multi-year anniversaries (+365, +730, +1095, ...)
      for (let yrOffset = 1; seedYr + yrOffset <= lastYr + 1; yrOffset++) {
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

    // Instrument incorporation / listing / base anniversary offsets across loaded years
    const instBases = getInstrumentAnniversaryBases(activeSymbol);
    for (const base of instBases) {
      const startAnnivYr = Math.max(firstYr, base.baseYear);
      for (let yr = startAnnivYr; yr <= lastYr; yr++) {
        const targetMs = Date.UTC(yr, base.month - 1, base.day);
        const match = findNearestCandle(targetMs, snapTolerance);
        if (match) {
          const age = yr - base.baseYear;
          const ageSuffix = age > 0 ? ` (${age}Y)` : " (Base)";
          addMarker(match, "ANNIVERSARY", `${base.tag}${ageSuffix}`);
        }
      }
    }
  }

  // 5. CUSTOM PINNED DATES (Rose #BE185D)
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

/**
 * Computes shaded Short-Term Correction Day-Range Bands (7-14d, 21-28d with ~23d 1/16 Yr highlight, 28-34d drift)
 * anchored strictly read-only to active manual seeds (or origin bar fallback) in Quadrant I (+x >= 0).
 */
export function computeShortTermCorrectionBands(params: {
  candles: CandleData[];
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  activeRanges: Record<ShortTermRangeId, boolean>;
  timePerUnit?: string;
}): ShortTermCorrectionBand[] {
  const { candles, lowestSeed, highestSeed, activeRanges, timePerUnit } = params;
  if (!candles || candles.length === 0) return [];

  const enabledSpecs = SHORT_TERM_RANGE_SPECS.filter((spec) => activeRanges[spec.id]);
  if (enabledSpecs.length === 0) return [];

  const parsedCandles: { col: number; date: string; ms: number }[] = [];
  let lastBandDayMs = -1;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (c.gridCol < 0) continue;
    const ms = parseISODateUTC(c.timestamp);
    if (ms !== null) {
      if (ms === lastBandDayMs) continue; // Keep session-open bar for each calendar day
      lastBandDayMs = ms;
      parsedCandles.push({ col: c.gridCol, date: formatISODateUTC(ms), ms });
    }
  }
  if (parsedCandles.length === 0) return [];

  const lastBar = parsedCandles[parsedCandles.length - 1];
  const tfMin = getTimeframeMinutes(timePerUnit || "1D") ?? 1440;
  const daysPerCol = isMonthlyTimeframe(timePerUnit)
    ? 30.4375
    : isWeeklyTimeframe(timePerUnit)
    ? 7
    : tfMin < 1440
    ? 1 / Math.max(1, Math.round(375 / tfMin))
    : 1.0;

  // Map any target timestamp (past or future projection) to a non-negative Quadrant I gridCol
  const resolveColForMs = (targetMs: number): { col: number; date: string } => {
    if (targetMs <= lastBar.ms) {
      let lo = 0;
      let hi = parsedCandles.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (parsedCandles[mid].ms < targetMs) lo = mid + 1;
        else hi = mid;
      }
      let best = parsedCandles[lo];
      if (lo > 0 && Math.abs(parsedCandles[lo - 1].ms - targetMs) < Math.abs(best.ms - targetMs)) {
        best = parsedCandles[lo - 1];
      }
      return { col: Math.max(0, best.col), date: best.date };
    }
    const extraDays = (targetMs - lastBar.ms) / MS_PER_DAY;
    const projectedCol = Math.max(0, Math.round(lastBar.col + extraDays / daysPerCol));
    return { col: projectedCol, date: formatISODateUTC(targetMs) };
  };

  const seeds: { ms: number; prefix: string }[] = [];
  if (lowestSeed?.date) {
    const ms = parseISODateUTC(lowestSeed.date);
    if (ms !== null) seeds.push({ ms, prefix: "L" });
  }
  if (highestSeed?.date) {
    const ms = parseISODateUTC(highestSeed.date);
    if (ms !== null) seeds.push({ ms, prefix: "H" });
  }
  if (seeds.length === 0) {
    seeds.push({ ms: parsedCandles[0].ms, prefix: "O" });
  }

  const bands: ShortTermCorrectionBand[] = [];
  for (const seed of seeds) {
    for (const spec of enabledSpecs) {
      const startRes = resolveColForMs(seed.ms + spec.startDay * MS_PER_DAY);
      const endRes = resolveColForMs(seed.ms + spec.endDay * MS_PER_DAY);
      const startCol = Math.min(startRes.col, endRes.col);
      const endCol = Math.max(startRes.col + 1, endRes.col);

      let highlightCol: number | undefined;
      if (spec.highlightDay !== undefined) {
        highlightCol = resolveColForMs(seed.ms + spec.highlightDay * MS_PER_DAY).col;
      }

      bands.push({
        id: spec.id,
        label: spec.label,
        shortLabel: spec.shortLabel,
        seedPrefix: seed.prefix,
        startCol,
        endCol,
        startDate: startRes.date,
        endDate: endRes.date,
        highlightCol,
        highlightLabel: spec.highlightLabel,
      });
    }
  }

  return bands;
}

/**
 * Computes per-category live match counts and next/latest key date for the Visual Time-Cycle Master Table.
 */
export function computeTimeCycleTableSummary(
  markers: ImportantDateMarker[]
): Record<ImportantDateCategory, TimeCycleCategorySummary> {
  const categories: ImportantDateCategory[] = [
    "SEASONAL",
    "INTERMEDIATE_SEASONAL",
    "LONG_DURATION",
    "SHORT_TERM",
    "ANNIVERSARY",
    "CUSTOM_PINNED",
  ];

  const result = {} as Record<ImportantDateCategory, TimeCycleCategorySummary>;
  for (const cat of categories) {
    result[cat] = { category: cat, count: 0, nextDate: "—", nextTag: "" };
  }

  for (const m of markers) {
    const seen = new Set<ImportantDateCategory>();
    for (const e of m.entries) {
      if (!seen.has(e.category)) {
        seen.add(e.category);
        result[e.category].count += 1;
        // Track latest chronological matched bar date & tag in dataset
        result[e.category].nextDate = m.shortDate;
        result[e.category].nextTag = e.tag;
      }
    }
  }

  return result;
}
