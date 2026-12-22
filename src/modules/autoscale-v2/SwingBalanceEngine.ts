/**
 * W.D. Gann Swing Balancing Engine (Time + Price Points + Price-Time Squaring)
 * Module: src/modules/autoscale-v2/SwingBalanceEngine.ts
 *
 * Strictly standalone pure calculation module — completely independent of
 * SwingDetector.ts, Seasonal Cycles, and Sun/Ephemeris overlays.
 * Consumes vertices from MechanicalTrendEngine (1-Day), TwoDayMechanicalTrendEngine (2-Day),
 * and ThreeDayMechanicalTrendEngine (3-Day).
 *
 * Authenticated W.D. Gann Rules Implemented:
 *  1. Campaign-Scoped Rolling Baselines: Counter-trend max bars/points reset when a confirmed
 *     regime shift starts a new Bull or Bear campaign (prevents 2020 crash outliers from
 *     permanently suppressing 2025–2026 overbalance alerts).
 *  2. Overbalancing of Time & Price: Flags single Time Overbalance, single Price Overbalance,
 *     and highest-priority Dual Time+Price Overbalance (⚡⚡).
 *  3. True Price-Time Squaring (□ 1×1): Uses active chart scale (₹/sq) to detect when
 *     ΔPrice / pricePerUnit ≈ ΔTime (within ±8% or ±1 unit Lost-Motion tolerance).
 *  4. 1:1 Time Balance & 1:1 Price Balance: Matches prior same-direction leg within ±1 bar
 *     (for swings >= 3 bars; exact for 2-bar swings) and ±5% price range.
 *  5. 50% Rule of Eighths Retracement: Tracks both Time ratio and Price retracement % vs
 *     the immediately preceding swing.
 *  6. Live Tail Guard: Unfinished trailing leg is tagged isLive: true and never locks or
 *     repaints historical campaign baselines.
 *  7. Bounded LRU Cache keyed by (lane, sourceMode, barsVersion, pricePerUnit, minBars, minTickMove).
 */

import { formatInrPrice } from "../line-tools/CoordinateReadoutFormatter";

export type SwingBalanceDisplayMode = "COMPACT" | "FULL" | "ALERTS_ONLY";
export type SwingBalanceSourceMode = "1D" | "2D" | "3D";
export type SwingBalanceTier =
  | "DUAL_OVERBALANCE"
  | "OVERBALANCE"
  | "PRICE_TIME_SQUARE"
  | "TIME_BALANCE_1TO1"
  | "HARMONIC_OR_50_PCT"
  | "STANDARD"
  | "LIVE_TAIL";

export interface SwingSourceVertex {
  barIndex: number;
  gridCol: number;
  price: number;
  leg: "UP" | "DOWN";
  anchorType: "HIGH" | "LOW";
  isReversalFlip?: boolean;
}

export interface SwingBalanceLeg {
  id: string;
  leg: "UP" | "DOWN";
  startBarIndex: number;
  endBarIndex: number;
  startCol: number;
  endCol: number;
  startPrice: number;
  endPrice: number;
  barCount: number;
  signedBarLabel: string;
  pointMove: number;
  absPointMove: number;
  signedPriceLabel: string;
  /** Time ratio vs immediately preceding leg (e.g. 0.50 = 50% time retracement). */
  ratioVsPrevLeg: number | null;
  ratioPercentLabel: string | null;
  /** Price retracement ratio vs immediately preceding leg (e.g. 0.50 = Gann 50% Rule of Eighths). */
  priceRatioVsPrevLeg: number | null;
  /** Rate of vibration: ₹ moved per bar (absPointMove / barCount). */
  pointsPerBar: number;
  /** True when |ΔPrice / pricePerUnit - barCount| is within Lost-Motion tolerance (□ 1×1 Square). */
  isPriceTimeSquared: boolean;
  isTimeBalance1to1: boolean;
  /** True when absPointMove matches prior same-direction leg within ±5% Lost Motion. */
  isPriceBalance1to1: boolean;
  isTimeOverbalance: boolean;
  isPriceOverbalance: boolean;
  isHarmonicOr50Pct: boolean;
  isSignificant: boolean;
  isLive: boolean;
  tier: SwingBalanceTier;
  priorityScore: number;
  compactLabel: string;
  fullLabel: string;
}

