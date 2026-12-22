/**
 * W.D. Gann Swing Balancing Engine (Time + Price Points)
 * Module: src/modules/autoscale-v2/SwingBalanceEngine.ts
 *
 * Strictly standalone pure calculation module — completely independent of
 * SwingDetector.ts, Seasonal Cycles, and Sun/Ephemeris overlays.
 * Consumes vertices from MechanicalTrendEngine (1-Day), TwoDayMechanicalTrendEngine (2-Day),
 * and ThreeDayMechanicalTrendEngine (3-Day).
 *
 * Features:
 *  - Turning-point leg extraction with live tail guard (isLive: true excluded from locking baselines).
 *  - Exact lane-isolated bar counts (+N / -N) and INR point moves (formatInrPrice option-tick precision).
 *  - Regime-aware rolling counter-trend baselines (maxPriorDownBars/Points in UP regime;
 *    maxPriorUpBars/Points in DOWN regime).
 *  - 1:1 Time Balance (±1 bar vs prior same-direction leg), Time Overbalance, Price Overbalance,
 *    and 50%/Harmonic retracement ratio detection.
 *  - Significance gate (minBars, minTickMove) & deterministic 5-tier priorityScore hierarchy.
 *  - Bounded memoization cache keyed by (lane, sourceMode, barsVersion, minBars, minTickMove).
 */

import { formatInrPrice } from "../line-tools/CoordinateReadoutFormatter";

export type SwingBalanceDisplayMode = "COMPACT" | "FULL" | "ALERTS_ONLY";
export type SwingBalanceSourceMode = "1D" | "2D" | "3D";
export type SwingBalanceTier =
  | "OVERBALANCE"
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
  ratioVsPrevLeg: number | null;
  ratioPercentLabel: string | null;
  isTimeBalance1to1: boolean;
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
  const targets = [0.5, 1.0, 1.5, 2.0];
  for (const t of targets) {
    if (Math.abs(ratio - t) <= 0.08) return true;
  }
  return false;
}

/**
 * Collapses raw per-bar mechanical trend vertices into true turning-point pivot nodes
 * (alternating UP peak <-> DOWN trough) without mutating or repainting confirmed pivots.
 */
function extractTurningPoints(vertices: readonly SwingSourceVertex[]): SwingSourceVertex[] {
  const clean: SwingSourceVertex[] = [];
  for (let i = 0; i < vertices.length; i++) {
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
    clean.push({
      ...v,
      price: Math.max(0, v.price),
    });
  }
  if (clean.length < 2) return [];

  const pivots: SwingSourceVertex[] = [];
  let runLeg = clean[0].leg;
  let runExtreme = clean[0];

  for (let i = 1; i < clean.length; i++) {
    const v = clean[i];
    if (v.leg === runLeg) {
      // Track the true extreme within the active leg
      if (runLeg === "UP" ? v.price >= runExtreme.price : v.price <= runExtreme.price) {
        runExtreme = v;
      }
    } else {
      // Leg flipped: lock previous leg's extreme as confirmed turning point
      const last = pivots[pivots.length - 1];
      if (!last || last.gridCol !== runExtreme.gridCol || Math.abs(last.price - runExtreme.price) > 1e-9) {
        pivots.push(runExtreme);
      }
      runLeg = v.leg;
      runExtreme = v;
    }
  }

  // Push trailing unfinished leg's current extreme (will be tagged isLive: true)
  const last = pivots[pivots.length - 1];
  if (!last || last.gridCol !== runExtreme.gridCol || Math.abs(last.price - runExtreme.price) > 1e-9) {
    pivots.push(runExtreme);
  }

  return pivots;
}

