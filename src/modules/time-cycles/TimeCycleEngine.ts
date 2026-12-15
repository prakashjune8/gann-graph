import { CandleData, ManualSeedPoint } from "../../types/gann";
import { getTimeframeMinutes } from "../../utils/indianInstrumentFilter";
import { TieredSeed, isSeedVisibleOnTimeframe, isHTFTimeframe } from "../manual-seeds";

export type XAxisTimeMode = "T_PLUS_ONLY" | "CALENDAR_DATES";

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

export type MonthlyImportantMode = "CORE_10" | "FIXED_MONTHLY" | "FULL_12_MONTH";

export type MonthlyZoneToggles = Record<MonthlyImportantMode, boolean>;

export const DEFAULT_MONTHLY_ZONE_TOGGLES: MonthlyZoneToggles = {
  CORE_10: false,
  FIXED_MONTHLY: false,
  FULL_12_MONTH: false,
};

export interface MonthlyImportantBand {
  id: string;
  mode: MonthlyImportantMode;
  windowKind: "EARLY" | "MID" | "END";
  tier?: "MAJOR" | "HIGH" | "MODERATE";
  label: string;       // e.g. "Apr 1–3" or "Mar 21 Eq"
  shortLabel: string;  // e.g. "1–3", "14–16", "28–30"
  startCol: number;
  endCol: number;
  startDate: string;   // YYYY-MM-DD
  endDate: string;     // YYYY-MM-DD
  isUpcoming: boolean; // true if window overlaps or is after the latest 1D candle
}

export interface GannMonthlyChangeSpec {
  month: number; // 1..12
  monthName: string;
  priority: "MAJOR" | "HIGH" | "MODERATE";
  windows: {
    d1: number;
    d2: number;
    shortLabel: string;
    tier: "MAJOR" | "HIGH" | "MODERATE";
  }[];
}

export const GANN_12_MONTH_CHANGE_TABLE: GannMonthlyChangeSpec[] = [
  {
    month: 1,
    monthName: "Jan",
    priority: "HIGH",
    windows: [
      { d1: 2, d2: 10, shortLabel: "2–10", tier: "HIGH" },
      { d1: 19, d2: 24, shortLabel: "19–24", tier: "MODERATE" },
    ],
  },
  {
    month: 2,
    monthName: "Feb",
    priority: "HIGH",
    windows: [
      { d1: 3, d2: 10, shortLabel: "3–10", tier: "HIGH" },
      { d1: 19, d2: 25, shortLabel: "19–25", tier: "MODERATE" },
    ],
  },
  {
    month: 3,
    monthName: "Mar",
    priority: "MAJOR",
    windows: [{ d1: 20, d2: 27, shortLabel: "20–27 Eq", tier: "MAJOR" }],
  },
  {
    month: 4,
    monthName: "Apr",
    priority: "MODERATE",
    windows: [
      { d1: 7, d2: 12, shortLabel: "7–12", tier: "MODERATE" },
      { d1: 20, d2: 25, shortLabel: "20–25", tier: "MODERATE" },
    ],
  },
  {
    month: 5,
    monthName: "May",
    priority: "HIGH",
    windows: [
      { d1: 3, d2: 10, shortLabel: "3–10", tier: "HIGH" },
      { d1: 21, d2: 28, shortLabel: "21–28", tier: "MODERATE" },
    ],
  },
  {
    month: 6,
    monthName: "Jun",
    priority: "MAJOR",
    windows: [
      { d1: 10, d2: 15, shortLabel: "10–15", tier: "MODERATE" },
      { d1: 21, d2: 27, shortLabel: "21–27 Sol", tier: "MAJOR" },
    ],
  },
  {
    month: 7,
    monthName: "Jul",
    priority: "HIGH",
    windows: [
      { d1: 7, d2: 10, shortLabel: "7–10", tier: "HIGH" },
      { d1: 21, d2: 25, shortLabel: "21–25", tier: "MODERATE" },
    ],
  },
  {
    month: 8,
    monthName: "Aug",
    priority: "HIGH",
    windows: [
      { d1: 8, d2: 14, shortLabel: "8–14", tier: "HIGH" },
      { d1: 20, d2: 28, shortLabel: "20–28", tier: "MODERATE" },
    ],
  },
  {
    month: 9,
    monthName: "Sep",
    priority: "MAJOR",
    windows: [
      { d1: 3, d2: 10, shortLabel: "3–10", tier: "HIGH" },
      { d1: 21, d2: 28, shortLabel: "21–28 Eq", tier: "MAJOR" },
    ],
  },
  {
    month: 10,
    monthName: "Oct",
    priority: "HIGH",
    windows: [
      { d1: 7, d2: 12, shortLabel: "7–12", tier: "MODERATE" },
      { d1: 20, d2: 28, shortLabel: "20–28", tier: "HIGH" },
    ],
  },
  {
    month: 11,
    monthName: "Nov",
    priority: "HIGH",
    windows: [
      { d1: 3, d2: 11, shortLabel: "3–11", tier: "HIGH" },
      { d1: 20, d2: 25, shortLabel: "20–25", tier: "MODERATE" },
    ],
  },
  {
    month: 12,
    monthName: "Dec",
    priority: "MAJOR",
    windows: [
      { d1: 7, d2: 12, shortLabel: "7–12", tier: "MODERATE" },
      { d1: 20, d2: 27, shortLabel: "20–27 Sol", tier: "MAJOR" },
    ],
  },
];

export const GANN_CORE_10_SEASONAL_WINDOWS: {
  month: number;
  d1: number;
  d2: number;
  shortLabel: string;
  tier: "MAJOR" | "HIGH";
}[] = [
  { month: 1, d1: 5, d2: 6, shortLabel: "5–6", tier: "HIGH" },
  { month: 2, d1: 4, d2: 6, shortLabel: "Feb 5", tier: "HIGH" },
  { month: 3, d1: 20, d2: 22, shortLabel: "21 Eq", tier: "MAJOR" },
  { month: 5, d1: 5, d2: 7, shortLabel: "May 6", tier: "HIGH" },
  { month: 6, d1: 20, d2: 22, shortLabel: "21 Sol", tier: "MAJOR" },
  { month: 7, d1: 6, d2: 8, shortLabel: "Jul 7", tier: "HIGH" },
  { month: 8, d1: 7, d2: 9, shortLabel: "Aug 8", tier: "HIGH" },
  { month: 9, d1: 22, d2: 24, shortLabel: "23 Eq", tier: "MAJOR" },
  { month: 11, d1: 7, d2: 9, shortLabel: "Nov 8", tier: "HIGH" },
  { month: 12, d1: 20, d2: 22, shortLabel: "21 Sol", tier: "MAJOR" },
];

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
  pillTag?: string;
  sourceKey?: string;
}

