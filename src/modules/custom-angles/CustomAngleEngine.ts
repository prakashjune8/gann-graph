import { CandleData } from "../../types/gann";
import { getTimeframeLane, getTimeframeMinutes, TimeframeLane } from "../../utils/indianInstrumentFilter";
import { countIntradaySessionBarsBetween } from "../../utils/intradaySessionMath";

export type SteepAngleKey = "8*1" | "7*1" | "6*1" | "5*1" | "4*1" | "3*1" | "2*1";
export type BalanceAngleKey = "1*1";
export type SlowAngleKey = "1*2" | "1*3" | "1*4" | "1*5" | "1*6" | "1*7" | "1*8";
export type PresetAngleKey = SteepAngleKey | BalanceAngleKey | SlowAngleKey;

export type CustomAngleTrend = "BUY" | "SELL";
export type AngleSnapMode = "CANDLE_MAGNET" | "GRID_1_8" | "FREE";
export type AngleLatchType = "HIGH" | "LOW" | "FREE" | "GRID" | "SEED_LOW" | "SEED_HIGH";

export interface AngleRatioSpec {
  key: string;       // e.g. "2*1", "1*1", "1*4", or custom "3*2"
  priceMult: number; // P (> 0)
  timeMult: number;  // T (> 0)
}

export interface CustomGannAngle {
  id: string;
  ratioKey: string;       // e.g. "2*1", "1*1", "1*8", or custom "3*2"
  priceMult: number;      // P
  timeMult: number;       // T
  trend: CustomAngleTrend;
  color: string;
  label: string;          // e.g. "▲ 2*1", "▼ 4*1", "▲ 1*1"
  anchorCol: number;      // >= 0
  anchorPrice: number;    // >= 0
  anchorDate: string;     // Date string or column reference
  latchType: AngleLatchType;
  visible: boolean;
  lane?: TimeframeLane;   // Strict HTF (1M/1W/1D) vs INTRADAY (1m-60m/1H/custom) isolation (P0-1)
  sourceTimeframe?: string;
}

export interface AngleAnchorPreview {
  gridCol: number;
  price: number;
  dateLabel: string;
  latchType: AngleLatchType;
  screenX: number;
  screenY: number;
  candleId?: string;
}

/**
 * Permanent fixed 15-color palette across both Buy and Sell trends.
 */
export const GANN_ANGLE_COLOR_MAP: Record<PresetAngleKey, { color: string; name: string; priceMult: number; timeMult: number }> = {
  // Steep Angles (above 1*1)
  "8*1": { color: "#9F1239", name: "Deep Rose",      priceMult: 8, timeMult: 1 },
  "7*1": { color: "#A21CAF", name: "Fuchsia",        priceMult: 7, timeMult: 1 },
  "6*1": { color: "#4F46E5", name: "Indigo",         priceMult: 6, timeMult: 1 },
  "5*1": { color: "#0F766E", name: "Dark Teal",      priceMult: 5, timeMult: 1 },
  "4*1": { color: "#16A34A", name: "Vibrant Green",  priceMult: 4, timeMult: 1 },
  "3*1": { color: "#0284C7", name: "Sky Blue",       priceMult: 3, timeMult: 1 },
  "2*1": { color: "#EA580C", name: "Bright Orange",  priceMult: 2, timeMult: 1 },
  // Balance Angle
  "1*1": { color: "#DC2626", name: "Crimson Red",    priceMult: 1, timeMult: 1 },
  // Slow Angles (below 1*1)
  "1*2": { color: "#2563EB", name: "Royal Blue",     priceMult: 1, timeMult: 2 },
  "1*3": { color: "#059669", name: "Emerald Green",  priceMult: 1, timeMult: 3 },
  "1*4": { color: "#D97706", name: "Burnt Amber",    priceMult: 1, timeMult: 4 },
  "1*5": { color: "#7C3AED", name: "Royal Purple",   priceMult: 1, timeMult: 5 },
  "1*6": { color: "#0891B2", name: "Deep Teal",      priceMult: 1, timeMult: 6 },
  "1*7": { color: "#DB2777", name: "Magenta Rose",   priceMult: 1, timeMult: 7 },
  "1*8": { color: "#334155", name: "Dark Slate",     priceMult: 1, timeMult: 8 },
};

