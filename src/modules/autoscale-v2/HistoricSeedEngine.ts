/**
 * W.D. Gann Historic Seed & Dual Genesis Engine
 * Auto-Scale V2 — Phase 1b
 *
 * Implements:
 * 1. Dual Historic Node Extraction: Identifies Absolute All-Time Low (ATL) and High (ATH).
 * 2. Bull & Bear Genesis Sequences: Forward 3-day swing scans from ATL/ATH with strict column math.
 * 3. Proof of the Seed: Validates whether genesis nodes align within 1% tolerance of 1/8th octave levels.
 * 4. Master Octave Filtering & Projection: Canonical Rule of 8 arrays for geometric calibration.
 */

import { CandleData, ManualSeedPoint } from "../../types/gann";
import { detectGannSwings, getSessionMinutesForSymbol, SwingNode } from "./SwingDetector";

export interface GlobalAnchors {
  historicLow: number;
  historicHigh: number;
  historicRange: number;
  atlCandle?: CandleData;
  athCandle?: CandleData;
}

export interface MasterOctaves {
  historicLow: number;
  baseVibration: number;
  fractions: number[];
  octaves: number[];
}

export interface SnappedOctaveResult {
  trueGlobalVelocity: number;
  multiplier: number;
  deviation: number;
  baseVibration: number;
}

export interface HistoricExtremeNode {
  index: number;
  col: number;
  price: number;
  candle: CandleData;
}

export interface GenesisNode extends SwingNode {
  label: string; // "ATL", "L1", "L2", "L3", "ATH", "H1", "H2", "H3"
  indexInDataset: number;
  deltaTFromAnchor: number; // Strict col math: node.col - anchor.col (Vulnerability A)
  priceDeltaFromAnchor: number;
  velocityFromAnchor: number;
  isSynthesizedFallback?: boolean; // Set true if generated via IPO fallback (Vulnerability B)
}

export interface SeedValidationMatch {
  nodeLabel: string;
  nodePrice: number;
  closestOctavePrice: number;
  octaveFractionName: string;
  deviationPercent: number;
  isVerifiedWithinTolerance: boolean;
}

export interface SeedValidationResult {
  seedPrice: number;
  tolerance: number;
  isValid: boolean;
  matchRatio: number;
  matches: SeedValidationMatch[];
}

export interface GenesisVibration {
  atlNode: GenesisNode | null;
  athNode: GenesisNode | null;
  bullNodes: GenesisNode[]; // Only real confirmed market swing nodes (no hallucinations)
  bearNodes: GenesisNode[]; // Only real confirmed market swing nodes (no hallucinations)
  allBullNodes: GenesisNode[]; // [ATL, ...bullNodes]
  allBearNodes: GenesisNode[]; // [ATH, ...bearNodes]
  l1?: GenesisNode;
  l2?: GenesisNode;
  l3?: GenesisNode;
  h1?: GenesisNode;
  h2?: GenesisNode;
  h3?: GenesisNode;
  bullProof: SeedValidationResult | null;
  bearProof: SeedValidationResult | null;
  ruleOf8BullGrid: { fraction: string; price: number }[];
  bullGenesisVelocity: number;
  bearGenesisVelocity: number;
  bullTier: number; // Tier 3: Mature (L3), Tier 2: Developing (L2), Tier 1: Immature (L1), Tier 0: IPO/Day 1 (ATL/8)
  bearTier: number; // Tier 3: Mature (H3), Tier 2: Developing (H2), Tier 1: Immature (H1), Tier 0: IPO/Day 1 (ATH/8)
}

export type GenesisExtractionResult = GenesisVibration;

export interface DualGenesisResult {
  atl: HistoricExtremeNode;
  ath: HistoricExtremeNode;
  bullNodes: SwingNode[];
  bearNodes: SwingNode[];
  bullGenesisVelocity: number;
  bearGenesisVelocity: number;
  bullOctaves: number[];
  bearOctaves: number[];
}

export interface MasterOctaveSnapDetail {
  snappedVelocity: number;
  regime: "BULL" | "BEAR";
  octaveRatio: number;
  variance: number;
  bullGenesisVelocity: number;
  bearGenesisVelocity: number;
}