export interface SwingBalanceOptions {
  lane: "HTF" | "INTRADAY";
  sourceMode: SwingBalanceSourceMode;
  barsVersion: string;
  /** Active chart scale (₹ per 1/8-inch square) for authentic Gann Price-Time Squaring. */
  pricePerUnit?: number;
  minBars?: number;
  minTickMove?: number;
}

export function sanitizeSwingBalanceDisplayMode(raw: unknown): SwingBalanceDisplayMode {
  if (raw === "FULL" || raw === "ALERTS_ONLY" || raw === "COMPACT") {
    return raw;
  }
  return "COMPACT";
}

const MAX_CACHE_ENTRIES = 24;
const swingBalanceCache = new Map<string, SwingBalanceLeg[]>();

export function clearSwingBalanceCache(): void {
  swingBalanceCache.clear();
}

function isNearHarmonicRatio(ratio: number | null): boolean {
  if (ratio === null || !Number.isFinite(ratio) || ratio <= 0) return false;
  return (
    Math.abs(ratio - 0.5) <= 0.06 ||
    Math.abs(ratio - 1.0) <= 0.06 ||
    Math.abs(ratio - 1.5) <= 0.06 ||
    Math.abs(ratio - 2.0) <= 0.08
  );
}

/**
 * Collapses raw per-bar mechanical trend vertices into true turning-point pivot nodes
 * (alternating UP peak <-> DOWN trough) in a single O(N) pass.
 */
function extractTurningPoints(vertices: readonly SwingSourceVertex[]): SwingSourceVertex[] {
  const n = vertices.length;
  if (n < 2) return [];

  const pivots: SwingSourceVertex[] = [];
  let runLeg: "UP" | "DOWN" | null = null;
  let runExtreme: SwingSourceVertex | null = null;

  for (let i = 0; i < n; i++) {
    const v = vertices[i];
    if (
      !v ||
      !Number.isFinite(v.gridCol) ||
      v.gridCol < 0 ||
      !Number.isFinite(v.price) ||
      v.price < 0
    ) {
      continue;
    }
    const safePrice = v.price < 0 ? 0 : v.price;
    if (runExtreme === null || runLeg === null) {
      runLeg = v.leg;
      runExtreme = safePrice === v.price ? v : { ...v, price: safePrice };
      continue;
    }
    if (v.leg === runLeg) {
      if (runLeg === "UP" ? safePrice >= runExtreme.price : safePrice <= runExtreme.price) {
        runExtreme = safePrice === v.price ? v : { ...v, price: safePrice };
      }
    } else {
      const last = pivots[pivots.length - 1];
      if (!last || last.gridCol !== runExtreme.gridCol || Math.abs(last.price - runExtreme.price) > 1e-9) {
        pivots.push(runExtreme);
      }
      runLeg = v.leg;
      runExtreme = safePrice === v.price ? v : { ...v, price: safePrice };
    }
  }

  if (runExtreme !== null) {
    const last = pivots[pivots.length - 1];
    if (!last || last.gridCol !== runExtreme.gridCol || Math.abs(last.price - runExtreme.price) > 1e-9) {
      pivots.push(runExtreme);
    }
  }

  return pivots;
}

/**
 * Computes Swing Balancing (Time + Price Points + Price-Time Squaring) legs with
 * campaign-scoped rolling baselines, significance gating, 7-tier priority scoring,
 * and bounded LRU memoization.
 */
