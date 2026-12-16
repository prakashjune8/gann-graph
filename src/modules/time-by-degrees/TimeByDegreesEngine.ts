import { CandleData } from "../../types/gann";
import {
  getTimeframeMinutes,
  isBullionOrExcluded,
  parseTimeframeSpec,
} from "../../utils/indianInstrumentFilter";
import { TieredSeed, isSeedVisibleOnTimeframe } from "../manual-seeds";

export type TbdAnchorKind = "BIRTH" | "SWING";
export type TbdCircleMode = "ELLIPTICAL_SOLAR" | "LINEAR_DEGREE_DAY";
export type TbdAngleTier = "FULL_GANN" | "EIGHTHS_45" | "STANDARD_30" | "MULTI_REV" | "CUSTOM";
export type TbdExchangeSession = "NSE" | "MCX";

export interface TbdBirthPreset {
  symbolKey: string;
  label: string;
  birthDate: string;       // YYYY-MM-DD (incorporation / base / contract inception)
  firstTradeDate?: string; // Optional YYYY-MM-DD (listing / first-trade date)
  exchange: TbdExchangeSession;
  notes: string;
}

export interface TimeByDegreesConfig {
  enabled: boolean;
  anchorKind: TbdAnchorKind;
  /** Primary anchor date (YYYY-MM-DD) when anchorKind === "BIRTH" (customizable or preset) */
  birthDate: string | null;
  /** Optional secondary first-trade date (YYYY-MM-DD) when anchorKind === "BIRTH" */
  firstTradeDate: string | null;
  useFirstTradeDate: boolean;
  birthLabel: string;
  /** User-defined / Swing anchor date (YYYY-MM-DD) when anchorKind === "SWING" */
  swingDate: string | null;
  /** Optional ID of an active 3-Tier Manual Seed to track dynamically */
  linkedSeedId: string | null;
  circleMode: TbdCircleMode;
  angleTier: TbdAngleTier;
  /** Active degree list (0 < deg <= 3600, sorted unique, supports decimals & multi-revolution) */
  angles: number[];
  /** Forward projection horizon in years (1..5, default 1) */
  lookAheadYears: number;
  /** Whether to also project repeating 360° revolutions into the current & upcoming chart window */
  repeatCurrentWindow: boolean;
}

export interface TbdDegreeMarker {
  id: string;
  gridCol: number;
  /** Exact target date/time in IST (YYYY-MM-DD HH:MM IST) */
  exactIstTimestamp: string;
  /** Exact calendar date in IST (YYYY-MM-DD) */
  exactIstDate: string;
  shortDate: string;
  /** Mapped trading session / chart bar date (YYYY-MM-DD) */
  mappedBarDate: string;
  /** Anchor date used (YYYY-MM-DD) */
  anchorDate: string;
  anchorKind: TbdAnchorKind;
  anchorLabel: string;
  circleMode: TbdCircleMode;
  /** Solar longitude at anchor (degrees 0..360) */
  lambda0: number;
  /** Target solar longitude (degrees 0..360) */
  lambdaTarget: number;
  /** Total angular displacement Δθ (degrees, may exceed 360° for multi-revolution) */
  deltaDeg: number;
  /** Base degree chip that generated this marker */
  baseAngle: number;
  /** Revolution index (1 = primary, 2+ = repeating revolution) */
  revolution: number;
  /** Actual elapsed calendar days from anchor to target (Δd, decimal precision) */
  elapsedDays: number;
  /** Whether this marker falls beyond the latest loaded candle */
  isFuture: boolean;
  /** Compact badge tag for canvas (namespaced with TBD) */
  badgeTag: string;
  /** Full tooltip description */
  fullTag: string;
  /** Distinct color for TBD namespace (never collides with Seasonal Cycles) */
  color: string;
  exchange: TbdExchangeSession;
}

export interface TbdEphemerisCacheMeta {
  available: boolean;
  startYear: number;
  endYear: number;
  rowCount: number;
  source: "ANALYTICAL_BUILTIN" | "OFFLINE_CACHE" | "IMPORTED_HORIZONS" | "MIXED_CACHE_AND_HORIZONS";
  lastUpdated: string | null;
  path?: string;
  sampleOffsetUtcMs?: number;
  missingYears?: number[];
  isContiguous?: boolean;
}

export const TBD_PRESET_ANGLES: Record<Exclude<TbdAngleTier, "CUSTOM">, number[]> = {
  FULL_GANN: [30, 45, 60, 90, 105, 120, 135, 144, 150, 180, 210, 225, 240, 270, 300, 315, 330, 360],
  EIGHTHS_45: [45, 90, 135, 180, 225, 270, 315, 360],
  STANDARD_30: [30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360],
  MULTI_REV: [45, 90, 135, 144, 180, 225, 270, 315, 360, 540, 720, 1080],
};

export const DEFAULT_TBD_ANGLES: number[] = [...TBD_PRESET_ANGLES.FULL_GANN];

export const DEFAULT_TIME_BY_DEGREES_CONFIG: TimeByDegreesConfig = {
  enabled: false,
  anchorKind: "BIRTH",
  birthDate: null,
  firstTradeDate: null,
  useFirstTradeDate: false,
  birthLabel: "Instrument Birth",
  swingDate: null,
  linkedSeedId: null,
  circleMode: "ELLIPTICAL_SOLAR",
  angleTier: "FULL_GANN",
  angles: [...DEFAULT_TBD_ANGLES],
  lookAheadYears: 1,
  repeatCurrentWindow: true,
};