/** Canonical Gann Rule of 8 octave ratios extended through double octaves */
export const DUAL_OCTAVE_RATIOS = [
  0.125, // 1/8
  0.25,  // 1/4
  0.375, // 3/8
  0.5,   // 1/2
  0.625, // 5/8
  0.75,  // 3/4
  0.875, // 7/8
  1.0,   // 1 (Fundamental)
  2.0,   // 2 (First Octave Multiple)
  4.0,   // 4 (Double Octave Multiple)
] as const;

/**
 * Iterates through the entire CSV dataset (ignoring viewport or pagination limits)
 * to locate the Absolute All-Time Low (ATL) and Absolute All-Time High (ATH).
 */
export function extractGlobalAnchors(fullDataset: CandleData[]): GlobalAnchors {
  if (!fullDataset || fullDataset.length === 0) {
    return {
      historicLow: 0,
      historicHigh: 0,
      historicRange: 0,
    };
  }

  let minLow = Infinity;
  let maxHigh = -Infinity;
  let atlCandle: CandleData | undefined;
  let athCandle: CandleData | undefined;

  for (let i = 0; i < fullDataset.length; i++) {
    const c = fullDataset[i];
    if (Number.isFinite(c.low) && c.low > 0 && c.low < minLow) {
      minLow = c.low;
      atlCandle = c;
    }
    if (Number.isFinite(c.high) && c.high > 0 && c.high > maxHigh) {
      maxHigh = c.high;
      athCandle = c;
    }
  }

  const historicLow = Number.isFinite(minLow) ? minLow : 0;
  const historicHigh = Number.isFinite(maxHigh) ? maxHigh : 0;
  const historicRange = Math.max(0, historicHigh - historicLow);

  return {
    historicLow,
    historicHigh,
    historicRange,
    atlCandle,
    athCandle,
  };
}

/**
 * Calculates the fundamental base vibration and master 8th octave tiers from historicLow.
 */
export function calculateMasterOctaves(historicLow: number): MasterOctaves {
  const safeSeed = Math.max(0, historicLow);
  const baseVibration = safeSeed / 8;

  const fractions = [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1.0];
  const octaves = fractions.map((frac) => Math.round(frac * safeSeed * 100) / 100);

  return {
    historicLow: safeSeed,
    baseVibration,
    fractions,
    octaves,
  };
}

/**
 * Proof Validation: Proof of the Seed
 * Calculates the 1/8th fractions of the seedPrice (both relative expansions: seed + k*(seed/8)
 * and direct harmonic fractions: k*(seed/8)).
 * Checks if each node's price falls within the specified tolerance (default 1% = 0.01)
 * of any canonical 1/8th grid line.
 *
 * @param seedPrice The historic anchor price (ATL or ATH)
 * @param nodes The sequence of subsequent genesis swing nodes
 * @param tolerance Relative error threshold (default 0.01 = 1%)
 * @returns SeedValidationResult detailing accuracy and matching octave fractions
 */
export function validateSeed(
  seedPrice: number,
  nodes: (SwingNode | GenesisNode)[],
  tolerance: number = 0.01
): SeedValidationResult {
  const safeSeed = Math.max(0.0001, Number.isFinite(seedPrice) && seedPrice > 0 ? seedPrice : 0.0001);
  const baseVibration = safeSeed / 8;

  const matches: SeedValidationMatch[] = [];
  let verifiedCount = 0;

  for (const node of nodes) {
    if (!Number.isFinite(node.price) || node.price <= 0) continue;
    // Exact nearest 1/8th octave multiple (supports arbitrarily large multi-year bull expansions > 2x seed)
    const k = Math.max(1, Math.round(node.price / baseVibration));
    const closestPrice = k * baseVibration;
    const fractionName = `${k}/8 Seed (${(k / 8).toFixed(3)})`;
    const minDiff = Math.abs(node.price - closestPrice);
    const deviationPercent = (minDiff / closestPrice) * 100;
    const isVerified = minDiff / closestPrice <= tolerance;
    if (isVerified) verifiedCount++;

    matches.push({
      nodeLabel: (node as GenesisNode).label || `${node.type}@Col${node.col}`,
      nodePrice: node.price,
      closestOctavePrice: Math.round(closestPrice * 100) / 100,
      octaveFractionName: fractionName,
      deviationPercent: Math.round(deviationPercent * 100) / 100,
      isVerifiedWithinTolerance: isVerified,
    });
  }

  const total = Math.max(1, nodes.length);
  const matchRatio = verifiedCount / total;

  return {
    seedPrice: safeSeed,
    tolerance,
    isValid: matchRatio >= 0.5, // Seed is considered mathematically proven if >= 50% match
    matchRatio: Math.round(matchRatio * 100) / 100,
    matches,
  };
}