export interface ImportantDateMarker {
  gridCol: number;
  date: string;      // YYYY-MM-DD
  shortDate: string; // e.g. "21 Mar '24"
  category: ImportantDateCategory;
  categoryName: string;
  color: string;
  tag: string;       // Full badge tag, e.g. "Cardinal 0° Spring Eq"
  pillTag?: string;  // Compact X-axis pill tag, e.g. "0° Eq", "90° Sol", "180° Eq", "270° Sol"
  confluenceCount?: number; // True distinct-source confluence count (same-seed alias pairs count once)
  entries: ImportantDateEntry[]; // All matching categories on this bar (confluence-safe)
}

export const IMPORTANT_DATE_COLORS: Record<
  ImportantDateCategory,
  { color: string; shortName: string; label: string; desc: string }
> = {
  SEASONAL: {
    color: "#047857",
    shortName: "Cardinal",
    label: "Solar Cardinal Dates",
    desc: "Astronomical IST Equinoxes & Solstices (Meeus): 0° Spring Eq (Mar 20–21), 90° Summer Sol (Jun 21), 180° Fall Eq (Sep 22–23), 270° Winter Sol (Dec 21–22)",
  },
  INTERMEDIATE_SEASONAL: {
    color: "#0E7490",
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
    desc: "45° (1/8), 90° (2/8), 120° (1/3), 135° (3/8), 144d (Sq12), 180° (4/8), 225° (5/8), 240° (2/3), 270° (6/8), 315° (7/8), 360° (8/8) + 540d (1.5Y), 720d (2Y), 1080d (3Y), 1800d (5Y), 2520d (7×360°), 3600d (10×360°)",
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
export const CIRCLE_DEGREE_SPECS: { days: number; tag: string; pillTag: string }[] = [
  { days: 45, tag: "45° (1/8)", pillTag: "45°" },
  { days: 90, tag: "90° (2/8)", pillTag: "90°" },
  { days: 120, tag: "120° (1/3)", pillTag: "120°" },
  { days: 135, tag: "135° (3/8)", pillTag: "135°" },
  { days: 144, tag: "144d (Sq12)", pillTag: "144d" },
  { days: 180, tag: "180° (4/8)", pillTag: "180°" },
  { days: 225, tag: "225° (5/8)", pillTag: "225°" },
  { days: 240, tag: "240° (2/3)", pillTag: "240°" },
  { days: 270, tag: "270° (6/8)", pillTag: "270°" },
  { days: 315, tag: "315° (7/8)", pillTag: "315°" },
  { days: 360, tag: "360° (8/8)", pillTag: "360°" },
];

export const MULTI_YEAR_LONG_CYCLES: { days: number; tag: string; pillTag: string }[] = [
  { days: 540, tag: "540d (1.5Y)", pillTag: "1.5Y" },
  { days: 720, tag: "720d (2Y)", pillTag: "2Y" },
  { days: 1080, tag: "1080d (3Y)", pillTag: "3Y" },
  { days: 1800, tag: "1800d (5Y)", pillTag: "5Y" },
  { days: 2520, tag: "2520d (7×360°)", pillTag: "7×360°" },
  { days: 3600, tag: "3600d (10×360°)", pillTag: "10×360°" },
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

const IST_OFFSET_MS = 330 * 60_000;
const EXPLICIT_TZ_RE = /(?:Z|[+-]\d{2}:?\d{2})$/i;

/**
 * Parses YYYY-MM-DD, YYYY/MM/DD, ISO timestamps (with optional Z/offset projected to IST), or DD-MM-YYYY into UTC midnight ms.
 */
export function parseISODateUTC(dateStr: string | undefined): number | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();

  // Explicit UTC/offset ISO timestamp -> project to IST (+05:30) before reading calendar date (P1-7)
  if (EXPLICIT_TZ_RE.test(trimmed)) {
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) {
      const ist = new Date(parsed + IST_OFFSET_MS);
      return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
    }
  }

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

  // Explicit UTC/offset ISO timestamp -> project to IST (+05:30) wall-clock ms (P1-7)
  if (EXPLICIT_TZ_RE.test(trimmed)) {
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) {
      return parsed + IST_OFFSET_MS;
    }
  }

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

  // DD-MM-YYYY HH:MM(:SS) Indian format support (P1-7)
  const dmy = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (dmy) {
    const d = parseInt(dmy[1], 10);
    const mo = parseInt(dmy[2], 10) - 1;
    const y = parseInt(dmy[3], 10);
    const hh = dmy[4] ? parseInt(dmy[4], 10) : 0;
    const mi = dmy[5] ? parseInt(dmy[5], 10) : 0;
    const ss = dmy[6] ? parseInt(dmy[6], 10) : 0;
    const ms = Date.UTC(y, mo, d, hh, mi, ss);
    return Number.isFinite(ms) ? ms : null;
  }

  return parseISODateUTC(trimmed);
}

/**
 * Detects whether an intraday series belongs to MCX (09:00–23:30 IST) vs NSE/BSE (09:15–15:30 IST)
 * by inspecting recent candle wall-clock times (cached per candles array reference via WeakMap).
 */
const mcxSessionCache = new WeakMap<CandleData[], boolean>();
function detectMcxIntradaySession(candles: CandleData[]): boolean {
  const cached = mcxSessionCache.get(candles);
  if (cached !== undefined) return cached;
  const start = Math.max(0, candles.length - 80);
  let isMcx = false;
  for (let i = start; i < candles.length; i++) {
    const wc = parseWallClockMs(candles[i]?.timestamp);
    if (wc === null) continue;
    const dt = new Date(wc);
    const mins = dt.getUTCHours() * 60 + dt.getUTCMinutes();
    if (mins >= 16 * 60 || (mins >= 9 * 60 && mins < 9 * 60 + 15)) {
      isMcx = true;
      break;
    }
  }
  mcxSessionCache.set(candles, isMcx);
  return isMcx;
}