export function computeSwingBalanceLegs(
  vertices: readonly SwingSourceVertex[],
  options: SwingBalanceOptions
): SwingBalanceLeg[] {
  const minBars =
    typeof options.minBars === "number" && Number.isFinite(options.minBars) && options.minBars >= 0
      ? Math.round(options.minBars)
      : 2;
  const minTickMove =
    typeof options.minTickMove === "number" && Number.isFinite(options.minTickMove) && options.minTickMove >= 0
      ? options.minTickMove
      : 0.05;
  const safePpu =
    typeof options.pricePerUnit === "number" && Number.isFinite(options.pricePerUnit) && options.pricePerUnit > 0
      ? options.pricePerUnit
      : 25;

  const cacheKey = `${options.lane}|${options.sourceMode}|${options.barsVersion}|${safePpu.toFixed(4)}|${minBars}|${minTickMove}`;
  const cached = swingBalanceCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const pivots = extractTurningPoints(vertices);
  if (pivots.length < 2) {
    return [];
  }

  const legs: SwingBalanceLeg[] = [];

  // Campaign-scoped rolling counter-trend baselines (reset on confirmed campaign regime shift!)
  let regime: "UP" | "DOWN" = pivots[1].price >= pivots[0].price ? "UP" : "DOWN";
  let maxCampaignDownBars = 0;
  let maxCampaignDownPoints = 0;
  let maxCampaignUpBars = 0;
  let maxCampaignUpPoints = 0;

  let prevLeg: SwingBalanceLeg | null = null;
  let prevSameDirUp: SwingBalanceLeg | null = null;
  let prevSameDirDown: SwingBalanceLeg | null = null;
  let campaignHigh = pivots[0].leg === "UP" ? pivots[0].price : 0;
  let campaignLow = pivots[0].leg === "DOWN" ? pivots[0].price : Infinity;

  const minBalanceBars = Math.max(2, minBars);

  for (let i = 1; i < pivots.length; i++) {
    const startV = pivots[i - 1];
    const endV = pivots[i];
    const isLive = i === pivots.length - 1;

    const startPrice = Math.max(0, startV.price);
    const endPrice = Math.max(0, endV.price);
    const pointMove = endPrice - startPrice;
    const absPointMove = Math.abs(pointMove);
    const legDir: "UP" | "DOWN" = endV.leg;
    const barCount = Math.max(0, Math.round(endV.gridCol - startV.gridCol));

    if (!Number.isFinite(pointMove) || !Number.isFinite(barCount)) {
      continue;
    }

    const signedBarLabel = legDir === "UP" ? `+${barCount}` : `-${barCount}`;
    const formattedAbsPrice = formatInrPrice(absPointMove);
    const signedPriceLabel =
      pointMove >= 0 ? `+${formattedAbsPrice}` : `-${formattedAbsPrice}`;

    const ratioVsPrevLeg =
      prevLeg && prevLeg.barCount > 0 ? barCount / prevLeg.barCount : null;
    const priceRatioVsPrevLeg =
      prevLeg && prevLeg.absPointMove > 0 ? absPointMove / prevLeg.absPointMove : null;
    const ratioPercentLabel =
      ratioVsPrevLeg !== null && Number.isFinite(ratioVsPrevLeg)
        ? `${Math.round(ratioVsPrevLeg * 100)}%`
        : null;
    const pointsPerBar = barCount > 0 ? absPointMove / barCount : 0;

    const prevSameDir = legDir === "UP" ? prevSameDirUp : prevSameDirDown;
    // Require meaningful multi-bar swings (>= minBalanceBars) so 1-bar micro-chop never spams 1:1 alerts
    const balanceTol = barCount >= 3 ? 1 : 0;
    const isTimeBalance1to1 =
      prevSameDir !== null &&
      barCount >= minBalanceBars &&
      prevSameDir.barCount >= minBalanceBars &&
      Math.abs(barCount - prevSameDir.barCount) <= balanceTol;

    // 1:1 Price Balance: matches prior same-direction leg's ₹ magnitude within ±5% Lost Motion
    const isPriceBalance1to1 =
      prevSameDir !== null &&
      barCount >= minBalanceBars &&
      prevSameDir.absPointMove >= minTickMove &&
      absPointMove >= minTickMove &&
      Math.abs(absPointMove - prevSameDir.absPointMove) / prevSameDir.absPointMove <= 0.05;

    // True Gann Price-Time Squaring (□ 1×1): ΔPrice / pricePerUnit ≈ ΔTime within ±8% (or ±1 square)
    const priceGridUnits = absPointMove / safePpu;
    const isPriceTimeSquared =
      barCount >= minBalanceBars &&
      priceGridUnits >= minBalanceBars &&
      Math.abs(priceGridUnits - barCount) <= Math.max(1, barCount * 0.08);

    // Campaign-scoped counter-trend Overbalance checks:
    // - In UP campaign, evaluate DOWN reactions against maxCampaignDownBars & maxCampaignDownPoints
    // - In DOWN campaign, evaluate UP rallies against maxCampaignUpBars & maxCampaignUpPoints
    let isTimeOverbalance = false;
    let isPriceOverbalance = false;
    if (regime === "UP" && legDir === "DOWN") {
      if (maxCampaignDownBars > 0 && barCount > maxCampaignDownBars) {
        isTimeOverbalance = true;
      }
      if (maxCampaignDownPoints > 0 && absPointMove > maxCampaignDownPoints) {
        isPriceOverbalance = true;
      }
    } else if (regime === "DOWN" && legDir === "UP") {
      if (maxCampaignUpBars > 0 && barCount > maxCampaignUpBars) {
        isTimeOverbalance = true;
      }
      if (maxCampaignUpPoints > 0 && absPointMove > maxCampaignUpPoints) {
        isPriceOverbalance = true;
      }
    }

    const isHarmonicOr50Pct =
      isNearHarmonicRatio(ratioVsPrevLeg) || isNearHarmonicRatio(priceRatioVsPrevLeg);
    const isSignificant = barCount >= minBars && absPointMove >= minTickMove;

    let tier: SwingBalanceTier = "STANDARD";
    let priorityScore = 25;
    if (isLive) {
      tier = "LIVE_TAIL";
      priorityScore =
        isTimeOverbalance && isPriceOverbalance
          ? 110
          : isTimeOverbalance || isPriceOverbalance
          ? 90
          : isPriceTimeSquared
          ? 75
          : isTimeBalance1to1 || isPriceBalance1to1
          ? 65
          : 10;
    } else if (isTimeOverbalance && isPriceOverbalance) {
      tier = "DUAL_OVERBALANCE";
      priorityScore = 120;
    } else if (isTimeOverbalance || isPriceOverbalance) {
      tier = "OVERBALANCE";
      priorityScore = 100;
    } else if (isPriceTimeSquared) {
      tier = "PRICE_TIME_SQUARE";
      priorityScore = 85;
    } else if (isTimeBalance1to1 || isPriceBalance1to1) {
      tier = "TIME_BALANCE_1TO1";
      priorityScore = isTimeBalance1to1 && isPriceBalance1to1 ? 80 : 70;
    } else if (isHarmonicOr50Pct) {
      tier = "HARMONIC_OR_50_PCT";
      priorityScore = 50;
    } else {
      tier = "STANDARD";
      priorityScore = isSignificant ? 25 : 5;
    }

    const compactLabel = `${signedBarLabel} / ${signedPriceLabel}`;
    const sqSuffix = isPriceTimeSquared ? " □" : "";
    const fullLabel = ratioPercentLabel
      ? `${signedBarLabel} · ${ratioPercentLabel} / ${signedPriceLabel}${sqSuffix}`
      : `${compactLabel}${sqSuffix}`;

    const legObj: SwingBalanceLeg = {
      id: `${options.sourceMode}-${startV.gridCol}-${endV.gridCol}-${legDir}`,
      leg: legDir,
      startBarIndex: startV.barIndex,
      endBarIndex: endV.barIndex,
      startCol: startV.gridCol,
      endCol: endV.gridCol,
      startPrice,
      endPrice,
      barCount,
      signedBarLabel,
      pointMove,
      absPointMove,
      signedPriceLabel,
      ratioVsPrevLeg,
      ratioPercentLabel,
      priceRatioVsPrevLeg,
      pointsPerBar,
      isPriceTimeSquared,
      isTimeBalance1to1,
      isPriceBalance1to1,
      isTimeOverbalance,
      isPriceOverbalance,
      isHarmonicOr50Pct,
      isSignificant,
      isLive,
      tier,
      priorityScore,
      compactLabel,
      fullLabel,
    };

    legs.push(legObj);

    // Update campaign-scoped baselines & regime STRICTLY from confirmed non-live legs (zero repainting)
    if (!isLive) {
      prevLeg = legObj;
      const prevRegime = regime;

      if (legDir === "UP") {
        prevSameDirUp = legObj;
        if (endPrice > campaignHigh) {
          campaignHigh = endPrice;
          regime = "UP";
        }
      } else {
        prevSameDirDown = legObj;
        if (endPrice < campaignLow) {
          campaignLow = endPrice;
          regime = "DOWN";
        }
      }

      // Confirmed counter-trend overbalance shifts active campaign regime
      if (isTimeOverbalance || isPriceOverbalance) {
        regime = legDir;
      }

      // Campaign transition resets opposing counter-trend baselines so historical crashes
      // never suppress overbalance detection in subsequent bull/bear campaigns
      if (regime !== prevRegime) {
        if (regime === "UP") {
          maxCampaignDownBars = 0;
          maxCampaignDownPoints = 0;
          campaignHigh = endPrice;
          campaignLow = startPrice;
        } else {
          maxCampaignUpBars = 0;
          maxCampaignUpPoints = 0;
          campaignLow = endPrice;
          campaignHigh = startPrice;
        }
      } else {
        // Same campaign: record counter-trend max bars/points
        if (regime === "UP" && legDir === "DOWN") {
          if (barCount > maxCampaignDownBars) maxCampaignDownBars = barCount;
          if (absPointMove > maxCampaignDownPoints) maxCampaignDownPoints = absPointMove;
        } else if (regime === "DOWN" && legDir === "UP") {
          if (barCount > maxCampaignUpBars) maxCampaignUpBars = barCount;
          if (absPointMove > maxCampaignUpPoints) maxCampaignUpPoints = absPointMove;
        }
      }
    }
  }

  // Bounded LRU cache insertion
  if (swingBalanceCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = swingBalanceCache.keys().next().value;
    if (oldestKey !== undefined) {
      swingBalanceCache.delete(oldestKey);
    }
  }
  swingBalanceCache.set(cacheKey, legs);

  return legs;
}

/**
 * Binary-search viewport frustum slicer: returns ONLY legs whose turning point
 * falls inside [minCol, maxCol] in O(log N + K) time (critical for 50k+ intraday bars).
 */
export function sliceVisibleSwingBalanceLegs(
  legs: readonly SwingBalanceLeg[],
  minCol: number,
  maxCol: number
): SwingBalanceLeg[] {
  const n = legs.length;
  if (n === 0) return [];
  // Binary search first leg with endCol >= minCol
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (legs[mid].endCol < minCol) lo = mid + 1;
    else hi = mid;
  }
  const out: SwingBalanceLeg[] = [];
  for (let i = lo; i < n; i++) {
    const lg = legs[i];
    if (lg.endCol > maxCol) break;
    out.push(lg);
  }
  return out;
}