/**
 * Extracts Genesis Nodes (Bull: ATL + L1, L2, L3; Bear: ATH + H1, H2, H3),
 * enforces strict column difference math (deltaT = node.col - anchor.col),
 * handles short datasets / IPO fallbacks (Vulnerability B),
 * and validates the mathematical "Proof of the Seed".
 *
 * @param fullDataset Full array of historical candlestick data
 * @param timeframe Active display timeframe (e.g. "1D", "15m", "5m", "1m") for fractal swing detection
 * @returns GenesisExtractionResult containing all Genesis nodes, proof reports, and Rule of 8 grids
 */
export function extractGenesisNodes(
  fullDataset: CandleData[],
  timeframe: string = "1D",
  manualLowest?: ManualSeedPoint | null,
  manualHighest?: ManualSeedPoint | null,
  symbol?: string
): GenesisExtractionResult {
  const sessionMinutes = getSessionMinutesForSymbol(symbol);
  if (!fullDataset || fullDataset.length === 0) {
    return {
      atlNode: null,
      athNode: null,
      bullNodes: [],
      bearNodes: [],
      allBullNodes: [],
      allBearNodes: [],
      l1: undefined,
      l2: undefined,
      l3: undefined,
      h1: undefined,
      h2: undefined,
      h3: undefined,
      bullProof: null,
      bearProof: null,
      ruleOf8BullGrid: [],
      bullGenesisVelocity: 1.0,
      bearGenesisVelocity: 1.0,
      bullTier: 0,
      bearTier: 0,
    };
  }

  // =========================================================================
  // 1. MANUAL LOWEST SEED (BULL SEED ANCHOR)
  // Automatic scan completely disabled. Only derived when manualLowest is provided.
  // =========================================================================
  let atlNode: GenesisNode | null = null;
  let bullNodes: GenesisNode[] = [];
  let bullProof: SeedValidationResult | null = null;
  let ruleOf8BullGrid: { fraction: string; price: number }[] = [];
  let bullGenesisVelocity = 1.0;
  let bullTier = 0;

  if (manualLowest && Number.isFinite(manualLowest.price) && manualLowest.price > 0) {
    let atlIdx = 0;
    let minDiff = Infinity;
    for (let i = 0; i < fullDataset.length; i++) {
      const c = fullDataset[i];
      const diff = Math.abs(c.gridCol - manualLowest.gridCol);
      if (diff < minDiff) {
        minDiff = diff;
        atlIdx = i;
      }
    }

    const safeAtlCol =
      Number.isFinite(manualLowest.gridCol) && manualLowest.gridCol < 10000000
        ? manualLowest.gridCol
        : atlIdx * 2;

    atlNode = {
      col: safeAtlCol,
      price: manualLowest.price,
      type: "LL",
      label: "Low Seed (LL)",
      date: manualLowest.date || (fullDataset[atlIdx] ? fullDataset[atlIdx].timestamp : ""),
      indexInDataset: atlIdx,
      deltaTFromAnchor: 0,
      priceDeltaFromAnchor: 0,
      velocityFromAnchor: 0,
    };

    // Forward Bull Swings from manual seed
    const bullSlice = fullDataset.slice(atlIdx);
    const bullSwings = detectGannSwings(bullSlice, timeframe, sessionMinutes);
    const bullLabels = ["LH1", "LH2", "LH3", "LH4"];
    let priorConfirmedLow = atlNode.price;

    for (const swing of bullSwings) {
      if (swing.type === "LL" && swing.price > priorConfirmedLow) {
        const swingCol =
          Number.isFinite(swing.col) && swing.col < 10000000
            ? swing.col
            : safeAtlCol + bullNodes.length + 1;
        const deltaT = Math.max(1, swingCol - safeAtlCol);
        const priceDelta = Math.abs(swing.price - atlNode.price);

        bullNodes.push({
          ...swing,
          col: swingCol,
          label: bullLabels[bullNodes.length],
          indexInDataset: atlIdx + bullSlice.findIndex((c) => c.gridCol === swing.col),
          deltaTFromAnchor: deltaT,
          priceDeltaFromAnchor: priceDelta,
          velocityFromAnchor: priceDelta / deltaT,
        });

        priorConfirmedLow = swing.price;
        if (bullNodes.length >= 4) break;
      }
    }

    // Dynamic Bull Velocity
    if (bullNodes.length >= 3) {
      bullTier = 3;
      const l3 = bullNodes[2];
      const safeL3Col = Number.isFinite(l3.col) && l3.col < 10000000 ? l3.col : safeAtlCol + 3;
      const deltaT = Math.max(1, safeL3Col - safeAtlCol);
      bullGenesisVelocity = Math.max(0.0001, Math.abs(l3.price - atlNode.price) / deltaT);
    } else if (bullNodes.length === 2) {
      bullTier = 2;
      const l2 = bullNodes[1];
      const safeL2Col = Number.isFinite(l2.col) && l2.col >= 0 ? l2.col : safeAtlCol + 2;
      const deltaT = Math.max(1, safeL2Col - safeAtlCol);
      bullGenesisVelocity = Math.max(0.0001, Math.abs(l2.price - atlNode.price) / deltaT);
    } else if (bullNodes.length === 1) {
      bullTier = 1;
      const l1 = bullNodes[0];
      const safeL1Col = Number.isFinite(l1.col) && l1.col >= 0 ? l1.col : safeAtlCol + 1;
      const deltaT = Math.max(1, safeL1Col - safeAtlCol);
      bullGenesisVelocity = Math.max(0.0001, Math.abs(l1.price - atlNode.price) / deltaT);
    } else {
      bullTier = 0;
      const defaultCycleCols = Math.max(8, fullDataset.length - atlIdx);
      bullGenesisVelocity = Math.max(0.0001, atlNode.price / 8 / defaultCycleCols);
    }

    bullProof = validateSeed(atlNode.price, bullNodes, 0.01);
    const atlEighth = atlNode.price / 8;
    ruleOf8BullGrid = [
      { fraction: "ATL + 1/8", price: Math.round((atlNode.price + 1 * atlEighth) * 100) / 100 },
      { fraction: "ATL + 2/8 (1/4)", price: Math.round((atlNode.price + 2 * atlEighth) * 100) / 100 },
      { fraction: "ATL + 3/8", price: Math.round((atlNode.price + 3 * atlEighth) * 100) / 100 },
      { fraction: "ATL + 4/8 (1/2)", price: Math.round((atlNode.price + 4 * atlEighth) * 100) / 100 },
    ];
  }

  // =========================================================================
  // 2. MANUAL HIGHEST SEED (BEAR SEED ANCHOR)
  // Automatic scan completely disabled. Only derived when manualHighest is provided.
  // =========================================================================
  let athNode: GenesisNode | null = null;
  let bearNodes: GenesisNode[] = [];
  let bearProof: SeedValidationResult | null = null;
  let bearGenesisVelocity = 0;
  let bearTier = 0;

  if (manualHighest && Number.isFinite(manualHighest.price) && manualHighest.price > 0) {
    let athIdx = 0;
    let minDiff = Infinity;
    for (let i = 0; i < fullDataset.length; i++) {
      const c = fullDataset[i];
      const diff = Math.abs(c.gridCol - manualHighest.gridCol);
      if (diff < minDiff) {
        minDiff = diff;
        athIdx = i;
      }
    }

    const safeAthCol =
      Number.isFinite(manualHighest.gridCol) && manualHighest.gridCol < 10000000
        ? manualHighest.gridCol
        : athIdx * 2;

    athNode = {
      col: safeAthCol,
      price: manualHighest.price,
      type: "HH",
      label: "High Seed (HH)",
      date: manualHighest.date || (fullDataset[athIdx] ? fullDataset[athIdx].timestamp : ""),
      indexInDataset: athIdx,
      deltaTFromAnchor: 0,
      priceDeltaFromAnchor: 0,
      velocityFromAnchor: 0,
    };

    // Forward Bear Swings from manual seed
    const bearSlice = fullDataset.slice(athIdx);
    const bearSwings = detectGannSwings(bearSlice, timeframe, sessionMinutes);
    const bearLabels = ["HL1", "HL2", "HL3", "HL4"];
    let priorConfirmedHigh = athNode.price;

    for (const swing of bearSwings) {
      if (swing.type === "HH" && swing.price < priorConfirmedHigh) {
        const swingCol =
          Number.isFinite(swing.col) && swing.col < 10000000
            ? swing.col
            : safeAthCol + bearNodes.length + 1;
        const deltaT = Math.max(1, swingCol - safeAthCol);
        const priceDelta = Math.abs(athNode.price - swing.price);

        bearNodes.push({
          ...swing,
          col: swingCol,
          label: bearLabels[bearNodes.length],
          indexInDataset: athIdx + bearSlice.findIndex((c) => c.gridCol === swing.col),
          deltaTFromAnchor: deltaT,
          priceDeltaFromAnchor: priceDelta,
          velocityFromAnchor: priceDelta / deltaT,
        });

        priorConfirmedHigh = swing.price;
        if (bearNodes.length >= 4) break;
      }
    }

    // Dynamic Bear Velocity
    if (bearNodes.length >= 3) {
      bearTier = 3;
      const h3 = bearNodes[2];
      const safeH3Col = Number.isFinite(h3.col) && h3.col < 10000000 ? h3.col : safeAthCol + 3;
      const deltaT = Math.max(1, safeH3Col - safeAthCol);
      bearGenesisVelocity = Math.max(0.0001, Math.abs(athNode.price - h3.price) / deltaT);
    } else if (bearNodes.length === 2) {
      bearTier = 2;
      const h2 = bearNodes[1];
      const safeH2Col = Number.isFinite(h2.col) && h2.col < 10000000 ? h2.col : safeAthCol + 2;
      const deltaT = Math.max(1, safeH2Col - safeAthCol);
      bearGenesisVelocity = Math.max(0.0001, Math.abs(athNode.price - h2.price) / deltaT);
    } else if (bearNodes.length === 1) {
      bearTier = 1;
      const h1 = bearNodes[0];
      const safeH1Col = Number.isFinite(h1.col) && h1.col >= 0 ? h1.col : safeAthCol + 1;
      const deltaT = Math.max(1, safeH1Col - safeAthCol);
      bearGenesisVelocity = Math.max(0.0001, Math.abs(athNode.price - h1.price) / deltaT);
    } else {
      bearTier = 0;
      const defaultCycleCols = Math.max(8, fullDataset.length - athIdx);
      bearGenesisVelocity = Math.max(0.0001, athNode.price / 8 / defaultCycleCols);
    }

    bearProof = validateSeed(athNode.price, bearNodes, 0.01);
  }

  return {
    atlNode,
    athNode,
    bullNodes,
    bearNodes,
    allBullNodes: atlNode ? [atlNode, ...bullNodes] : [],
    allBearNodes: athNode ? [athNode, ...bearNodes] : [],
    l1: bullNodes.length >= 1 ? bullNodes[0] : undefined,
    l2: bullNodes.length >= 2 ? bullNodes[1] : undefined,
    l3: bullNodes.length >= 3 ? bullNodes[2] : undefined,
    h1: bearNodes.length >= 1 ? bearNodes[0] : undefined,
    h2: bearNodes.length >= 2 ? bearNodes[1] : undefined,
    h3: bearNodes.length >= 3 ? bearNodes[2] : undefined,
    bullProof,
    bearProof,
    ruleOf8BullGrid,
    bullGenesisVelocity: Math.round(bullGenesisVelocity * 10000) / 10000,
    bearGenesisVelocity: Math.round(bearGenesisVelocity * 10000) / 10000,
    bullTier,
    bearTier,
  };
}