/**
 * Steps a wall-clock IST timestamp by `diffCols` intraday bars strictly within exchange trading sessions
 * (NSE/BSE: 09:15–15:30 IST Mon–Fri; MCX: 09:00–23:30 IST Mon–Fri) in O(1) time (P0-3).
 */
function stepIntradaySessionMs(
  baseWcMs: number,
  diffCols: number,
  tfMinutes: number,
  isMcx: boolean
): number {
  const safeTf = Math.max(1, tfMinutes);
  const sessionStartMin = isMcx ? 9 * 60 : 9 * 60 + 15; // 09:00 MCX | 09:15 NSE
  const sessionEndMin = isMcx ? 23 * 60 + 30 : 15 * 60 + 30; // 23:30 MCX | 15:30 NSE
  const barsPerDay = Math.max(1, Math.ceil((sessionEndMin - sessionStartMin) / safeTf));

  const dt = new Date(baseWcMs);
  let dayMs = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
  const curMin = dt.getUTCHours() * 60 + dt.getUTCMinutes();
  const barIdxInDay = Math.max(
    0,
    Math.min(barsPerDay - 1, Math.floor((curMin - sessionStartMin) / safeTf))
  );

  const totalBars = barIdxInDay + diffCols;
  const tradingDayOffset = Math.floor(totalBars / barsPerDay);
  const newBarIdx = ((totalBars % barsPerDay) + barsPerDay) % barsPerDay;
  const newMin = Math.min(sessionEndMin - 1, sessionStartMin + newBarIdx * safeTf);

  // Advance dayMs by `tradingDayOffset` weekday (Mon–Fri) steps in O(1)
  if (tradingDayOffset !== 0) {
    const dir = tradingDayOffset > 0 ? 1 : -1;
    let remaining = Math.abs(tradingDayOffset);
    const fullWeeks = Math.floor(remaining / 5);
    dayMs += dir * fullWeeks * 7 * MS_PER_DAY;
    remaining -= fullWeeks * 5;
    while (remaining > 0) {
      dayMs += dir * MS_PER_DAY;
      const dow = new Date(dayMs).getUTCDay();
      if (dow !== 0 && dow !== 6) {
        remaining--;
      }
    }
    // If base day itself was a weekend, nudge off weekend
    let finalDow = new Date(dayMs).getUTCDay();
    while (finalDow === 0 || finalDow === 6) {
      dayMs += dir * MS_PER_DAY;
      finalDow = new Date(dayMs).getUTCDay();
    }
  }

  return dayMs + newMin * 60_000;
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
  // Restrict nextCandle snap to fractional rounding (< 0.5 col) so 1D weekend/holiday gap columns
  // extrapolate cleanly by calendar days instead of mislabeling Sundays as Mondays (P0-2)
  if (nextCandle && Math.abs(nextCandle.gridCol - gridCol) < 0.5) {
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
    const isMcx = detectMcxIntradaySession(candles);
    return formatWallClockDateTime(stepIntradaySessionMs(baseWc, diffCols, tfMinutes, isMcx));
  }

  const baseMs = parseISODateUTC(baseCandle.timestamp);
  if (diffCols === 0 || baseMs === null) {
    return baseMs !== null ? formatISODateUTC(baseMs) : baseCandle.timestamp.slice(0, 10);
  }

  // Exact UTC-month projection with month-end clamping so 1M never skips February on day 29–31 (P1-6)
  if (isMonthlyTimeframe(timePerUnit)) {
    const dt = new Date(baseMs);
    const totalMonths = dt.getUTCFullYear() * 12 + dt.getUTCMonth() + diffCols;
    const targetY = Math.floor(totalMonths / 12);
    const targetMo = ((totalMonths % 12) + 12) % 12;
    const lastDay = new Date(Date.UTC(targetY, targetMo + 1, 0)).getUTCDate();
    const clampedDay = Math.min(dt.getUTCDate(), lastDay);
    return formatISODateUTC(Date.UTC(targetY, targetMo, clampedDay));
  }

  // Exact calendar-column scaling: 1W = 7 days, 1D = 1.0 natural calendar day per column
  const daysPerCol = isWeeklyTimeframe(timePerUnit) ? 7 : 1.0;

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
const dailyIndexCache = new WeakMap<CandleData[], { col: number; date: string; ms: number }[]>();

/**
 * Pure-TS Jean Meeus (Astronomical Algorithms Ch. 27, Table 27.B) Solar Cardinal solver.
 * Returns exact IST (UTC+05:30) equinox & solstice calendar dates for any year 1900–2100 (~1 min precision) (P1-1).
 */
const MEEUS_PERIODIC_TERMS: readonly [number, number, number][] = [
  [485, 324.96, 1934.136],
  [203, 337.23, 32964.467],
  [199, 342.08, 20.186],
  [182, 27.85, 445267.112],
  [156, 73.14, 45036.886],
  [136, 171.52, 22518.443],
  [77, 222.54, 65928.934],
  [74, 296.72, 3034.906],
  [70, 243.58, 9037.513],
  [58, 119.81, 33718.147],
  [52, 297.17, 150.678],
  [50, 21.02, 2281.226],
  [45, 247.54, 29929.562],
  [44, 325.15, 31555.956],
];

interface SolarCardinalEvent {
  dayMs: number;
  istMs: number;
  tag: string;
  pillTag: string;
}

const solarCardinalYearCache = new Map<number, SolarCardinalEvent[]>();

export function computeSolarCardinalDatesIST(year: number): SolarCardinalEvent[] {
  const cached = solarCardinalYearCache.get(year);
  if (cached) return cached;

  const Y = (year - 2000) / 1000;
  const Y2 = Y * Y;
  const Y3 = Y2 * Y;
  const Y4 = Y3 * Y;

  const specs: { jde0: number; tag: string; pillTag: string }[] = [
    {
      jde0: 2451623.80984 + 365242.37404 * Y + 0.05169 * Y2 - 0.00411 * Y3 - 0.00057 * Y4,
      tag: "Cardinal 0° Spring Eq",
      pillTag: "0° Eq",
    },
    {
      jde0: 2451716.56767 + 365241.62603 * Y + 0.00325 * Y2 + 0.00888 * Y3 - 0.00030 * Y4,
      tag: "Cardinal 90° Summer Sol",
      pillTag: "90° Sol",
    },
    {
      jde0: 2451810.21715 + 365242.01767 * Y - 0.11575 * Y2 + 0.00337 * Y3 + 0.00078 * Y4,
      tag: "Cardinal 180° Fall Eq",
      pillTag: "180° Eq",
    },
    {
      jde0: 2451900.05952 + 365242.74049 * Y - 0.06223 * Y2 - 0.00823 * Y3 + 0.00032 * Y4,
      tag: "Cardinal 270° Winter Sol",
      pillTag: "270° Sol",
    },
  ];

  const DEG2RAD = Math.PI / 180;
  const events: SolarCardinalEvent[] = specs.map((sp) => {
    const T = (sp.jde0 - 2451545.0) / 36525.0;
    const W = (35999.373 * T - 2.47) * DEG2RAD;
    const dLambda = 1 + 0.0334 * Math.cos(W) + 0.0007 * Math.cos(2 * W);
    let S = 0;
    for (let i = 0; i < MEEUS_PERIODIC_TERMS.length; i++) {
      const [A, B, C] = MEEUS_PERIODIC_TERMS[i];
      S += A * Math.cos((B + C * T) * DEG2RAD);
    }
    const jde = sp.jde0 + (0.00001 * S) / dLambda;
    // Convert JDE -> UTC ms (subtract ~69s Delta-T for modern era), then project to IST (+05:30)
    const utcMs = (jde - 2440587.5) * MS_PER_DAY - 69_000;
    const istMs = utcMs + IST_OFFSET_MS;
    const istDt = new Date(istMs);
    const dayMs = Date.UTC(istDt.getUTCFullYear(), istDt.getUTCMonth(), istDt.getUTCDate());
    return { dayMs, istMs, tag: sp.tag, pillTag: sp.pillTag };
  });

  solarCardinalYearCache.set(year, events);
  return events;
}

function getIsoWeekMondayMs(utcDayMs: number): number {
  const dow = new Date(utcDayMs).getUTCDay(); // 0=Sun..6=Sat
  const offsetFromMon = dow === 0 ? 6 : dow - 1;
  return utcDayMs - offsetFromMon * MS_PER_DAY;
}

function countWeekdaysForward(fromDayMs: number, toDayMs: number): number {
  if (toDayMs <= fromDayMs) return 0;
  const totalDays = Math.round((toDayMs - fromDayMs) / MS_PER_DAY);
  const fullWeeks = Math.floor(totalDays / 7);
  let weekdays = fullWeeks * 5;
  let cur = fromDayMs + fullWeeks * 7 * MS_PER_DAY;
  while (cur < toDayMs) {
    cur += MS_PER_DAY;
    const dow = new Date(cur).getUTCDay();
    if (dow !== 0 && dow !== 6) weekdays++;
  }
  return weekdays;
}

function getCachedDailyIndex(candles: CandleData[]): { col: number; date: string; ms: number }[] {
  const cached = dailyIndexCache.get(candles);
  if (cached) return cached;

  const parsed: { col: number; date: string; ms: number }[] = [];
  let lastDayPrefix = "";
  let lastAddedDayMs = -1;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (c.gridCol < 0 || !c.timestamp) continue;
    // Fast-path prefix dedup avoids 99.7% of regex parses on 50k+ intraday bars (P2-2)
    if (c.timestamp.length >= 10 && !EXPLICIT_TZ_RE.test(c.timestamp)) {
      const prefix = c.timestamp.slice(0, 10);
      if (prefix === lastDayPrefix) continue;
      lastDayPrefix = prefix;
    }
    const ms = parseISODateUTC(c.timestamp);
    if (ms !== null) {
      if (ms === lastAddedDayMs) continue;
      lastAddedDayMs = ms;
      parsed.push({ col: c.gridCol, date: formatISODateUTC(ms), ms });
    }
  }
  dailyIndexCache.set(candles, parsed);
  return parsed;
}

export function sanitizeIsoAnchorDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const ms = parseISODateUTC(trimmed);
  if (ms === null) return null;
  const roundTrip = formatISODateUTC(ms);
  return roundTrip === trimmed ? trimmed : null;
}

export function computeImportantDateMarkers(params: {
  candles: CandleData[];
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  tieredSeeds?: TieredSeed[];
  toggles: Record<ImportantDateCategory, boolean>;
  customPinnedDates: CustomPinnedDate[];
  timePerUnit?: string;
  activeSymbol?: string;
  circleDegreeAnchorDate?: string | null;
}): ImportantDateMarker[] {
  const {
    candles,
    lowestSeed,
    highestSeed,
    tieredSeeds,
    toggles,
    customPinnedDates,
    timePerUnit,
    activeSymbol,
    circleDegreeAnchorDate,
  } = params;
  if (!candles || candles.length === 0) return [];

  const anyEnabled =
    toggles.SHORT_TERM ||
    toggles.SEASONAL ||
    toggles.INTERMEDIATE_SEASONAL ||
    toggles.ANNIVERSARY ||
    toggles.LONG_DURATION ||
    toggles.CUSTOM_PINNED;
  if (!anyEnabled) return [];

  // Cached deduplicated daily bar index (fast-path O(N) once per candles reference — P2-2)
  const parsedCandles = getCachedDailyIndex(candles);
  if (parsedCandles.length === 0) return [];

  const firstParsed = parsedCandles[0];
  const lastParsed = parsedCandles[parsedCandles.length - 1];
  const minMs = firstParsed.ms;
  const maxMs = lastParsed.ms;
  const tfMinutes = getTimeframeMinutes(timePerUnit || "1D") ?? 1440;
  const isIntraday = tfMinutes < 1440;
  const isMonthly = isMonthlyTimeframe(timePerUnit);
  const isWeekly = isWeeklyTimeframe(timePerUnit);
  const isDaily = !isIntraday && !isMonthly && !isWeekly;
  const snapTolerance = getSnapToleranceDays(timePerUnit);

  // Precompute anchors for exact 1W / 1M / Intraday calendar & future mapping (P0-1, P1-2, P1-3)
  const firstMondayMs = getIsoWeekMondayMs(firstParsed.ms);
  const firstDt = new Date(firstParsed.ms);
  const firstYear = firstDt.getUTCFullYear();
  const firstMonth = firstDt.getUTCMonth();
  const isMcxIntraday = isIntraday ? detectMcxIntradaySession(candles) : false;
  const sessionStartMin = isMcxIntraday ? 9 * 60 : 9 * 60 + 15;
  const sessionEndMin = isMcxIntraday ? 23 * 60 + 30 : 15 * 60 + 30;
  const intradayBarsPerDay = isIntraday
    ? Math.max(1, Math.ceil((sessionEndMin - sessionStartMin) / Math.max(1, tfMinutes)))
    : 1;
  const lastCandleCol = candles[candles.length - 1]?.gridCol ?? lastParsed.col;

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

  // Exact calendar & future-capable gridCol resolver for Solar Cardinal Dates (P0-1, P1-2, P1-3, P2-3)
  const resolveCalendarOrFutureCol = (targetDayMs: number): { col: number; date: string } | null => {
    const targetDateStr = formatISODateUTC(targetDayMs);
    if (isDaily) {
      const col = firstParsed.col + Math.round((targetDayMs - firstParsed.ms) / MS_PER_DAY);
      return col >= 0 ? { col, date: targetDateStr } : null;
    }
    if (isWeekly) {
      const targetMondayMs = getIsoWeekMondayMs(targetDayMs);
      const col = firstParsed.col + Math.round((targetMondayMs - firstMondayMs) / (7 * MS_PER_DAY));
      return col >= 0 ? { col, date: targetDateStr } : null;
    }
    if (isMonthly) {
      const dt = new Date(targetDayMs);
      const col = firstParsed.col + (dt.getUTCFullYear() - firstYear) * 12 + (dt.getUTCMonth() - firstMonth);
      return col >= 0 ? { col, date: targetDateStr } : null;
    }
    // Intraday: historical -> first session day at-or-after targetDayMs (so Sat/Sun lands on Mon open, not Fri — P2-3)
    if (targetDayMs < minMs) return null;
    if (targetDayMs <= maxMs) {
      let lo = 0;
      let hi = parsedCandles.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (parsedCandles[mid].ms < targetDayMs) lo = mid + 1;
        else hi = mid;
      }
      const match = parsedCandles[lo];
      if (match && match.ms - targetDayMs <= 4 * MS_PER_DAY) {
        return { col: match.col, date: targetDateStr };
      }
      return null;
    }
    // Intraday future projection beyond latest candle using NSE/MCX weekday session density (P0-1, P1-2)
    // Post-Friday weekend dates (wdForward === 0) project forward to Monday open (effectiveWd = 1)
    const wdForward = countWeekdaysForward(maxMs, targetDayMs);
    const effectiveWd = wdForward > 0 ? wdForward : 1;
    const col = Math.max(0, lastCandleCol + effectiveWd * intradayBarsPerDay);
    return { col, date: targetDateStr };
  };

  // Confluence-safe marker map: preserves ALL matching categories on a bar while picking
  // primary display color/tag by CATEGORY_PRIORITY (CUSTOM_PINNED > ANNIVERSARY > SEASONAL > LONG_DURATION > INTERMEDIATE_SEASONAL > SHORT_TERM)
  const markerMap = new Map<number, ImportantDateMarker>();
  const computeTrueConfluenceCount = (entries: ImportantDateEntry[]): number => {
    const distinctSources = new Set<string>();
    for (const e of entries) {
      distinctSources.add(e.sourceKey || `${e.category}:${e.tag}`);
    }
    return distinctSources.size;
  };
  const addMarker = (
    c: { col: number; date: string },
    category: ImportantDateCategory,
    tag: string,
    pillTag?: string,
    sourceKey?: string
  ) => {
    const info = IMPORTANT_DATE_COLORS[category];
    const entry: ImportantDateEntry = {
      category,
      categoryName: info.shortName,
      color: info.color,
      tag,
      pillTag,
      sourceKey,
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
        pillTag,
        confluenceCount: 1,
        entries: [entry],
      });
      return;
    }

    // Avoid duplicate identical category+tag on same bar
    if (!existing.entries.some((e) => e.category === category && e.tag === tag)) {
      existing.entries.push(entry);
      // Keep entries sorted by CATEGORY_PRIORITY descending so primary category always leads (P1-4)
      existing.entries.sort((a, b) => CATEGORY_PRIORITY[b.category] - CATEGORY_PRIORITY[a.category]);
      existing.confluenceCount = computeTrueConfluenceCount(existing.entries);
    }

    // Upgrade primary display color/tag if new category has strictly higher priority
    if (CATEGORY_PRIORITY[category] > CATEGORY_PRIORITY[existing.category]) {
      existing.category = category;
      existing.categoryName = info.shortName;
      existing.color = info.color;
      existing.tag = tag;
      existing.pillTag = pillTag;
    }
  };

  // 1a. SOLAR CARDINAL DATES (Emerald #047857): Exact Meeus IST Equinoxes & Solstices + Future Projection (P0-1, P1-1..P1-3)
  if (toggles.SEASONAL) {
    const startYear = new Date(minMs).getUTCFullYear();
    const futureYears = isIntraday ? 1 : 2;
    const endYear = new Date(maxMs).getUTCFullYear() + futureYears;
    for (let yr = startYear; yr <= endYear; yr++) {
      const cardinals = computeSolarCardinalDatesIST(yr);
      for (const ev of cardinals) {
        const resolved = resolveCalendarOrFutureCol(ev.dayMs);
        if (resolved) {
          addMarker(resolved, "SEASONAL", ev.tag, ev.pillTag);
        }
      }
    }
  }

  // 1b. INTERMEDIATE SEASONAL DATES (Cyan-Slate #0E7490): Jan 5-6, Feb 5 (7/8 • 315°), May 6 (1/8 • 45°), Jul 7, Aug 8, Nov 8
  if (toggles.INTERMEDIATE_SEASONAL) {
    const startYear = new Date(minMs).getUTCFullYear();
    const endYear = new Date(maxMs).getUTCFullYear();
    for (let yr = startYear; yr <= endYear; yr++) {
      for (const s of SEASONAL_MONTH_DAYS) {
        if (s.kind === "CARDINAL") continue;
        const targetMs = Date.UTC(yr, s.month - 1, s.day);
        const match = findNearestCandle(targetMs, snapTolerance);
        if (match) {
          addMarker(match, "INTERMEDIATE_SEASONAL", s.tag);
        }
      }
    }
  }

  // Collect active lane-aware 3-Tier Manual Seeds first, falling back to legacy lowestSeed/highestSeed,
  // then origin bar only when no manual seed is active (P0-2)
  const activeTf = timePerUnit || "1D";
  const manualSeeds: { ms: number; prefix: string }[] = [];
  const seenSeedKeys = new Set<string>();
  const pushUniqueSeed = (ms: number, prefix: string) => {
    const key = `${ms}|${prefix}`;
    if (seenSeedKeys.has(key)) return;
    seenSeedKeys.add(key);
    manualSeeds.push({ ms, prefix });
  };

  if (tieredSeeds && tieredSeeds.length > 0) {
    const visibleActive = tieredSeeds.filter(
      (sd) => sd.active && sd.date && isSeedVisibleOnTimeframe(sd, activeTf)
    );
    if (visibleActive.length > 0) {
      const targetLane = isHTFTimeframe(activeTf) ? "HTF" : "INTRADAY";
      const laneMatched = visibleActive.filter((sd) => sd.lane === targetLane);
      const pool = laneMatched.length > 0 ? laneMatched : visibleActive;
      for (const sd of pool) {
        const ms = parseISODateUTC(sd.date);
        if (ms !== null) {
          pushUniqueSeed(ms, sd.polarity === "HIGH" ? "H" : "L");
        }
      }
    }
  }

  if (manualSeeds.length === 0) {
    if (lowestSeed?.date) {
      const ms = parseISODateUTC(lowestSeed.date);
      if (ms !== null) pushUniqueSeed(ms, "L");
    }
    if (highestSeed?.date) {
      const ms = parseISODateUTC(highestSeed.date);
      if (ms !== null) pushUniqueSeed(ms, "H");
    }
  }

  const hasManualSeeds = manualSeeds.length > 0;
  const activeSeeds = hasManualSeeds
    ? manualSeeds
    : [{ ms: parsedCandles[0].ms, prefix: "O" }];
  const multiSeed = activeSeeds.length > 1;

  // 2. IMPORTANT MONTH DURATIONS (Amber #D97706): 30d..360d monthly steps + 23d (1/16 Yr) + 7/10/14/20/21 sub-checkpoints
  if (toggles.SHORT_TERM) {
    for (const seed of activeSeeds) {
      for (const spec of MONTH_DURATION_SPECS) {
        const match = findNearestCandle(seed.ms + spec.days * MS_PER_DAY, snapTolerance);
        if (match) {
          const fullTag = multiSeed ? `${seed.prefix}: ${spec.tag}` : spec.tag;
          addMarker(match, "SHORT_TERM", fullTag, undefined, `${seed.ms}:${spec.days}`);
        }
      }
    }
  }

  // 3. CIRCLE DEGREE DATES (Violet #7C3AED): 45° (1/8) .. 360° (8/8) + 144d across repeating 360° circle revolutions
  // Supports optional user-defined anchor date (circleDegreeAnchorDate); otherwise anchors to active Manual Seeds / Origin Base.
  // Projects every repeating 360° circle (C1, C2, ..., C<n>) through the current chart window and future horizon,
  // explicitly noting the circle number on both top badges and Calendar X-axis pills.
  if (toggles.LONG_DURATION) {
    const futureHorizonMs = maxMs + (isIntraday ? 365 : 730) * MS_PER_DAY;
    const CIRCLE_MS = 360 * MS_PER_DAY;
    const cleanUserAnchor = sanitizeIsoAnchorDate(circleDegreeAnchorDate);
    const userAnchorMs = cleanUserAnchor ? parseISODateUTC(cleanUserAnchor) : null;
    const circleSeeds =
      userAnchorMs !== null
        ? [{ ms: userAnchorMs, prefix: "U" }]
        : activeSeeds;
    const circleMultiSeed = userAnchorMs === null && circleSeeds.length > 1;
    const isUserAnchored = userAnchorMs !== null;

    for (const seed of circleSeeds) {
      // Mark the user-defined anchor origin (0°) when it falls inside the visible/future window
      if (isUserAnchored && seed.ms <= futureHorizonMs && (!isIntraday || seed.ms >= minMs)) {
        const originResolved = resolveCalendarOrFutureCol(seed.ms);
        if (originResolved) {
          addMarker(
            originResolved,
            "LONG_DURATION",
            `User Anchor 0° (${cleanUserAnchor})`,
            "U·0°",
            `${seed.ms}:0`
          );
        }
      }

      const startRev = isIntraday
        ? Math.max(0, Math.floor((minMs - seed.ms) / CIRCLE_MS))
        : 0;
      const totalRevs = Math.min(
        startRev + 120,
        Math.max(startRev + 1, Math.ceil((futureHorizonMs - seed.ms) / CIRCLE_MS))
      );
      const emittedDays = new Set<number>();

      for (let rev = startRev; rev < totalRevs; rev++) {
        const cycleNum = rev + 1;
        const revStartMs = seed.ms + rev * CIRCLE_MS;

        for (const spec of CIRCLE_DEGREE_SPECS) {
          const totalDays = rev * 360 + spec.days;
          const targetMs = revStartMs + spec.days * MS_PER_DAY;
          if (targetMs > futureHorizonMs) continue;
          if (isIntraday && targetMs < minMs) continue;
          const resolved = resolveCalendarOrFutureCol(targetMs);
          if (resolved) {
            emittedDays.add(totalDays);
            const isFullCircle = spec.days === 360;
            const prefixTag = isUserAnchored ? "U" : circleMultiSeed ? seed.prefix : "";
            const fullTag = isFullCircle
              ? prefixTag
                ? `${prefixTag}: ${cycleNum}×360° (${totalDays}d)`
                : `${cycleNum}×360° (${totalDays}d)`
              : prefixTag
              ? `${prefixTag}: C${cycleNum} ${spec.tag}`
              : `C${cycleNum} ${spec.tag}`;
            const compactPill = isFullCircle
              ? prefixTag
                ? `${prefixTag}·${cycleNum}×360°`
                : `${cycleNum}×360°`
              : prefixTag
              ? `${prefixTag}·C${cycleNum}·${spec.pillTag}`
              : `C${cycleNum}·${spec.pillTag}`;
            addMarker(
              resolved,
              "LONG_DURATION",
              fullTag,
              compactPill,
              `${seed.ms}:${totalDays}`
            );
          }
        }
      }

      for (const cyc of MULTI_YEAR_LONG_CYCLES) {
        if (emittedDays.has(cyc.days)) continue;
        const targetMs = seed.ms + cyc.days * MS_PER_DAY;
        if (targetMs > futureHorizonMs) continue;
        if (isIntraday && targetMs < minMs) continue;
        const resolved = resolveCalendarOrFutureCol(targetMs);
        if (resolved) {
          const prefixTag = isUserAnchored ? "U" : circleMultiSeed ? seed.prefix : "";
          const fullTag = prefixTag ? `${prefixTag}: ${cyc.tag}` : cyc.tag;
          const compactPill = prefixTag ? `${prefixTag}·${cyc.pillTag}` : cyc.pillTag;
          addMarker(resolved, "LONG_DURATION", fullTag, compactPill, `${seed.ms}:${cyc.days}`);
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
 * Computes per-category live match counts and true next upcoming key date (>= referenceMs, defaulting to today IST)
 * for the Visual Time-Cycle Master Table (P1-4).
 */
export function computeTimeCycleTableSummary(
  markers: ImportantDateMarker[],
  referenceMs?: number
): Record<ImportantDateCategory, TimeCycleCategorySummary> {
  const categories: ImportantDateCategory[] = [
    "SEASONAL",
    "INTERMEDIATE_SEASONAL",
    "LONG_DURATION",
    "SHORT_TERM",
    "ANNIVERSARY",
    "CUSTOM_PINNED",
  ];

  const istNow = new Date(Date.now() + IST_OFFSET_MS);
  const refMs =
    referenceMs ??
    Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate());

  const result = {} as Record<ImportantDateCategory, TimeCycleCategorySummary>;
  const hasUpcoming = {} as Record<ImportantDateCategory, boolean>;
  for (const cat of categories) {
    result[cat] = { category: cat, count: 0, nextDate: "—", nextTag: "" };
    hasUpcoming[cat] = false;
  }

  for (const m of markers) {
    const mMs = parseISODateUTC(m.date);
    const isUpcoming = mMs !== null && mMs >= refMs;
    const seen = new Set<ImportantDateCategory>();
    for (const e of m.entries) {
      if (!seen.has(e.category)) {
        seen.add(e.category);
        result[e.category].count += 1;
        if (isUpcoming && !hasUpcoming[e.category]) {
          // Lock the nearest upcoming date >= referenceMs
          hasUpcoming[e.category] = true;
          result[e.category].nextDate = m.shortDate;
          result[e.category].nextTag = e.tag;
        } else if (!hasUpcoming[e.category]) {
          // Fallback to latest matched historical date only when no upcoming marker exists
          result[e.category].nextDate = m.shortDate;
          result[e.category].nextTag = e.tag;
        }
      }
    }
  }

  return result;
}

export function sanitizeMonthlyLookbackMonths(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 3;
  return Math.max(0, Math.min(120, Math.round(n)));
}

export function sanitizeMonthlyImportantMode(raw: unknown): MonthlyImportantMode {
  if (raw === "CORE_10" || raw === "FIXED_MONTHLY" || raw === "FULL_12_MONTH") {
    return raw;
  }
  return "FIXED_MONTHLY";
}

export function sanitizeMonthlyZoneToggles(
  raw: unknown,
  legacyEnabled?: boolean,
  legacyMode?: unknown
): MonthlyZoneToggles {
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    return {
      CORE_10: Boolean(obj.CORE_10),
      FIXED_MONTHLY: Boolean(obj.FIXED_MONTHLY),
      FULL_12_MONTH: Boolean(obj.FULL_12_MONTH),
    };
  }
  if (legacyEnabled) {
    const m = sanitizeMonthlyImportantMode(legacyMode);
    return {
      CORE_10: m === "CORE_10",
      FIXED_MONTHLY: m === "FIXED_MONTHLY",
      FULL_12_MONTH: m === "FULL_12_MONTH",
    };
  }
  return { ...DEFAULT_MONTHLY_ZONE_TOGGLES };
}

/**
 * Computes Monthly Time Period Zone shaded areas strictly for the Daily (1D) chart.
 * Supports 3 dedicated independent push-button modes:
 *  - CORE_10: Gann's 10 Core Seasonal Dates (Jan 5-6, Feb 5, Mar 21, May 6, Jun 21, Jul 7, Aug 8, Sep 23, Nov 8, Dec 21)
 *  - FIXED_MONTHLY: Classic Fixed Monthly Windows (1st–3rd, 14th–16th, 28th–EOM)
 *  - FULL_12_MONTH: Complete 12-Month Gann Seasonal Periods of Change (24 windows across Jan–Dec)
 * - Look-Back Period: User-defined months (0..120; 0 = upcoming only)
 * - Look-Up (Forward) Period: Fixed 1 Year (365 calendar days ahead of latest 1D bar)
 */
export function computeMonthlyImportantDayBands(params: {
  candles: CandleData[];
  activeModes: MonthlyZoneToggles;
  timePerUnit?: string;
  lookbackMonths: number;
  lookAheadDays?: number;
}): MonthlyImportantBand[] {
  const {
    candles,
    activeModes,
    timePerUnit,
    lookbackMonths,
    lookAheadDays = 365,
  } = params;
  const enabledModes = (["CORE_10", "FIXED_MONTHLY", "FULL_12_MONTH"] as MonthlyImportantMode[]).filter(
    (m) => Boolean(activeModes?.[m])
  );
  if (enabledModes.length === 0 || !candles || candles.length === 0) return [];

  // Strictly Day (1D) chart only
  const tfRaw = (timePerUnit || "1D").trim();
  const tfMinutes = getTimeframeMinutes(tfRaw) ?? 1440;
  const isDaily = tfMinutes === 1440 && !isWeeklyTimeframe(tfRaw) && !isMonthlyTimeframe(tfRaw);
  if (!isDaily) return [];

  const parsedCandles = getCachedDailyIndex(candles);
  if (parsedCandles.length === 0) return [];

  const firstParsed = parsedCandles[0];
  const lastParsed = parsedCandles[parsedCandles.length - 1];
  const minMs = firstParsed.ms;
  const maxMs = lastParsed.ms;
  const lastCol = lastParsed.col;

  const safeLookback = sanitizeMonthlyLookbackMonths(lookbackMonths);
  const lastDt = new Date(maxMs);
  const lookbackStartMs =
    safeLookback === 0
      ? maxMs + MS_PER_DAY
      : Math.max(
          minMs,
          Date.UTC(lastDt.getUTCFullYear(), lastDt.getUTCMonth() - safeLookback, lastDt.getUTCDate())
        );
  const lookAheadEndMs = maxMs + Math.max(1, Math.round(lookAheadDays)) * MS_PER_DAY;

  // Map any calendar date (historical or future) to a Quadrant I (>= 0) 1D column
  const resolveDailyCol = (targetMs: number): number => {
    if (targetMs > maxMs) {
      const daysAhead = Math.round((targetMs - maxMs) / MS_PER_DAY);
      return Math.max(0, lastCol + daysAhead);
    }
    if (targetMs <= minMs) {
      return Math.max(0, firstParsed.col);
    }
    let lo = 0;
    let hi = parsedCandles.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const midMs = parsedCandles[mid].ms;
      if (midMs === targetMs) return Math.max(0, parsedCandles[mid].col);
      if (midMs < targetMs) lo = mid + 1;
      else hi = mid - 1;
    }
    const right = lo < parsedCandles.length ? parsedCandles[lo] : null;
    const left = hi >= 0 ? parsedCandles[hi] : null;
    if (left && right) {
      const dLeft = Math.abs(targetMs - left.ms);
      const dRight = Math.abs(right.ms - targetMs);
      return Math.max(0, dLeft <= dRight ? left.col : right.col);
    }
    return Math.max(0, (right ?? left ?? firstParsed).col);
  };

  const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const startDt = new Date(lookbackStartMs);
  const endDt = new Date(lookAheadEndMs);
  const endYear = endDt.getUTCFullYear();
  const endMonth = endDt.getUTCMonth();

  const bands: MonthlyImportantBand[] = [];
  for (const safeMode of enabledModes) {
    let curYear = startDt.getUTCFullYear();
    let curMonth = startDt.getUTCMonth();
    let guard = 0;

    while ((curYear < endYear || (curYear === endYear && curMonth <= endMonth)) && guard < 180) {
      guard++;
      const monthNum = curMonth + 1; // 1..12
      const lastDayOfMonth = new Date(Date.UTC(curYear, curMonth + 1, 0)).getUTCDate();
      const monLabel = MONTH_NAMES[curMonth];

      let windows: {
        kind: "EARLY" | "MID" | "END";
        d1: number;
        d2: number;
        shortLabel: string;
        tier: "MAJOR" | "HIGH" | "MODERATE";
      }[] = [];

      if (safeMode === "FIXED_MONTHLY") {
        windows = [
          { kind: "EARLY", d1: 1, d2: 3, shortLabel: "1–3", tier: "HIGH" },
          { kind: "MID", d1: 14, d2: 16, shortLabel: "14–16", tier: "HIGH" },
          { kind: "END", d1: 28, d2: lastDayOfMonth, shortLabel: `28–${lastDayOfMonth}`, tier: "HIGH" },
        ];
      } else if (safeMode === "CORE_10") {
        windows = GANN_CORE_10_SEASONAL_WINDOWS.filter((w) => w.month === monthNum).map((w) => ({
          kind: w.d1 <= 10 ? "EARLY" : w.d1 <= 18 ? "MID" : "END",
          d1: Math.min(w.d1, lastDayOfMonth),
          d2: Math.min(w.d2, lastDayOfMonth),
          shortLabel: w.shortLabel,
          tier: w.tier,
        }));
      } else {
        const monthSpec = GANN_12_MONTH_CHANGE_TABLE.find((m) => m.month === monthNum);
        if (monthSpec) {
          windows = monthSpec.windows.map((w) => ({
            kind: w.d1 <= 12 ? "EARLY" : w.d1 <= 18 ? "MID" : "END",
            d1: Math.min(w.d1, lastDayOfMonth),
            d2: Math.min(w.d2, lastDayOfMonth),
            shortLabel: w.shortLabel,
            tier: w.tier,
          }));
        }
      }

      for (let wi = 0; wi < windows.length; wi++) {
        const w = windows[wi];
        const wStartMs = Date.UTC(curYear, curMonth, w.d1);
        const wEndMs = Date.UTC(curYear, curMonth, w.d2);
        if (wEndMs < lookbackStartMs || wStartMs > lookAheadEndMs) continue;

        const clampedStartMs = Math.max(lookbackStartMs, wStartMs);
        const clampedEndMs = Math.min(lookAheadEndMs, wEndMs);
        const sCol = resolveDailyCol(clampedStartMs);
        const eCol = Math.max(sCol, resolveDailyCol(clampedEndMs));
        const isUpcoming = wEndMs >= maxMs;
        const fullLabel = w.shortLabel.startsWith(monLabel) ? w.shortLabel : `${monLabel} ${w.shortLabel}`;

        bands.push({
          id: `${curYear}-${String(monthNum).padStart(2, "0")}-${safeMode}-${wi}`,
          mode: safeMode,
          windowKind: w.kind,
          tier: w.tier,
          label: fullLabel,
          shortLabel: w.shortLabel,
          startCol: sCol,
          endCol: eCol,
          startDate: formatISODateUTC(clampedStartMs),
          endDate: formatISODateUTC(clampedEndMs),
          isUpcoming,
        });
      }

      curMonth += 1;
      if (curMonth > 11) {
        curMonth = 0;
        curYear += 1;
      }
    }
  }

  return bands;
}