export const STEEP_ANGLE_KEYS: SteepAngleKey[] = ["8*1", "7*1", "6*1", "5*1", "4*1", "3*1", "2*1"];
export const BALANCE_ANGLE_KEYS: BalanceAngleKey[] = ["1*1"];
export const SLOW_ANGLE_KEYS: SlowAngleKey[] = ["1*2", "1*3", "1*4", "1*5", "1*6", "1*7", "1*8"];
export const ALL_PRESET_ANGLE_KEYS: PresetAngleKey[] = [
  ...STEEP_ANGLE_KEYS,
  ...BALANCE_ANGLE_KEYS,
  ...SLOW_ANGLE_KEYS,
];

export const CUSTOM_RATIO_FALLBACK_COLOR = "#6D28D9"; // Deep Violet for arbitrary custom P*T ratios
export const WEAK_MAGNET_RADIUS_PX = 20;
export const ANGLE_HIT_RADIUS_PX = 9;

export function clampAngleScale(pricePerUnit: number): number {
  if (!Number.isFinite(pricePerUnit) || pricePerUnit <= 0) return 25.0;
  return Math.min(10000, Math.max(0.0001, pricePerUnit));
}

function roundTickPrice(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  return Math.round(price * 10000) / 10000;
}

const VALID_ANGLE_LATCH_TYPES = new Set<AngleLatchType>([
  "HIGH",
  "LOW",
  "FREE",
  "GRID",
  "SEED_LOW",
  "SEED_HIGH",
]);

export const MIN_RATIO_MULT = 0.01;
export const MAX_RATIO_MULT = 1000;

export function clampRatioMult(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 1;
  return Math.round(Math.min(MAX_RATIO_MULT, Math.max(MIN_RATIO_MULT, v)) * 100) / 100;
}

export function inferAngleLane(angle: Pick<CustomGannAngle, "lane" | "sourceTimeframe" | "anchorDate">): TimeframeLane {
  if (angle.lane === "HTF" || angle.lane === "INTRADAY") return angle.lane;
  if (typeof angle.sourceTimeframe === "string" && angle.sourceTimeframe.trim()) {
    return getTimeframeLane(angle.sourceTimeframe.trim());
  }
  const dt = (angle.anchorDate || "").trim();
  if (/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}/.test(dt)) return "INTRADAY";
  return "HTF";
}

/**
 * Enforces strict HTF (1M/1W/1D) vs INTRADAY (1m-60m/1H/custom) lane isolation for Custom Gann Angles (P0-1).
 */
export function isAngleVisibleOnTimeframe(angle: CustomGannAngle, currentTf: string): boolean {
  const angleLane = inferAngleLane(angle);
  const chartLane = getTimeframeLane(currentTf || "1D");
  return angleLane === chartLane;
}

/**
 * Sanitizes a raw CustomGannAngle strictly into Quadrant I (+x >= 0, +y >= 0)
 * with finite coordinates and validated ratio/trend/lane fields (P0-1, P0-2, P0-5).
 */