/**
 * Direct alias for extractGenesisNodes, extracting the GenesisVibration record with strict null extraction.
 */
export const calculateGenesisVibration = extractGenesisNodes;

/**
 * Extracts Dual Historic Extreme Nodes (ATL & ATH) with indices, columns, and prices,
 * executes forward Gann 3-day swing detections, and derives the Bull and Bear Genesis velocities.
 */
export function calculateDualGenesisVelocities(
  fullDataset: CandleData[],
  manualLowest?: ManualSeedPoint | null,
  manualHighest?: ManualSeedPoint | null
): DualGenesisResult {
  const genesis = extractGenesisNodes(fullDataset, "1D", manualLowest, manualHighest);

  const atl: HistoricExtremeNode = {
    index: genesis.atlNode ? genesis.atlNode.indexInDataset : 0,
    col: genesis.atlNode ? genesis.atlNode.col : 0,
    price: genesis.atlNode ? genesis.atlNode.price : 0,
    candle: (genesis.atlNode ? fullDataset[genesis.atlNode.indexInDataset] : fullDataset[0]) || ({} as CandleData),
  };

  const ath: HistoricExtremeNode = {
    index: genesis.athNode ? genesis.athNode.indexInDataset : 0,
    col: genesis.athNode ? genesis.athNode.col : 0,
    price: genesis.athNode ? genesis.athNode.price : 0,
    candle: (genesis.athNode ? fullDataset[genesis.athNode.indexInDataset] : fullDataset[0]) || ({} as CandleData),
  };

  const bullOctaves = DUAL_OCTAVE_RATIOS.map((r) => Math.round(r * genesis.bullGenesisVelocity * 10000) / 10000);
  const bearOctaves = DUAL_OCTAVE_RATIOS.map((r) => Math.round(r * genesis.bearGenesisVelocity * 10000) / 10000);

  return {
    atl,
    ath,
    bullNodes: genesis.bullNodes,
    bearNodes: genesis.bearNodes,
    bullGenesisVelocity: genesis.bullGenesisVelocity,
    bearGenesisVelocity: genesis.bearGenesisVelocity,
    bullOctaves,
    bearOctaves,
  };
}