/**
 * Authenticated Indian market instrument Birth / Incorporation / First-Trade presets
 * (Strictly excluding gold, silver, and all bullion instruments).
 */
export const INDIAN_TBD_BIRTH_PRESETS: Record<string, TbdBirthPreset> = {
  "NIFTY 50": {
    symbolKey: "NIFTY 50",
    label: "NIFTY 50 Base / Launch",
    birthDate: "1995-11-03",
    firstTradeDate: "1996-04-22",
    exchange: "NSE",
    notes: "NSE NIFTY 50 Base Date (Nov 3, 1995) & Official Launch (Apr 22, 1996)",
  },
  "BANKNIFTY": {
    symbolKey: "BANKNIFTY",
    label: "BANKNIFTY Base / Launch",
    birthDate: "2000-01-01",
    firstTradeDate: "2003-09-15",
    exchange: "NSE",
    notes: "NSE Bank Nifty Base Date (Jan 1, 2000) & Launch (Sep 15, 2003)",
  },
  "SENSEX": {
    symbolKey: "SENSEX",
    label: "BSE SENSEX Launch",
    birthDate: "1986-01-01",
    firstTradeDate: "1986-01-01",
    exchange: "NSE",
    notes: "BSE SENSEX Official Publication Date (Jan 1, 1986)",
  },
  "CRUDEOIL": {
    symbolKey: "CRUDEOIL",
    label: "MCX Crude Oil Launch",
    birthDate: "2005-02-09",
    firstTradeDate: "2005-02-09",
    exchange: "MCX",
    notes: "MCX Crude Oil Futures Inception (Feb 9, 2005)",
  },
  "NATURALGAS": {
    symbolKey: "NATURALGAS",
    label: "MCX Natural Gas Launch",
    birthDate: "2006-07-04",
    firstTradeDate: "2006-07-04",
    exchange: "MCX",
    notes: "MCX Natural Gas Futures Inception (Jul 4, 2006)",
  },
  "COPPER": {
    symbolKey: "COPPER",
    label: "MCX Copper Launch",
    birthDate: "2005-05-16",
    firstTradeDate: "2005-05-16",
    exchange: "MCX",
    notes: "MCX Copper Futures Inception (May 16, 2005)",
  },
  "ZINC": {
    symbolKey: "ZINC",
    label: "MCX Zinc Launch",
    birthDate: "2006-08-01",
    firstTradeDate: "2006-08-01",
    exchange: "MCX",
    notes: "MCX Zinc Futures Inception (Aug 1, 2006)",
  },
  "ALUMINIUM": {
    symbolKey: "ALUMINIUM",
    label: "MCX Aluminium Launch",
    birthDate: "2006-05-29",
    firstTradeDate: "2006-05-29",
    exchange: "MCX",
    notes: "MCX Aluminium Futures Inception (May 29, 2006)",
  },
  "LEAD": {
    symbolKey: "LEAD",
    label: "MCX Lead Launch",
    birthDate: "2006-11-10",
    firstTradeDate: "2006-11-10",
    exchange: "MCX",
    notes: "MCX Lead Futures Inception (Nov 10, 2006)",
  },
};

export function getTbdBirthPresetForSymbol(symbol?: string): TbdBirthPreset | null {
  const norm = (symbol || "NIFTY 50").trim().toUpperCase();
  if (!norm || isBullionOrExcluded(norm)) return null;
  if (INDIAN_TBD_BIRTH_PRESETS[norm]) return INDIAN_TBD_BIRTH_PRESETS[norm];
  if (/BANK\s*NIFTY|NIFTY\s*BANK|^\^NSEBANK$/.test(norm)) return INDIAN_TBD_BIRTH_PRESETS["BANKNIFTY"];
  if (/^NIFTY(\s*50)?$|^NIFTY50$|^\^NSEI$|\bNIFTY\s*50\b/.test(norm)) return INDIAN_TBD_BIRTH_PRESETS["NIFTY 50"];
  if (/SENSEX|^\^BSESN$/.test(norm)) return INDIAN_TBD_BIRTH_PRESETS["SENSEX"];
  if (norm.includes("CRUDE")) return INDIAN_TBD_BIRTH_PRESETS["CRUDEOIL"];
  if (norm.includes("NATURAL") || norm.includes("NATGAS")) return INDIAN_TBD_BIRTH_PRESETS["NATURALGAS"];
  if (norm.includes("COPPER")) return INDIAN_TBD_BIRTH_PRESETS["COPPER"];
  if (norm.includes("ZINC")) return INDIAN_TBD_BIRTH_PRESETS["ZINC"];
  if (norm.includes("ALUM")) return INDIAN_TBD_BIRTH_PRESETS["ALUMINIUM"];
  if (norm.includes("LEAD")) return INDIAN_TBD_BIRTH_PRESETS["LEAD"];
  return null;
}

const MS_PER_DAY = 86_400_000;
const IST_OFFSET_MS = 330 * 60_000; // UTC+05:30
const TROPICAL_YEAR_DAYS = 365.2421897;
const DEG2RAD = Math.PI / 180;
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function normalizeDeg360(deg: number): number {
  const r = deg % 360;
  return r < 0 ? r + 360 : r;
}

export function sanitizeTbdIsoDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1800 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const ms = Date.UTC(y, mo - 1, d);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return trimmed;
}