export function sanitizeCustomAngle(raw: unknown): CustomGannAngle | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" && r.id.trim().length > 0 ? r.id.trim() : "";
  if (!id) return null;

  const rawRatio = typeof r.ratioKey === "string" && r.ratioKey.trim() ? r.ratioKey.trim() : "1*1";
  const spec = parseRatioSpec(rawRatio);
  const priceMult =
    typeof r.priceMult === "number" && Number.isFinite(r.priceMult) && r.priceMult >= MIN_RATIO_MULT && r.priceMult <= MAX_RATIO_MULT
      ? clampRatioMult(r.priceMult)
      : spec.priceMult;
  const timeMult =
    typeof r.timeMult === "number" && Number.isFinite(r.timeMult) && r.timeMult >= MIN_RATIO_MULT && r.timeMult <= MAX_RATIO_MULT
      ? clampRatioMult(r.timeMult)
      : spec.timeMult;
  const ratioKey = makeRatioKey(priceMult, timeMult);
  const trend: CustomAngleTrend = r.trend === "SELL" ? "SELL" : "BUY";
  const anchorCol =
    typeof r.anchorCol === "number" && Number.isFinite(r.anchorCol) && r.anchorCol >= 0
      ? Math.round(r.anchorCol * 100) / 100
      : 0;
  const anchorPrice =
    typeof r.anchorPrice === "number" && Number.isFinite(r.anchorPrice) && r.anchorPrice >= 0
      ? roundTickPrice(r.anchorPrice)
      : 0;
  const anchorDate =
    typeof r.anchorDate === "string" && r.anchorDate.trim().length > 0
      ? r.anchorDate.trim()
      : `T+${anchorCol.toFixed(1)}`;
  const latchType: AngleLatchType = VALID_ANGLE_LATCH_TYPES.has(r.latchType as AngleLatchType)
    ? (r.latchType as AngleLatchType)
    : "FREE";
  const color =
    typeof r.color === "string" && r.color.trim().length > 0
      ? r.color.trim()
      : getAngleColor(ratioKey);
  const label = formatAngleLabel(trend, ratioKey);
  const sourceTimeframe =
    typeof r.sourceTimeframe === "string" && r.sourceTimeframe.trim().length > 0
      ? r.sourceTimeframe.trim()
      : undefined;
  const lane = inferAngleLane({
    lane: r.lane === "HTF" || r.lane === "INTRADAY" ? r.lane : undefined,
    sourceTimeframe,
    anchorDate,
  });

  return {
    id,
    ratioKey,
    priceMult,
    timeMult,
    trend,
    color,
    label,
    anchorCol,
    anchorPrice,
    anchorDate,
    latchType,
    visible: r.visible !== false,
    lane,
    ...(sourceTimeframe ? { sourceTimeframe } : {}),
  };
}

export function sanitizeCustomAnglesList(raw: unknown): CustomGannAngle[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CustomGannAngle[] = [];
  for (const item of raw) {
    const clean = sanitizeCustomAngle(item);
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id);
      out.push(clean);
    }
  }
  return out;
}

/**
 * Parses YYYY-MM-DD or YYYY-MM-DD HH:mm(:ss) as timezone-agnostic wall-clock milliseconds
 * so IST timestamps never drift across local timezone boundaries.
 */
function parseAngleWallClockMs(raw: string): number {
  if (!raw || typeof raw !== "string") return NaN;
  const s = raw.trim();
  const m = s.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (!m) return NaN;
  const yr = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const dy = Number(m[3]);
  const hr = m[4] !== undefined ? Number(m[4]) : 0;
  const mi = m[5] !== undefined ? Number(m[5]) : 0;
  const sc = m[6] !== undefined ? Number(m[6]) : 0;
  return Date.UTC(yr, mo, dy, hr, mi, sc);
}

const angleCandleMsCache = new WeakMap<readonly CandleData[], number[]>();
const angleDisplayColCache = new WeakMap<readonly CandleData[], Map<string, number>>();
const angleMcxSessionCache = new WeakMap<readonly CandleData[], boolean>();

/** Mirrors TimeCycleEngine.detectMcxIntradaySession (MCX 09:00-23:30 IST vs NSE/BSE 09:15-15:30 IST). */
function detectAngleMcxSession(candles: readonly CandleData[], msArr: number[]): boolean {
  const cached = angleMcxSessionCache.get(candles);
  if (cached !== undefined) return cached;
  let isMcx = false;
  // Strided full-series scan so midday 1m MCX charts still detect 09:00-23:30 IST sessions (Gamma P2)
  const stride = Math.max(1, Math.floor(candles.length / 256));
  for (let i = 0; i < candles.length; i += stride) {
    const ms = msArr[i];
    if (!Number.isFinite(ms)) continue;
    const dt = new Date(ms);
    const mins = dt.getUTCHours() * 60 + dt.getUTCMinutes();
    if (mins >= 16 * 60 || (mins >= 9 * 60 && mins < 9 * 60 + 15)) {
      isMcx = true;
      break;
    }
  }
  angleMcxSessionCache.set(candles, isMcx);
  return isMcx;
}