/**
 * Dual Harmonic Filter:
 * Compares localVelocity against both bullOctaves and bearOctaves arrays.
 */
export function snapToMasterOctave(localVelocity: number, bullV: number, bearV: number): number {
  const detail = snapToMasterOctaveDetail(localVelocity, bullV, bearV);
  return detail.snappedVelocity;
}

/**
 * Detailed variant of snapToMasterOctave providing structural metadata.
 */
export function snapToMasterOctaveDetail(
  localVelocity: number,
  bullV: number,
  bearV: number
): MasterOctaveSnapDetail {
  const safeLocalV = Math.max(0.0001, Number.isFinite(localVelocity) && localVelocity > 0 ? localVelocity : 1.0);
  const hasBull = Number.isFinite(bullV) && bullV > 0;
  const hasBear = Number.isFinite(bearV) && bearV > 0;
  const safeBullV = hasBull ? bullV : 0;
  const safeBearV = hasBear ? bearV : 0;

  let bestValue = hasBull ? safeBullV : hasBear ? safeBearV : safeLocalV;
  let bestRegime: "BULL" | "BEAR" = hasBull ? "BULL" : "BEAR";
  let bestRatio: number = 1.0;
  let minVariance = Infinity;

  // 1. Check Bull Octaves (only when Bull seed is active)
  if (hasBull) {
    for (let i = 0; i < DUAL_OCTAVE_RATIOS.length; i++) {
      const ratio = DUAL_OCTAVE_RATIOS[i];
      const candidate = ratio * safeBullV;
      const variance = Math.abs(candidate - safeLocalV);
      if (variance < minVariance) {
        minVariance = variance;
        bestValue = candidate;
        bestRegime = "BULL";
        bestRatio = ratio;
      }
    }
  }

  // 2. Check Bear Octaves (only when Bear seed is active)
  if (hasBear) {
    for (let i = 0; i < DUAL_OCTAVE_RATIOS.length; i++) {
      const ratio = DUAL_OCTAVE_RATIOS[i];
      const candidate = ratio * safeBearV;
      const variance = Math.abs(candidate - safeLocalV);
      if (variance < minVariance) {
        minVariance = variance;
        bestValue = candidate;
        bestRegime = "BEAR";
        bestRatio = ratio;
      }
    }
  }

  if (!Number.isFinite(minVariance)) minVariance = 0;

  return {
    snappedVelocity: Math.round(bestValue * 10000) / 10000,
    regime: bestRegime,
    octaveRatio: bestRatio,
    variance: Math.round(minVariance * 10000) / 10000,
    bullGenesisVelocity: safeBullV,
    bearGenesisVelocity: safeBearV,
  };
}