export function sanitizeTbdAngleValue(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 3600) return null;
  return Math.round(n * 1000) / 1000;
}

export function sanitizeTbdAnglesList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [...DEFAULT_TBD_ANGLES];
  const unique: number[] = [];
  for (const item of raw) {
    const clean = sanitizeTbdAngleValue(item);
    if (clean === null) continue;
    if (!unique.some((existing) => Math.abs(existing - clean) < 1e-4)) {
      unique.push(clean);
    }
  }
  unique.sort((a, b) => a - b);
  return unique.length > 0 ? unique : [...DEFAULT_TBD_ANGLES];
}

export function sanitizeTimeByDegreesConfig(raw: unknown): TimeByDegreesConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_TIME_BY_DEGREES_CONFIG, angles: [...DEFAULT_TBD_ANGLES] };
  }
  const src = raw as Record<string, unknown>;
  const anchorKind: TbdAnchorKind = src.anchorKind === "SWING" ? "SWING" : "BIRTH";
  const circleMode: TbdCircleMode =
    src.circleMode === "LINEAR_DEGREE_DAY" ? "LINEAR_DEGREE_DAY" : "ELLIPTICAL_SOLAR";
  const validTiers: TbdAngleTier[] = ["FULL_GANN", "EIGHTHS_45", "STANDARD_30", "MULTI_REV", "CUSTOM"];
  const angleTier: TbdAngleTier = validTiers.includes(src.angleTier as TbdAngleTier)
    ? (src.angleTier as TbdAngleTier)
    : "FULL_GANN";
  const lookRaw = Number(src.lookAheadYears);
  const lookAheadYears = Number.isFinite(lookRaw) ? Math.max(1, Math.min(5, Math.round(lookRaw))) : 1;

  return {
    enabled: Boolean(src.enabled),
    anchorKind,
    birthDate: sanitizeTbdIsoDate(src.birthDate),
    firstTradeDate: sanitizeTbdIsoDate(src.firstTradeDate),
    useFirstTradeDate: Boolean(src.useFirstTradeDate),
    birthLabel:
      typeof src.birthLabel === "string" && src.birthLabel.trim().length > 0
        ? src.birthLabel.trim().slice(0, 48)
        : "Instrument Birth",
    swingDate: sanitizeTbdIsoDate(src.swingDate),
    linkedSeedId: typeof src.linkedSeedId === "string" && src.linkedSeedId.trim() ? src.linkedSeedId.trim() : null,
    circleMode,
    angleTier,
    angles: sanitizeTbdAnglesList(src.angles),
    lookAheadYears,
    repeatCurrentWindow: src.repeatCurrentWindow !== false,
  };
}

/**
 * Optional hydrated offline daily solar longitude table loaded from
 * D:\GannMarketVault\ephemeris_cache\solar_ephemeris_ist.json (P0-1, P0-2).
 * Supports explicit sampleOffsetUtcMs (default 03:45 UTC = 09:15 IST; 0 for 00:00 UT Horizons).
 */
export const DEFAULT_IST_SAMPLE_OFFSET_UTC_MS = 3 * 3_600_000 + 45 * 60_000; // 09:15 IST = 03:45 UTC
let offlineSolarEphemerisMap: Map<string, number> | null = null;
let offlineSampleOffsetUtcMs = DEFAULT_IST_SAMPLE_OFFSET_UTC_MS;

export function setOfflineSolarEphemerisTable(
  rows: Record<string, number> | null,
  sampleOffsetUtcMs: number = DEFAULT_IST_SAMPLE_OFFSET_UTC_MS
): void {
  if (!rows || typeof rows !== "object") {
    offlineSolarEphemerisMap = null;
    offlineSampleOffsetUtcMs = DEFAULT_IST_SAMPLE_OFFSET_UTC_MS;
    return;
  }
  const map = new Map<string, number>();
  for (const [k, v] of Object.entries(rows)) {
    const dt = sanitizeTbdIsoDate(k);
    const num = Number(v);
    if (dt && Number.isFinite(num)) {
      map.set(dt, normalizeDeg360(num));
    }
  }
  offlineSolarEphemerisMap = map.size > 0 ? map : null;
  offlineSampleOffsetUtcMs =
    Number.isFinite(sampleOffsetUtcMs) && sampleOffsetUtcMs >= 0 && sampleOffsetUtcMs < MS_PER_DAY
      ? sampleOffsetUtcMs
      : DEFAULT_IST_SAMPLE_OFFSET_UTC_MS;
}