function getAngleCandleMsIndex(candles: readonly CandleData[]): number[] {
  let cached = angleCandleMsCache.get(candles);
  if (cached) return cached;
  cached = new Array<number>(candles.length);
  for (let i = 0; i < candles.length; i++) {
    cached[i] = parseAngleWallClockMs(candles[i].timestamp || "");
  }
  angleCandleMsCache.set(candles, cached);
  return cached;
}

/**
 * Resolves a committed Gann angle's anchorDate onto the active timeframe's candles
 * (preserving exact "1m" vs "1M" case) so switching between 1M/1W/1D/1H/15m/8m/4m/2m/1m/custom
 * keeps the angle attached to its true bar/date instead of drifting to a stale column number.
 * Falls back cleanly to clamped fallbackCol for non-date (T+col) FREE/GRID anchors.
 */
export function resolveAngleDisplayCol(
  anchorDate: string | undefined,
  fallbackCol: number,
  candles: readonly CandleData[],
  currentTimeframe: string
): number {
  const safeFallback = Number.isFinite(fallbackCol) && fallbackCol >= 0 ? fallbackCol : 0;
  if (!anchorDate || !candles.length) return safeFallback;
  const trimmed = anchorDate.trim();
  if (!trimmed || trimmed.startsWith("T+")) return safeFallback;

  let colMap = angleDisplayColCache.get(candles);
  if (!colMap) {
    colMap = new Map<string, number>();
    angleDisplayColCache.set(candles, colMap);
  }
  const tf = (currentTimeframe || "1D").trim();
  const cacheKey = `${trimmed}|${safeFallback}|${tf}`;
  const hit = colMap.get(cacheKey);
  if (hit !== undefined) return hit;

  const isMonthly = tf === "1M" || tf === "1 Month" || tf.toUpperCase() === "MONTHLY";
  const isWeekly = tf === "1W" || tf === "1 Week" || tf.toUpperCase() === "WEEKLY";
  const isDaily = tf === "1D" || tf === "1 Day" || tf.toUpperCase() === "DAILY";
  const tfMinutes = getTimeframeMinutes(tf) ?? 1440;
  const isIntraday = tfMinutes < 1440;
  const datePart = trimmed.slice(0, 10);
  const ymPart = trimmed.slice(0, 7);

  let resolved = safeFallback;
  const targetMs = parseAngleWallClockMs(trimmed);
  const hasTime = trimmed.length > 10 && /[T\s]\d{1,2}:\d{2}/.test(trimmed);

  if (isMonthly) {
    for (let i = 0; i < candles.length; i++) {
      if ((candles[i].timestamp || "").slice(0, 7) === ymPart) {
        resolved = Math.max(0, candles[i].gridCol);
        colMap.set(cacheKey, resolved);
        return resolved;
      }
    }
  } else if (isDaily) {
    for (let i = 0; i < candles.length; i++) {
      if ((candles[i].timestamp || "").slice(0, 10) === datePart) {
        resolved = Math.max(0, candles[i].gridCol);
        colMap.set(cacheKey, resolved);
        return resolved;
      }
    }
  }

  if (Number.isFinite(targetMs)) {
    const msArr = getAngleCandleMsIndex(candles);
    let lo = 0;
    let hi = candles.length - 1;
    let bestIdx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const cm = msArr[mid];
      if (!Number.isFinite(cm)) {
        lo = mid + 1;
        continue;
      }
      if (cm <= targetMs) {
        bestIdx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (bestIdx >= 0) {
      const matchedDate = (candles[bestIdx].timestamp || "").slice(0, 10);
      const isFutureBeyondLast =
        bestIdx === candles.length - 1 &&
        Number.isFinite(msArr[bestIdx]) &&
        targetMs > msArr[bestIdx];

      if (isFutureBeyondLast) {
        // Extrapolate cleanly into future projection space beyond the latest candle (P0-5, P1-2)
        if (isIntraday) {
          // Exact inverse of resolveDateForGridCol/stepIntradaySessionMs: session-aware (NSE 375 / MCX 870 min/day), Mon-Fri only (P0-1)
          const isMcx = detectAngleMcxSession(candles, msArr);
          const diffCols = countIntradaySessionBarsBetween(msArr[bestIdx], targetMs, tfMinutes, isMcx);
          resolved = Math.max(0, candles[bestIdx].gridCol + diffCols);
        } else {
          const daysPerCol = isMonthly ? 30.4375 : isWeekly ? 7 : 1.0;
          const diffDays = (targetMs - msArr[bestIdx]) / 86400000;
          resolved = Math.max(0, candles[bestIdx].gridCol + diffDays / daysPerCol);
        }
      } else if (isDaily && Number.isFinite(msArr[bestIdx]) && targetMs > msArr[bestIdx]) {
        // Preserve 1D natural calendar weekend/holiday gap columns without snapping backward (P1-4)
        const diffDays = (targetMs - msArr[bestIdx]) / 86400000;
        resolved = Math.max(0, candles[bestIdx].gridCol + diffDays);
      } else if (!hasTime || matchedDate === datePart || isMonthly || isWeekly || isDaily) {
        resolved = Math.max(0, candles[bestIdx].gridCol);
      } else if (isIntraday) {
        // Missing intraday session inside loaded window: anchor cleanly at matched session boundary rather than stale fallback (P1-2)
        resolved = Math.max(0, candles[bestIdx].gridCol);
      }
    } else if (candles.length > 0 && Number.isFinite(msArr[0]) && targetMs < msArr[0]) {
      if (isDaily) {
        // Preserve pre-first-candle 1D column positions in Quadrant I (P1-4, P1-2)
        const diffDays = (msArr[0] - targetMs) / 86400000;
        resolved = Math.max(0, candles[0].gridCol - diffDays);
      } else if (isMonthly || isWeekly || isIntraday) {
        resolved = Math.max(0, candles[0].gridCol);
      }
    }
  }

  colMap.set(cacheKey, resolved);
  return resolved;
}

export interface AngleHitResult {
  angle: CustomGannAngle;
  dist: number;
  projX: number;
  projY: number;
}

export function makeRatioKey(priceMult: number, timeMult: number): string {
  const p = clampRatioMult(priceMult);
  const t = clampRatioMult(timeMult);
  return `${p}*${t}`;
}

export function formatAngleLabel(trend: CustomAngleTrend, ratioKey: string): string {
  return `${trend === "BUY" ? "▲" : "▼"} ${ratioKey}`;
}

export function getAngleColor(ratioKey: string): string {
  if (Object.prototype.hasOwnProperty.call(GANN_ANGLE_COLOR_MAP, ratioKey)) {
    return GANN_ANGLE_COLOR_MAP[ratioKey as PresetAngleKey].color;
  }
  return CUSTOM_RATIO_FALLBACK_COLOR;
}

export function parseRatioSpec(ratioKey: string): AngleRatioSpec {
  const trimmed = typeof ratioKey === "string" ? ratioKey.trim() : "";
  if (Object.prototype.hasOwnProperty.call(GANN_ANGLE_COLOR_MAP, trimmed)) {
    const preset = GANN_ANGLE_COLOR_MAP[trimmed as PresetAngleKey];
    return { key: trimmed, priceMult: preset.priceMult, timeMult: preset.timeMult };
  }
  const rawParts = trimmed.split(/[x*:/]/i).map((s) => s.trim());
  if (rawParts.length === 2 && rawParts[0].length > 0 && rawParts[1].length > 0) {
    const p = Number(rawParts[0]);
    const t = Number(rawParts[1]);
    if (
      Number.isFinite(p) &&
      p >= MIN_RATIO_MULT &&
      p <= MAX_RATIO_MULT &&
      Number.isFinite(t) &&
      t >= MIN_RATIO_MULT &&
      t <= MAX_RATIO_MULT
    ) {
      const cp = clampRatioMult(p);
      const ct = clampRatioMult(t);
      return {
        key: makeRatioKey(cp, ct),
        priceMult: cp,
        timeMult: ct,
      };
    }
  }
  return { key: "1*1", priceMult: 1, timeMult: 1 };
}

/**
 * Unified slope formula for all 15 Gann angles (8*1..2*1, 1*1, 1*2..1*8) and custom P*T ratios:
 *  - Anchor (T0, P0) strictly in Quadrant I (anchorCol >= 0, anchorPrice >= 0)
 *  - Active scale S = pricePerUnit (₹/sq)
 *  - BUY Trend  (▲): P0 + ((P / T) * S) * k
 *  - SELL Trend (▼): P0 - ((P / T) * S) * k, clamped cleanly at ₹0 on the 0 baseline.
 */
export function computeCustomAngleEndpoint(
  anchorCol: number,
  anchorPrice: number,
  priceMult: number,
  timeMult: number,
  trend: CustomAngleTrend,
  pricePerUnit: number,
  maxForwardCols: number = 60000
): { endCol: number; endPrice: number; hitsZeroBaseline: boolean } {
  const safeAnchorCol = Number.isFinite(anchorCol) && anchorCol >= 0 ? anchorCol : 0;
  const safeAnchorPrice = Number.isFinite(anchorPrice) && anchorPrice >= 0 ? anchorPrice : 0;
  const safeScale = clampAngleScale(pricePerUnit);
  const safeP = clampRatioMult(priceMult);
  const safeT = clampRatioMult(timeMult);
  const slopePerCol = (safeP / safeT) * safeScale;
  const safeMaxCols = Number.isFinite(maxForwardCols) && maxForwardCols > 0 ? maxForwardCols : 60000;

  if (trend === "BUY") {
    // Extend smoothly across long daily/intraday datasets while strictly preventing Infinity/overflow (P0-2)
    const maxPriceDeltaCols =
      Number.isFinite(slopePerCol) && slopePerCol > 0
        ? Math.max(1, Math.floor(1e8 / slopePerCol))
        : safeMaxCols;
    const safeCols = Math.min(safeMaxCols, maxPriceDeltaCols);
    const rawEndPrice = safeAnchorPrice + slopePerCol * safeCols;
    return {
      endCol: safeAnchorCol + safeCols,
      endPrice: Number.isFinite(rawEndPrice) ? Math.max(0, rawEndPrice) : safeAnchorPrice,
      hitsZeroBaseline: false,
    };
  }

  // SELL Trend: descends until hitting ₹0 baseline cleanly (never negative)
  if (safeAnchorPrice <= 0 || slopePerCol <= 0) {
    return {
      endCol: safeAnchorCol,
      endPrice: 0,
      hitsZeroBaseline: true,
    };
  }

  const colsToZero = safeAnchorPrice / slopePerCol;
  if (colsToZero <= safeMaxCols) {
    return {
      endCol: safeAnchorCol + colsToZero,
      endPrice: 0,
      hitsZeroBaseline: true,
    };
  }

  return {
    endCol: safeAnchorCol + safeMaxCols,
    endPrice: Math.max(0, safeAnchorPrice - slopePerCol * safeMaxCols),
    hitsZeroBaseline: false,
  };
}

/**
 * Resolves the live anchor preview for custom angle placement:
 *  - CANDLE_MAGNET (when Ctrl is NOT held): finds any candle within Weak Magnet radius (~20px)
 *    and latches onto whichever extreme (HIGH or LOW) is closer in vertical/pixel distance.
 *    If outside the 20px radius, cleanly releases into FREE placement.
 *  - GRID_1_8: snaps to the nearest 1/8-inch grid intersection in Quadrant I.
 *  - FREE (or Ctrl bypass): places at exact cursor (col, price) clamped to Quadrant I (>= 0).
 */
export function resolveAngleAnchorPreview(params: {
  screenX: number;
  screenY: number;
  ctrlKey: boolean;
  snapMode: AngleSnapMode;
  candles: CandleData[];
  baseUnit: number;
  scaledBase?: number;
  pricePerUnit: number;
  screenToWorld: (sx: number, sy: number) => { x: number; y: number };
  worldToScreen: (wx: number, wy: number) => { x: number; y: number };
  priceToWorldY: (price: number) => number;
  worldToPrice?: (worldY: number) => number;
}): AngleAnchorPreview {
  const {
    screenX,
    screenY,
    ctrlKey,
    snapMode,
    candles,
    baseUnit,
    scaledBase,
    pricePerUnit,
    screenToWorld,
    worldToScreen,
    priceToWorldY,
    worldToPrice,
  } = params;

  const safeScale = clampAngleScale(pricePerUnit);
  const world = screenToWorld(screenX, screenY);
  const clampedCol = Math.max(0, Number.isFinite(world.x) ? world.x / baseUnit : 0);
  const rawPrice = worldToPrice
    ? worldToPrice(Math.max(0, world.y))
    : Math.max(0, (Math.max(0, world.y) / baseUnit) * safeScale);
  const clampedPrice = Math.max(0, Number.isFinite(rawPrice) ? rawPrice : 0);

  // 1. Weak Magnet Nearest High/Low Latch (unless bypassed by Ctrl or Magnet Off)
  if (snapMode === "CANDLE_MAGNET" && !ctrlKey && candles.length > 0) {
    let bestCandle: CandleData | null = null;
    let bestLatch: "HIGH" | "LOW" = "LOW";
    let bestDist = Infinity;

    // Binary search around cursor's gridCol to inspect all candles within the 20px magnet radius even when zoomed out
    let lo = 0;
    let hi = candles.length - 1;
    let centerIdx = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      centerIdx = mid;
      if (candles[mid].gridCol < clampedCol) {
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    const pxPerBar =
      scaledBase !== undefined && Number.isFinite(scaledBase) && scaledBase > 0
        ? scaledBase
        : Math.abs(worldToScreen(baseUnit, 0).x - worldToScreen(0, 0).x);
    const searchRadius = Math.min(
      250,
      Math.max(6, Math.ceil(WEAK_MAGNET_RADIUS_PX / Math.max(0.08, pxPerBar)) + 2)
    );
    const startIdx = Math.max(0, centerIdx - searchRadius);
    const endIdx = Math.min(candles.length - 1, centerIdx + searchRadius);

    for (let i = startIdx; i <= endIdx; i++) {
      const c = candles[i];
      if (c.gridCol < 0 || c.low < 0) continue;

      const candleScreenX = worldToScreen(c.gridCol * baseUnit, 0).x;
      const dx = Math.abs(screenX - candleScreenX);
      if (dx > WEAK_MAGNET_RADIUS_PX) continue;

      const highScreenY = worldToScreen(c.gridCol * baseUnit, priceToWorldY(c.high)).y;
      const lowScreenY = worldToScreen(c.gridCol * baseUnit, priceToWorldY(c.low)).y;

      const distHigh = Math.hypot(screenX - candleScreenX, screenY - highScreenY);
      const distLow = Math.hypot(screenX - candleScreenX, screenY - lowScreenY);

      if (distHigh <= WEAK_MAGNET_RADIUS_PX && distHigh < bestDist) {
        bestDist = distHigh;
        bestCandle = c;
        bestLatch = "HIGH";
      }
      if (distLow <= WEAK_MAGNET_RADIUS_PX && distLow < bestDist) {
        bestDist = distLow;
        bestCandle = c;
        bestLatch = "LOW";
      }
    }

    if (bestCandle) {
      const latchedPrice = roundTickPrice(bestLatch === "HIGH" ? bestCandle.high : bestCandle.low);
      const exactScreen = worldToScreen(bestCandle.gridCol * baseUnit, priceToWorldY(latchedPrice));
      return {
        gridCol: bestCandle.gridCol,
        price: latchedPrice,
        dateLabel: bestCandle.timestamp,
        latchType: bestLatch,
        screenX: exactScreen.x,
        screenY: exactScreen.y,
        candleId: bestCandle.id,
      };
    }
  }

  // 2. Optional 1/8-Inch Grid Intersection Snap
  if (snapMode === "GRID_1_8" && !ctrlKey) {
    const snappedCol = Math.max(0, Math.round(clampedCol));
    const snappedRow = Math.max(0, Math.round(Math.max(0, world.y) / baseUnit));
    const rawSnappedPrice = worldToPrice
      ? worldToPrice(snappedRow * baseUnit)
      : snappedRow * safeScale;
    const snappedPrice = roundTickPrice(rawSnappedPrice);
    const snappedScreen = worldToScreen(snappedCol * baseUnit, priceToWorldY(snappedPrice));

    return {
      gridCol: snappedCol,
      price: snappedPrice,
      dateLabel: `T+${snappedCol}`,
      latchType: "GRID",
      screenX: snappedScreen.x,
      screenY: snappedScreen.y,
    };
  }

  // 3. Free Placement at Exact Cursor Coordinate (Clamped to Quadrant I: x >= 0, price >= 0)
  const roundedCol = Math.round(clampedCol * 100) / 100;
  const roundedPrice = roundTickPrice(clampedPrice);
  const clampedScreen = worldToScreen(roundedCol * baseUnit, priceToWorldY(roundedPrice));

  return {
    gridCol: roundedCol,
    price: roundedPrice,
    dateLabel: `T+${roundedCol.toFixed(1)}`,
    latchType: "FREE",
    screenX: clampedScreen.x,
    screenY: clampedScreen.y,
  };
}

/**
 * Perpendicular pixel-distance hit-testing against all visible drawn custom Gann angles
 * strictly inside Quadrant I (+x >= 0, +y >= 0). Returns the single closest ray within
 * ANGLE_HIT_RADIUS_PX (~9 px), or null if cursor is over empty space.
 */
export function hitTestCustomAngles(params: {
  screenX: number;
  screenY: number;
  customAngles: CustomGannAngle[];
  candles?: readonly CandleData[];
  currentTimeframe?: string;
  baseUnit: number;
  pricePerUnit: number;
  q1Left: number;
  q1Right: number;
  q1Top: number;
  q1Bottom: number;
  worldToScreen: (wx: number, wy: number) => { x: number; y: number };
  priceToWorldY: (price: number) => number;
  hitRadiusPx?: number;
}): AngleHitResult | null {
  const {
    screenX,
    screenY,
    customAngles,
    candles = [],
    currentTimeframe = "1D",
    baseUnit,
    pricePerUnit,
    q1Left,
    q1Right,
    q1Top,
    q1Bottom,
    worldToScreen,
    priceToWorldY,
    hitRadiusPx = ANGLE_HIT_RADIUS_PX,
  } = params;

  if (
    customAngles.length === 0 ||
    screenX < q1Left ||
    screenX > q1Right ||
    screenY < q1Top ||
    screenY > q1Bottom
  ) {
    return null;
  }

  let best: AngleHitResult | null = null;
  const maxCols = Math.max(60000, candles.length + 4000);

  for (const angle of customAngles) {
    if (!angle.visible || !isAngleVisibleOnTimeframe(angle, currentTimeframe)) continue;

    const resolvedCol = resolveAngleDisplayCol(
      angle.anchorDate,
      angle.anchorCol,
      candles,
      currentTimeframe
    );
    const startScreen = worldToScreen(
      resolvedCol * baseUnit,
      priceToWorldY(angle.anchorPrice)
    );
    const endpoint = computeCustomAngleEndpoint(
      resolvedCol,
      angle.anchorPrice,
      angle.priceMult,
      angle.timeMult,
      angle.trend,
      pricePerUnit,
      maxCols
    );
    const endScreen = worldToScreen(
      endpoint.endCol * baseUnit,
      priceToWorldY(endpoint.endPrice)
    );

    const dx = endScreen.x - startScreen.x;
    const dy = endScreen.y - startScreen.y;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq > 0 ? ((screenX - startScreen.x) * dx + (screenY - startScreen.y) * dy) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));

    const projX = startScreen.x + t * dx;
    const projY = startScreen.y + t * dy;
    const dist = Math.hypot(screenX - projX, screenY - projY);

    if (dist <= hitRadiusPx && (!best || dist < best.dist)) {
      best = { angle, dist, projX, projY };
    }
  }

  return best;
}