/**
 * Standard harmonic scale multipliers for global-to-local octave filtering.
 */
export const HARMONIC_MULTIPLIERS = [
  0.001953125, // 1/512
  0.00390625,  // 1/256
  0.0078125,   // 1/128
  0.015625,    // 1/64
  0.03125,     // 1/32
  0.0625,      // 1/16
  0.1,
  0.125,       // 1/8
  0.2,
  0.25,        // 1/4
  0.3333,      // 1/3
  0.375,       // 3/8
  0.5,         // 1/2
  0.625,       // 5/8
  0.6666,      // 2/3
  0.75,        // 3/4
  0.875,       // 7/8
  1.0,         // 1x fundamental
  1.25,        // 5/4
  1.3333,
  1.375,
  1.5,         // 3/2
  1.625,
  1.75,        // 7/4
  2.0,         // 2x octave
  2.5,
  3.0,
  3.5,
  4.0,         // 4x double octave
  5.0,
  6.0,
  7.0,
  8.0,         // 8x master cycle
  10.0,
  16.0,
] as const;

/**
 * Global-to-Local Harmonic Filter (Single seed variant).
 */
export function snapToGlobalOctave(localVelocity: number, baseVibration: number): number {
  if (!Number.isFinite(localVelocity) || localVelocity <= 0 || !Number.isFinite(baseVibration) || baseVibration <= 0) {
    const fallback = Number.isFinite(localVelocity) && localVelocity > 0 ? localVelocity : 1.0;
    return Math.max(0.0001, fallback);
  }

  let closestValue = baseVibration;
  let minDiff = Infinity;

  for (let i = 0; i < HARMONIC_MULTIPLIERS.length; i++) {
    const candidate = baseVibration * HARMONIC_MULTIPLIERS[i];
    const diff = Math.abs(candidate - localVelocity);
    if (diff < minDiff) {
      minDiff = diff;
      closestValue = candidate;
    }
  }

  const ratio = localVelocity / baseVibration;
  if (ratio > 16.0) {
    const roundedMultiple = Math.round(ratio * 2) / 2;
    const candidate = roundedMultiple * baseVibration;
    const diff = Math.abs(candidate - localVelocity);
    if (diff < minDiff) {
      closestValue = candidate;
    }
  } else if (ratio < 0.001953125 && ratio > 0) {
    const log10Order = Math.floor(Math.log10(ratio));
    const normalized = ratio / Math.pow(10, log10Order);
    const candidates = [1, 1.25, 1.5, 2, 2.5, 3.75, 5, 6.25, 7.5, 8.75];
    let bestNorm = candidates[0];
    let bestNormDiff = Infinity;
    for (const c of candidates) {
      const d = Math.abs(c - normalized);
      if (d < bestNormDiff) {
        bestNormDiff = d;
        bestNorm = c;
      }
    }
    const candidate = bestNorm * Math.pow(10, log10Order) * baseVibration;
    const diff = Math.abs(candidate - localVelocity);
    if (diff < minDiff) {
      closestValue = candidate;
    }
  }

  return Math.max(0.0001, Math.round(closestValue * 10000) / 10000);
}

/**
 * Detailed variant of snapToGlobalOctave.
 */
export function snapToGlobalOctaveDetail(
  localVelocity: number,
  baseVibration: number
): SnappedOctaveResult {
  const trueGlobalVelocity = snapToGlobalOctave(localVelocity, baseVibration);
  const safeBase = Math.max(0.0001, baseVibration);
  const multiplier = Math.round((trueGlobalVelocity / safeBase) * 10000) / 10000;
  const deviation = Math.abs(trueGlobalVelocity - localVelocity);

  return {
    trueGlobalVelocity,
    multiplier,
    deviation,
    baseVibration,
  };
}