function utcMsToIsoDay(dayStartUtcMs: number): string {
  const dt = new Date(dayStartUtcMs);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(
    dt.getUTCDate()
  ).padStart(2, "0")}`;
}

function unwrapAngleStepDeg(a: number, b: number): number {
  let d = b - a;
  if (d < -180) d += 360;
  else if (d > 180) d -= 360;
  return d;
}

/**
 * Exact UTC decimal calendar year for ΔT piecewise boundary evaluation (P2-4).
 */
function utcMsToDecimalYear(utcMs: number): number {
  const dt = new Date(utcMs);
  const y = dt.getUTCFullYear();
  const yearStart = Date.UTC(y, 0, 1);
  const nextYearStart = Date.UTC(y + 1, 0, 1);
  return y + (utcMs - yearStart) / (nextYearStart - yearStart);
}

/**
 * Full Espenak & Meeus piecewise ΔT = TT - UT polynomials (in seconds) across 1800–2200+ (P1-2).
 * Restores high-order terms at <1860, 1860–1900, and 1986–2005 (< 0.08s continuity across all knots).
 */
function estimateDeltaTSeconds(year: number): number {
  if (year < 1860) {
    const t = year - 1800;
    return (
      13.72 -
      0.332447 * t +
      0.0068612 * t * t +
      0.0041116 * t ** 3 -
      0.00037436 * t ** 4 +
      0.0000121272 * t ** 5 -
      0.0000001699 * t ** 6 +
      0.000000000875 * t ** 7
    );
  }
  if (year < 1900) {
    const t = year - 1860;
    return (
      7.62 +
      0.5737 * t -
      0.251754 * t * t +
      0.01680668 * t ** 3 -
      0.0004473624 * t ** 4 +
      t ** 5 / 233174
    );
  }
  if (year < 1920) {
    const t = year - 1900;
    return -2.79 + 1.494119 * t - 0.0598939 * t * t + 0.0061966 * t ** 3 - 0.000197 * t ** 4;
  }
  if (year < 1941) {
    const t = year - 1920;
    return 21.2 + 0.84493 * t - 0.0761 * t * t + 0.0020936 * t ** 3;
  }
  if (year < 1961) {
    const t = year - 1950;
    return 29.07 + 0.407 * t - (t * t) / 233 + t ** 3 / 2547;
  }
  if (year < 1986) {
    const t = year - 1975;
    return 45.45 + 1.067 * t - (t * t) / 260 - t ** 3 / 718;
  }
  if (year < 2005) {
    const t = year - 2000;
    return (
      63.86 +
      0.3345 * t -
      0.060374 * t * t +
      0.0017275 * t ** 3 +
      0.000651814 * t ** 4 +
      0.00002373599 * t ** 5
    );
  }
  if (year < 2050) {
    const t = year - 2000;
    return 62.92 + 0.32217 * t + 0.005589 * t * t;
  }
  if (year <= 2150) {
    const u = (year - 1820) / 100;
    return -20 + 32 * u * u - 0.5628 * (2150 - year);
  }
  const u = (year - 1820) / 100;
  return -20 + 32 * u * u;
}

/**
 * Pure analytical Jean Meeus (Ch. 25) true apparent geocentric ecliptic solar longitude λ in [0, 360)
 * with full Espenak & Meeus ΔT correction. Never reads offlineSolarEphemerisMap (P1-1).
 */
export function computeAnalyticalSolarLongitudeDeg(utcMs: number): number {
  const jdUt = utcMs / MS_PER_DAY + 2440587.5;
  const decYear = utcMsToDecimalYear(utcMs);
  const jdTt = jdUt + estimateDeltaTSeconds(decYear) / 86400;
  const T = (jdTt - 2451545.0) / 36525.0;
  const T2 = T * T;

  // Geometric mean longitude of the Sun (deg)
  const L0 = normalizeDeg360(280.46646 + 36000.76983 * T + 0.0003032 * T2);
  // Mean anomaly of the Sun (deg)
  const M = normalizeDeg360(357.52911 + 35999.05029 * T - 0.0001537 * T2);
  const Mrad = M * DEG2RAD;

  // Sun's Equation of Center (captures elliptical orbit: perihelion fast, aphelion slow)
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T2) * Math.sin(Mrad) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * Mrad) +
    0.000289 * Math.sin(3 * Mrad);

  // True longitude
  const trueLong = L0 + C;

  // Apparent longitude (aberration + lunar-node nutation)
  const omega = 125.04 - 1934.136 * T;
  const apparentLong = trueLong - 0.00569 - 0.00478 * Math.sin(omega * DEG2RAD);
  return normalizeDeg360(apparentLong);
}

/**
 * Computes apparent geocentric ecliptic solar longitude λ in degrees [0, 360) for any UTC ms.
 * Consults the hydrated offline ephemeris table first using wrap-safe Catmull-Rom cubic interpolation
 * (C1 smooth, < 0.4ms midday error; linear fallback at table edges) aligned to offlineSampleOffsetUtcMs,
 * and falls back cleanly to computeAnalyticalSolarLongitudeDeg outside cached bounds.
 */
export function computeSolarLongitudeDeg(utcMs: number): number {
  if (offlineSolarEphemerisMap && offlineSolarEphemerisMap.size > 0) {
    const shifted = utcMs - offlineSampleOffsetUtcMs;
    const day0Ms = Math.floor(shifted / MS_PER_DAY) * MS_PER_DAY;
    const frac = (shifted - day0Ms) / MS_PER_DAY;
    const lam0 = offlineSolarEphemerisMap.get(utcMsToIsoDay(day0Ms));
    if (lam0 !== undefined) {
      if (Math.abs(frac) < 1e-9) return lam0;
      const lam1 = offlineSolarEphemerisMap.get(utcMsToIsoDay(day0Ms + MS_PER_DAY));
      if (lam1 !== undefined) {
        const lamM1 = offlineSolarEphemerisMap.get(utcMsToIsoDay(day0Ms - MS_PER_DAY));
        const lamP2 = offlineSolarEphemerisMap.get(utcMsToIsoDay(day0Ms + 2 * MS_PER_DAY));
        if (lamM1 !== undefined && lamP2 !== undefined) {
          // Wrap-safe 4-point Catmull-Rom cubic spline (P2-1)
          const y0 = 0;
          const ym1 = unwrapAngleStepDeg(lam0, lamM1);
          const y1 = unwrapAngleStepDeg(lam0, lam1);
          const y2 = y1 + unwrapAngleStepDeg(lam1, lamP2);
          const f = frac;
          const f2 = f * f;
          const f3 = f2 * f;
          const interp =
            0.5 *
            (2 * y0 +
              (-ym1 + y1) * f +
              (2 * ym1 - 5 * y0 + 4 * y1 - y2) * f2 +
              (-ym1 + 3 * y0 - 3 * y1 + y2) * f3);
          return normalizeDeg360(lam0 + interp);
        }
        const diff = unwrapAngleStepDeg(lam0, lam1);
        return normalizeDeg360(lam0 + diff * frac);
      }
    }
  }

  return computeAnalyticalSolarLongitudeDeg(utcMs);
}

/**
 * Unwrapped solar longitude relative to a reference anchor UTC timestamp.
 * Ensures smooth monotonic progression across 360° -> 0° wrap boundaries for Newton-Raphson inversion.
 */
function computeUnwrappedSolarDeltaDeg(anchorUtcMs: number, targetUtcMs: number, lambda0: number): number {
  const rawLambda = computeSolarLongitudeDeg(targetUtcMs);
  const approxRevs = (targetUtcMs - anchorUtcMs) / (TROPICAL_YEAR_DAYS * MS_PER_DAY);
  const baseRevs = Math.floor(approxRevs);
  let bestDelta = 0;
  let bestErr = Infinity;
  const approxDeg = approxRevs * 360;
  for (let k = baseRevs - 1; k <= baseRevs + 2; k++) {
    const candidate = k * 360 + (rawLambda - lambda0);
    const err = Math.abs(candidate - approxDeg);
    if (err < bestErr) {
      bestErr = err;
      bestDelta = candidate;
    }
  }
  return bestDelta;
}

/**
 * Newton-Raphson inversion solving λ(t) = λ(anchorUtcMs) + deltaDeg to < 10^-6° precision.
 * Naturally reproduces Earth's elliptical orbit (perihelion ~29.4d vs aphelion ~31.5d per 30°)
 * and Gregorian leap years without linear 365/366 compression.
 */
export function solveEllipticalSolarOffsetUtcMs(
  anchorUtcMs: number,
  deltaDeg: number
): { targetUtcMs: number; lambda0: number; lambdaTarget: number; residualDeg: number } {
  const lambda0 = computeSolarLongitudeDeg(anchorUtcMs);
  const lambdaTarget = normalizeDeg360(lambda0 + deltaDeg);
  let t = anchorUtcMs + (deltaDeg / 360) * TROPICAL_YEAR_DAYS * MS_PER_DAY;
  const epsMs = 60_000; // 1-minute central difference step
  const MIN_SOLAR_RATE = 0.85 / MS_PER_DAY;
  const MAX_SOLAR_RATE = 1.15 / MS_PER_DAY;
  const MEAN_SOLAR_RATE = 360 / (TROPICAL_YEAR_DAYS * MS_PER_DAY);
  const MAX_STEP_MS = 5 * MS_PER_DAY;
  let residualDeg = 0;

  for (let iter = 0; iter < 12; iter++) {
    const curDelta = computeUnwrappedSolarDeltaDeg(anchorUtcMs, t, lambda0);
    residualDeg = deltaDeg - curDelta;
    if (Math.abs(residualDeg) < 1e-7) break;

    const dPlus = computeUnwrappedSolarDeltaDeg(anchorUtcMs, t + epsMs, lambda0);
    const dMinus = computeUnwrappedSolarDeltaDeg(anchorUtcMs, t - epsMs, lambda0);
    // Seam-safe physical solar speed clamp prevents derivative sign flips or spikes at cache boundaries (P0-3)
    let derivDegPerMs = (dPlus - dMinus) / (2 * epsMs);
    if (!Number.isFinite(derivDegPerMs) || derivDegPerMs < MIN_SOLAR_RATE || derivDegPerMs > MAX_SOLAR_RATE) {
      derivDegPerMs = MEAN_SOLAR_RATE;
    }
    const stepMs = Math.max(-MAX_STEP_MS, Math.min(MAX_STEP_MS, residualDeg / derivDegPerMs));
    t += stepMs;
  }

  return { targetUtcMs: t, lambda0, lambdaTarget, residualDeg: Math.abs(residualDeg) };
}

/**
 * Converts an IST calendar date (YYYY-MM-DD) + IST session open time (HH:MM) to UTC ms.
 */
export function istDateTimeToUtcMs(isoDate: string, istHour: number, istMinute: number): number | null {
  const clean = sanitizeTbdIsoDate(isoDate);
  if (!clean) return null;
  const [y, mo, d] = clean.split("-").map(Number);
  const istWallMs = Date.UTC(y, mo - 1, d, istHour, istMinute, 0, 0);
  return istWallMs - IST_OFFSET_MS;
}

export function formatUtcMsToIst(utcMs: number): { date: string; time: string; full: string; shortDate: string } {
  const istDt = new Date(utcMs + IST_OFFSET_MS);
  const y = istDt.getUTCFullYear();
  const mo = istDt.getUTCMonth();
  const d = istDt.getUTCDate();
  const hh = istDt.getUTCHours();
  const mm = istDt.getUTCMinutes();
  const date = `${y}-${String(mo + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const time = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  const shortDate = `${String(d).padStart(2, "0")} ${MONTH_NAMES[mo]} '${String(y).slice(-2)}`;
  return { date, time, full: `${date} ${time} IST`, shortDate };
}

function parseIsoDayUtcMs(raw: string | undefined): number | null {
  if (!raw) return null;
  const m = raw.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return Date.UTC(y, mo - 1, d);
}

function getIsoWeekMondayMs(utcDayMs: number): number {
  const dow = new Date(utcDayMs).getUTCDay();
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

export function detectExchangeSession(symbol?: string, candles?: CandleData[]): TbdExchangeSession {
  const norm = (symbol || "").trim().toUpperCase();
  if (/CRUDE|NATURAL|NATGAS|COPPER|ZINC|ALUM|LEAD|NICKEL|MCX/.test(norm)) return "MCX";
  if (/NIFTY|SENSEX|BANKEX|VIX|\^NSE|\^BSE/.test(norm)) return "NSE";
  if (candles && candles.length > 0) {
    const start = Math.max(0, candles.length - 80);
    for (let i = start; i < candles.length; i++) {
      const m = candles[i].timestamp?.match(/(\d{2}):(\d{2})/);
      if (m && Number(m[1]) >= 16) return "MCX";
    }
  }
  return "NSE";
}

function formatDegreeLabel(deg: number): string {
  return Number.isInteger(deg) ? `${deg}°` : `${Number(deg.toFixed(2))}°`;
}

/**
 * Generates a daily IST solar longitude ephemeris table for [startYear..endYear]
 * (used by the manual 1-year / custom-range offline cache generator).
 */
export function generateDailyIstEphemerisTable(
  startYear: number,
  endYear: number
): { date: string; lambdaDeg: number }[] {
  const sY = Math.max(1850, Math.min(2150, Math.round(startYear)));
  const eY = Math.max(sY, Math.min(2150, Math.round(endYear)));
  const rows: { date: string; lambdaDeg: number }[] = [];
  let curMs = Date.UTC(sY, 0, 1);
  const endMs = Date.UTC(eY, 11, 31);
  while (curMs <= endMs) {
    const dt = new Date(curMs);
    const iso = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(
      dt.getUTCDate()
    ).padStart(2, "0")}`;
    // Sample at 09:15 IST (03:45 UTC) using pure analytical Meeus (never self-seeding from cache — P1-1)
    const utcSampleMs = curMs + DEFAULT_IST_SAMPLE_OFFSET_UTC_MS;
    const lam = Math.round(computeAnalyticalSolarLongitudeDeg(utcSampleMs) * 1_000_000) / 1_000_000;
    rows.push({ date: iso, lambdaDeg: lam });
    curMs += MS_PER_DAY;
  }
  return rows;
}

const tbdDailyIndexCache = new WeakMap<CandleData[], { col: number; date: string; ms: number }[]>();

function getDailyCandleIndex(candles: CandleData[]): { col: number; date: string; ms: number }[] {
  const cached = tbdDailyIndexCache.get(candles);
  if (cached) return cached;
  const out: { col: number; date: string; ms: number }[] = [];
  let lastPrefix = "";
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (c.gridCol < 0 || !c.timestamp) continue;
    const prefix = c.timestamp.slice(0, 10);
    if (prefix === lastPrefix) continue;
    const ms = parseIsoDayUtcMs(prefix);
    if (ms !== null) {
      lastPrefix = prefix;
      out.push({ col: c.gridCol, date: prefix, ms });
    }
  }
  tbdDailyIndexCache.set(candles, out);
  return out;
}

/**
 * Computes standalone Time by Degrees (TBD) markers for the active chart series,
 * supporting historical back-validation AND forward projection into future chart space.
 * Strictly isolated from Seasonal Cycles (`TimeCycleEngine.ts`) and bullion-excluded.
 */
export function computeTimeByDegreesMarkers(params: {
  candles: CandleData[];
  config: TimeByDegreesConfig;
  timePerUnit?: string;
  activeSymbol?: string;
  tieredSeeds?: TieredSeed[];
}): TbdDegreeMarker[] {
  const { candles, config, timePerUnit, activeSymbol, tieredSeeds } = params;
  if (!config?.enabled || !candles || candles.length === 0) return [];
  if (activeSymbol && isBullionOrExcluded(activeSymbol)) return [];

  const parsedCandles = getDailyCandleIndex(candles);
  if (parsedCandles.length === 0) return [];

  const firstParsed = parsedCandles[0];
  const lastParsed = parsedCandles[parsedCandles.length - 1];
  const minMs = firstParsed.ms;
  const maxMs = lastParsed.ms;

  const tfRaw = (timePerUnit || "1D").trim();
  const tfSpec = parseTimeframeSpec(tfRaw);
  const tfMinutes = getTimeframeMinutes(tfRaw) ?? 1440;
  const isIntraday = tfMinutes < 1440;
  const isMonthly = tfSpec.canonical === "1M";
  const isWeekly = tfSpec.canonical === "1W";
  const isDaily = !isIntraday && !isMonthly && !isWeekly;

  const exchange = detectExchangeSession(activeSymbol, candles);
  const sessionStartHour = 9;
  const sessionStartMin = exchange === "MCX" ? 0 : 15;
  const sessionTotalMin = exchange === "MCX" ? 23 * 60 + 30 - 9 * 60 : 15 * 60 + 30 - (9 * 60 + 15);
  const intradayBarsPerDay = isIntraday
    ? Math.max(1, Math.ceil(sessionTotalMin / Math.max(1, tfMinutes)))
    : 1;

  // Resolve active anchor date & label according to anchorKind (BIRTH vs SWING) with strict HTF/Intraday lane isolation
  const preset = getTbdBirthPresetForSymbol(activeSymbol);
  let anchorDate: string | null = null;
  let anchorLabel = "Anchor";

  let anchorHour = sessionStartHour;
  let anchorMin = sessionStartMin;

  if (config.anchorKind === "BIRTH") {
    const primaryBirth = config.birthDate || preset?.birthDate || firstParsed.date;
    const firstTrade = config.firstTradeDate || preset?.firstTradeDate || null;
    anchorDate = config.useFirstTradeDate && firstTrade ? firstTrade : primaryBirth;
    anchorLabel = config.useFirstTradeDate && firstTrade
      ? `${config.birthLabel || preset?.label || "Birth"} (1st Trade)`
      : config.birthLabel || preset?.label || "Birth";
  } else {
    // SWING / User-Defined anchor — check linked 3-Tier seed in matching lane first
    if (config.linkedSeedId && tieredSeeds && tieredSeeds.length > 0) {
      const targetLane = tfSpec.lane;
      const linked = tieredSeeds.find(
        (s) =>
          s.id === config.linkedSeedId &&
          s.active &&
          s.lane === targetLane &&
          isSeedVisibleOnTimeframe(s, tfSpec.canonical)
      );
      if (linked?.date) {
        anchorDate = sanitizeTbdIsoDate(linked.date.slice(0, 10));
        anchorLabel = linked.name || `${linked.polarity === "HIGH" ? "High" : "Low"} Seed`;
        const tm = linked.date.match(/[T\s](\d{2}):(\d{2})/);
        if (isIntraday && tm) {
          anchorHour = Math.min(23, Math.max(0, Number(tm[1])));
          anchorMin = Math.min(59, Math.max(0, Number(tm[2])));
        }
      }
    }
    if (!anchorDate) {
      anchorDate = config.swingDate || lastParsed.date;
      anchorLabel = config.swingDate ? "User Swing" : "Latest Bar";
    }
  }

  if (!anchorDate) return [];
  const anchorUtcMs = istDateTimeToUtcMs(anchorDate, anchorHour, anchorMin);
  if (anchorUtcMs === null) return [];

  const firstMondayMs = getIsoWeekMondayMs(firstParsed.ms);
  const firstDt = new Date(firstParsed.ms);
  const firstYear = firstDt.getUTCFullYear();
  const firstMonth = firstDt.getUTCMonth();

  const sessionStartMinOfDay = sessionStartHour * 60 + sessionStartMin;

  const resolveChartCol = (
    targetDayMs: number,
    exactIsoDate: string,
    istMinOfDay: number
  ): { col: number; mappedDate: string } | null => {
    if (isDaily) {
      const col = firstParsed.col + Math.round((targetDayMs - firstParsed.ms) / MS_PER_DAY);
      if (col < 0) return null;
      // Find nearest actual trading bar date if historical
      let mappedDate = exactIsoDate;
      if (targetDayMs <= maxMs && targetDayMs >= minMs) {
        let lo = 0;
        let hi = parsedCandles.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (parsedCandles[mid].ms < targetDayMs) lo = mid + 1;
          else hi = mid;
        }
        const bar = parsedCandles[lo];
        if (bar && Math.abs(bar.ms - targetDayMs) <= 4 * MS_PER_DAY) {
          mappedDate = bar.date;
        }
      }
      return { col, mappedDate };
    }
    if (isWeekly) {
      const targetMon = getIsoWeekMondayMs(targetDayMs);
      const col = firstParsed.col + Math.round((targetMon - firstMondayMs) / (7 * MS_PER_DAY));
      return col >= 0 ? { col, mappedDate: exactIsoDate } : null;
    }
    if (isMonthly) {
      const dt = new Date(targetDayMs);
      const monthDiff = (dt.getUTCFullYear() - firstYear) * 12 + (dt.getUTCMonth() - firstMonth);
      const col = firstParsed.col + monthDiff;
      return col >= 0 ? { col, mappedDate: exactIsoDate } : null;
    }
    // Intraday lane (P1-5 weekend roll forward + P1-6 HH:MM in-session bar precision)
    if (targetDayMs < minMs) return null;
    const barOffsetInSession = Math.max(
      0,
      Math.min(
        intradayBarsPerDay - 1,
        Math.floor((istMinOfDay - sessionStartMinOfDay) / Math.max(1, tfMinutes))
      )
    );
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
        if (match.ms === targetDayMs) {
          // Find nearest intraday candle on that exact trading date by HH:MM
          let bestCol = match.col;
          let bestDiff = Infinity;
          for (let ci = 0; ci < candles.length; ci++) {
            const c = candles[ci];
            if (c.gridCol < 0 || !c.timestamp || !c.timestamp.startsWith(match.date)) continue;
            const tm = c.timestamp.match(/[T\s](\d{2}):(\d{2})/);
            if (!tm) continue;
            const cMin = Number(tm[1]) * 60 + Number(tm[2]);
            const diff = Math.abs(cMin - istMinOfDay);
            if (diff < bestDiff) {
              bestDiff = diff;
              bestCol = c.gridCol;
            }
          }
          return { col: bestCol, mappedDate: match.date };
        }
        return { col: match.col, mappedDate: match.date };
      }
      return null;
    }
    const wdForward = countWeekdaysForward(maxMs, targetDayMs);
    const targetDow = new Date(targetDayMs).getUTCDay();
    const isTargetWeekend = targetDow === 0 || targetDow === 6;
    const effectiveWd = isTargetWeekend ? wdForward + 1 : Math.max(1, wdForward);
    const intraOffset = isTargetWeekend ? 0 : barOffsetInSession;
    const col = Math.max(0, lastParsed.col + effectiveWd * intradayBarsPerDay + intraOffset);
    return { col, mappedDate: exactIsoDate };
  };

  const lookAheadYears = Math.max(1, Math.min(5, Math.round(config.lookAheadYears || 1)));
  const horizonDays = isIntraday ? Math.min(lookAheadYears, 2) * 365 : lookAheadYears * 365;
  const futureHorizonMs = Math.max(maxMs, anchorUtcMs) + horizonDays * MS_PER_DAY;
  const angles = sanitizeTbdAnglesList(config.angles);
  const lambda0 = computeSolarLongitudeDeg(anchorUtcMs);
  const color = config.circleMode === "ELLIPTICAL_SOLAR" ? "#0369A1" : "#B45309";
  const stepDaysPerRev = config.circleMode === "ELLIPTICAL_SOLAR" ? TROPICAL_YEAR_DAYS : 360;
  const revMs = stepDaysPerRev * MS_PER_DAY;

  const markers: TbdDegreeMarker[] = [];
  const seenKeys = new Set<string>();

  // Determine revolutions to project: always Revolution 0 (direct angles from anchor),
  // plus repeating 360° revolutions covering the current & future window if enabled (P0-4: no +40 cap!)
  const revOffsets: number[] = [0];
  if (config.repeatCurrentWindow && anchorUtcMs < futureHorizonMs) {
    const firstVisibleRev = Math.max(1, Math.floor((minMs - anchorUtcMs) / revMs));
    const trueLastRev = Math.max(
      firstVisibleRev,
      Math.floor((futureHorizonMs - anchorUtcMs) / revMs)
    );
    // Keep up to recent 3 revolutions + future revolutions so multi-decade births plot visibly on the active screen
    const startRepeat = Math.max(firstVisibleRev, trueLastRev - lookAheadYears - 2);
    for (let r = startRepeat; r <= trueLastRev; r++) {
      if (r > 0 && !revOffsets.includes(r)) revOffsets.push(r);
    }
  }

  for (const rev of revOffsets) {
    for (const baseAngle of angles) {
      // Multi-revolution user angles (> 360°) only emit once from anchor (rev === 0) to avoid redundant stacking
      if (rev > 0 && baseAngle > 360) continue;

      const totalDeltaDeg = rev * 360 + baseAngle;
      let targetUtcMs: number;
      let lambdaTarget: number;

      if (config.circleMode === "ELLIPTICAL_SOLAR") {
        const solved = solveEllipticalSolarOffsetUtcMs(anchorUtcMs, totalDeltaDeg);
        targetUtcMs = solved.targetUtcMs;
        lambdaTarget = solved.lambdaTarget;
      } else {
        targetUtcMs = anchorUtcMs + totalDeltaDeg * MS_PER_DAY;
        lambdaTarget = computeSolarLongitudeDeg(targetUtcMs);
      }

      if (targetUtcMs > futureHorizonMs) continue;
      const ist = formatUtcMsToIst(targetUtcMs);
      const targetDayMs = parseIsoDayUtcMs(ist.date);
      if (targetDayMs === null) continue;
      if (isIntraday && targetDayMs < minMs) continue;

      const timeMatch = ist.time.match(/^(\d{2}):(\d{2})/);
      const istMinOfDay = timeMatch ? Number(timeMatch[1]) * 60 + Number(timeMatch[2]) : sessionStartMinOfDay;
      const resolved = resolveChartCol(targetDayMs, ist.date, istMinOfDay);
      if (!resolved) continue;

      const dedupKey = `${resolved.col}|${totalDeltaDeg.toFixed(3)}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      const elapsedDays = Math.round(((targetUtcMs - anchorUtcMs) / MS_PER_DAY) * 100) / 100;
      const degLabel = formatDegreeLabel(baseAngle);
      const revPrefix = rev > 0 ? `R${rev + 1}·` : "";
      const modeShort = config.circleMode === "ELLIPTICAL_SOLAR" ? "☉" : "1d°";
      const badgeTag = `TBD ${modeShort}${revPrefix}${degLabel}`;
      const fullTag = `TBD ${revPrefix}${degLabel} (Δθ=${formatDegreeLabel(totalDeltaDeg)} · Δ${elapsedDays}d · λ${lambda0.toFixed(
        1
      )}°→${lambdaTarget.toFixed(1)}°)`;

      markers.push({
        id: `tbd-${resolved.col}-${totalDeltaDeg}`,
        gridCol: resolved.col,
        exactIstTimestamp: ist.full,
        exactIstDate: ist.date,
        shortDate: ist.shortDate,
        mappedBarDate: resolved.mappedDate,
        anchorDate,
        anchorKind: config.anchorKind,
        anchorLabel,
        circleMode: config.circleMode,
        lambda0,
        lambdaTarget,
        deltaDeg: totalDeltaDeg,
        baseAngle,
        revolution: rev + 1,
        elapsedDays,
        isFuture: targetDayMs > maxMs,
        badgeTag,
        fullTag,
        color,
        exchange,
      });
    }
  }

  return markers.sort((a, b) => a.gridCol - b.gridCol || a.deltaDeg - b.deltaDeg);
}