/**
 * Computes Swing Balancing (Time + Price Points) legs with regime-aware baselines,
 * significance gating, 5-tier priority scoring, and LRU memoization.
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

  const cacheKey = `${options.lane}|${options.sourceMode}|${options.barsVersion}|${minBars}|${minTickMove}`;
  const cached = swingBalanceCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const pivots = extractTurningPoints(vertices);
  if (pivots.length < 2) {
    return [];
  }

  const legs: SwingBalanceLeg[] = [];

  // Regime-aware rolling counter-trend baselines (updated ONLY from confirmed non-live legs)
  let regime: "UP" | "DOWN" = pivots[1].price >= pivots[0].price ? "UP" : "DOWN";
  let maxPriorDownBars = 0;
  let maxPriorDownPoints = 0;
  let maxPriorUpBars = 0;
  let maxPriorUpPoints = 0;

  let prevLeg: SwingBalanceLeg | null = null;
  let prevSameDirUp: SwingBalanceLeg | null = null;
  let prevSameDirDown: SwingBalanceLeg | null = null;
  let lastConfirmedHigh = pivots[0].leg === "UP" ? pivots[0].price : 0;
  let lastConfirmedLow = pivots[0].leg === "DOWN" ? pivots[0].price : Infinity;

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
    const ratioPercentLabel =
      ratioVsPrevLeg !== null && Number.isFinite(ratioVsPrevLeg)
        ? `${Math.round(ratioVsPrevLeg * 100)}%`
        : null;

    const prevSameDir = legDir === "UP" ? prevSameDirUp : prevSameDirDown;
    // Require meaningful multi-bar swings (>= minBars) so 1-bar micro-chop never spams 1:1 alerts:
    // exact match when barCount === 2, ±1 bar tolerance when barCount >= 3.
    const balanceTol = barCount >= 3 ? 1 : 0;
    const isTimeBalance1to1 =
      prevSameDir !== null &&
      barCount >= Math.max(2, minBars) &&
      prevSameDir.barCount >= Math.max(2, minBars) &&
      Math.abs(barCount - prevSameDir.barCount) <= balanceTol;

    // Regime-aware counter-trend overbalance checks:
    // - In UP regime, evaluate DOWN legs against maxPriorDownBars & maxPriorDownPoints
    // - In DOWN regime, evaluate UP legs against maxPriorUpBars & maxPriorUpPoints
    let isTimeOverbalance = false;
    let isPriceOverbalance = false;
    if (regime === "UP" && legDir === "DOWN") {
      if (maxPriorDownBars > 0 && barCount > maxPriorDownBars) {
        isTimeOverbalance = true;
      }
      if (maxPriorDownPoints > 0 && absPointMove > maxPriorDownPoints) {
        isPriceOverbalance = true;
      }
    } else if (regime === "DOWN" && legDir === "UP") {
      if (maxPriorUpBars > 0 && barCount > maxPriorUpBars) {
        isTimeOverbalance = true;
      }
      if (maxPriorUpPoints > 0 && absPointMove > maxPriorUpPoints) {
        isPriceOverbalance = true;
      }
    }

    const isHarmonicOr50Pct = isNearHarmonicRatio(ratioVsPrevLeg);
    const isSignificant = barCount >= minBars && absPointMove >= minTickMove;

    let tier: SwingBalanceTier = "STANDARD";
    let priorityScore = 25;
    if (isLive) {
      tier = "LIVE_TAIL";
      priorityScore = isTimeOverbalance || isPriceOverbalance ? 90 : isTimeBalance1to1 ? 65 : 10;
    } else if (isTimeOverbalance || isPriceOverbalance) {
      tier = "OVERBALANCE";
      priorityScore = 100 + (isTimeOverbalance && isPriceOverbalance ? 10 : 0);
    } else if (isTimeBalance1to1) {
      tier = "TIME_BALANCE_1TO1";
      priorityScore = 75;
    } else if (isHarmonicOr50Pct) {
      tier = "HARMONIC_OR_50_PCT";
      priorityScore = 50;
    } else {
      tier = "STANDARD";
      priorityScore = isSignificant ? 25 : 5;
    }

    const compactLabel = `${signedBarLabel} / ${signedPriceLabel}`;
    const fullLabel = ratioPercentLabel
      ? `${signedBarLabel} · ${ratioPercentLabel} / ${signedPriceLabel}`
      : compactLabel;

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
      isTimeBalance1to1,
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

    // Update rolling baselines & regime STRICTLY from confirmed non-live legs (zero repainting)
    if (!isLive) {
      prevLeg = legObj;
      if (legDir === "UP") {
        prevSameDirUp = legObj;
        if (barCount > maxPriorUpBars) maxPriorUpBars = barCount;
        if (absPointMove > maxPriorUpPoints) maxPriorUpPoints = absPointMove;
        if (endPrice > lastConfirmedHigh) {
          lastConfirmedHigh = endPrice;
          regime = "UP";
        }
      } else {
        prevSameDirDown = legObj;
        if (barCount > maxPriorDownBars) maxPriorDownBars = barCount;
        if (absPointMove > maxPriorDownPoints) maxPriorDownPoints = absPointMove;
        if (endPrice < lastConfirmedLow) {
          lastConfirmedLow = endPrice;
          regime = "DOWN";
        }
      }
      // Overbalance on a counter-trend leg also signals regime shift
      if (isTimeOverbalance || isPriceOverbalance) {
        regime = legDir;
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
