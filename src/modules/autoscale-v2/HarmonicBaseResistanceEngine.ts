/**
 * HarmonicBaseResistanceEngine.ts
 *
 * Standalone W.D. Gann Harmonic & Multiple Base Resistance / Support Level Engine.
 * Strictly independent of SwingDetector.ts, MechanicalTrendEngine.ts, Seasonal Cycles,
 * Time by Degrees (TBD), and Sun/Ephemeris overlays.
 *
 * Formula:
 *   baseUnit = anchorPrice * (basePercent / 100)
 *   - HARMONIC: (harmonicEighths / 8) * baseUnit   (requires harmonicEighths >= 1)
 *   - MULTIPLE: multiple * baseUnit                (requires multiple > 0)
 *   - COMPOUND: (multiple * baseUnit) + ((harmonicEighths / 8) * baseUnit) (requires step > 0)
 *
 * Emits ABOVE (anchorPrice + n * step), BELOW (anchorPrice - n * step, strictly >= ₹0),
 * or BOTH, formatted with formatInrPrice so NIFTY 50 option ticks retain full precision.
 */

import type { CandleData } from "../../types/gann";
import { formatInrPrice } from "../line-tools/CoordinateReadoutFormatter";

export type HarmonicResistanceAnchorSource = "MANUAL" | "MAGNET_PICK";
export type HarmonicResistanceAnchorKind = "CUSTOM" | "HIGH" | "LOW";
export type HarmonicResistanceMode = "HARMONIC" | "MULTIPLE" | "COMPOUND" | "SQUARE";
export type HarmonicResistanceDirection = "ABOVE" | "BELOW" | "BOTH";
export type HarmonicResistanceLane = "HTF" | "INTRADAY";
export type SquareMidpointKind = "ARITHMETIC" | "SQRT_HALF";

export interface HarmonicResistanceConfig {
  anchorPrice: number | null;
  anchorSource: HarmonicResistanceAnchorSource;
  anchorKind: HarmonicResistanceAnchorKind;
  anchorGridCol: number | null;
  anchorLane: HarmonicResistanceLane | null;
  basePercent: number;
  mode: HarmonicResistanceMode;
  harmonicEighths: number;
  multiple: number;
  direction: HarmonicResistanceDirection;
  levelCount: number;
  resistanceCount: number;
  supportCount: number;
  includeSquareMidpoint: boolean;
  squareMidpointKind: SquareMidpointKind;
}

export interface HarmonicResistanceLevel {
  index: number;
  side: "ABOVE" | "BELOW";
  price: number;
  deltaFromAnchor: number;
  tag: string;
  formattedPrice: string;
  isMidpoint?: boolean;
}

export interface HarmonicResistanceResult {
  valid: boolean;
  laneMismatch: boolean;
  anchorPrice: number;
  anchorFormatted: string;
  baseUnit: number;
  stepSize: number;
  stepLabel: string;
  levels: HarmonicResistanceLevel[];
}

export interface MagnetAnchorCandidate {
  price: number;
  gridCol: number;
  kind: "HIGH" | "LOW";
  isTrendVertex: boolean;
  trendSourceLabel?: "1D" | "2D" | "3D";
  distancePx: number;
}

export const DEFAULT_HARMONIC_RESISTANCE_CONFIG: HarmonicResistanceConfig = {
  anchorPrice: null,
  anchorSource: "MANUAL",
  anchorKind: "CUSTOM",
  anchorGridCol: null,
  anchorLane: null,
  basePercent: 1,
  mode: "HARMONIC",
  harmonicEighths: 8,
  multiple: 1,
  direction: "BOTH",
  levelCount: 6,
  resistanceCount: 6,
  supportCount: 6,
  includeSquareMidpoint: false,
  squareMidpointKind: "ARITHMETIC",
};

function clampFinite(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === "number" ? val : typeof val === "string" && val.trim() !== "" ? Number(val) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function sanitizeHarmonicResistanceConfig(raw: unknown): HarmonicResistanceConfig {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_HARMONIC_RESISTANCE_CONFIG };
  }
  const obj = raw as Record<string, unknown>;

  let anchorPrice: number | null = null;
  if (obj.anchorPrice !== null && obj.anchorPrice !== undefined && obj.anchorPrice !== "") {
    const parsed = Number(obj.anchorPrice);
    if (Number.isFinite(parsed) && parsed > 0) {
      anchorPrice = parsed;
    }
  }

  const anchorSource: HarmonicResistanceAnchorSource =
    obj.anchorSource === "MAGNET_PICK" ? "MAGNET_PICK" : "MANUAL";

  const anchorKind: HarmonicResistanceAnchorKind =
    obj.anchorKind === "HIGH" || obj.anchorKind === "LOW" ? obj.anchorKind : "CUSTOM";

  let anchorGridCol: number | null = null;
  if (obj.anchorGridCol !== null && obj.anchorGridCol !== undefined && obj.anchorGridCol !== "") {
    const parsedCol = Number(obj.anchorGridCol);
    if (Number.isFinite(parsedCol) && parsedCol >= 0) {
      anchorGridCol = Math.floor(parsedCol);
    }
  }

  const anchorLane: HarmonicResistanceLane | null =
    obj.anchorLane === "HTF" || obj.anchorLane === "INTRADAY" ? obj.anchorLane : null;

  const basePercent = clampFinite(obj.basePercent, 1, 0.01, 100);

  const mode: HarmonicResistanceMode =
    obj.mode === "MULTIPLE" || obj.mode === "COMPOUND" || obj.mode === "SQUARE"
      ? obj.mode
      : "HARMONIC";

  const harmonicEighths = Math.round(clampFinite(obj.harmonicEighths, 8, 0, 8));
  const multiple = clampFinite(obj.multiple, 1, 0, 100);

  const direction: HarmonicResistanceDirection =
    obj.direction === "ABOVE" || obj.direction === "BELOW" ? obj.direction : "BOTH";

  const levelCount = Math.round(clampFinite(obj.levelCount, 6, 1, 12));
  const resistanceCount = Math.round(clampFinite(obj.resistanceCount, levelCount, 0, 12));
  const supportCount = Math.round(clampFinite(obj.supportCount, levelCount, 0, 12));
  const includeSquareMidpoint = obj.includeSquareMidpoint === true;
  const squareMidpointKind: SquareMidpointKind =
    obj.squareMidpointKind === "SQRT_HALF" ? "SQRT_HALF" : "ARITHMETIC";

  return {
    anchorPrice,
    anchorSource,
    anchorKind,
    anchorGridCol,
    anchorLane,
    basePercent,
    mode,
    harmonicEighths,
    multiple,
    direction,
    levelCount,
    resistanceCount,
    supportCount,
    includeSquareMidpoint,
    squareMidpointKind,
  };
}

export function isHarmonicResistanceConfigNonDefault(cfg?: HarmonicResistanceConfig | null): boolean {
  if (!cfg) return false;
  const c = sanitizeHarmonicResistanceConfig(cfg);
  return (
    c.anchorPrice !== null ||
    c.anchorSource !== DEFAULT_HARMONIC_RESISTANCE_CONFIG.anchorSource ||
    c.anchorKind !== DEFAULT_HARMONIC_RESISTANCE_CONFIG.anchorKind ||
    c.anchorGridCol !== null ||
    c.anchorLane !== null ||
    c.basePercent !== DEFAULT_HARMONIC_RESISTANCE_CONFIG.basePercent ||
    c.mode !== DEFAULT_HARMONIC_RESISTANCE_CONFIG.mode ||
    c.harmonicEighths !== DEFAULT_HARMONIC_RESISTANCE_CONFIG.harmonicEighths ||
    c.multiple !== DEFAULT_HARMONIC_RESISTANCE_CONFIG.multiple ||
    c.direction !== DEFAULT_HARMONIC_RESISTANCE_CONFIG.direction ||
    c.levelCount !== DEFAULT_HARMONIC_RESISTANCE_CONFIG.levelCount ||
    c.resistanceCount !== DEFAULT_HARMONIC_RESISTANCE_CONFIG.resistanceCount ||
    c.supportCount !== DEFAULT_HARMONIC_RESISTANCE_CONFIG.supportCount ||
    c.includeSquareMidpoint !== DEFAULT_HARMONIC_RESISTANCE_CONFIG.includeSquareMidpoint ||
    c.squareMidpointKind !== DEFAULT_HARMONIC_RESISTANCE_CONFIG.squareMidpointKind
  );
}

export function computeHarmonicResistanceStep(
  anchorPrice: number,
  config: HarmonicResistanceConfig
): { baseUnit: number; stepSize: number; valid: boolean; stepLabel: string } {
  if (!Number.isFinite(anchorPrice) || anchorPrice <= 0) {
    return { baseUnit: 0, stepSize: 0, valid: false, stepLabel: "Invalid anchor" };
  }
  const clean = sanitizeHarmonicResistanceConfig(config);
  if (clean.mode === "SQUARE") {
    const rFloor = Math.floor(Math.sqrt(anchorPrice));
    const midTag = clean.includeSquareMidpoint
      ? clean.squareMidpointKind === "SQRT_HALF"
        ? " · ½√"
        : " · Mid"
      : "";
    return {
      baseUnit: 0,
      stepSize: 0,
      valid: true,
      stepLabel: `⌊√P⌋=${rFloor} (R:${clean.resistanceCount} / S:${clean.supportCount}${midTag})`,
    };
  }
  const baseUnit = anchorPrice * (clean.basePercent / 100);
  if (!Number.isFinite(baseUnit) || baseUnit <= 0) {
    return { baseUnit: 0, stepSize: 0, valid: false, stepLabel: "Invalid base %" };
  }

  let stepSize = 0;
  let formulaPrefix = "";

  if (clean.mode === "HARMONIC") {
    if (clean.harmonicEighths < 1) {
      return { baseUnit, stepSize: 0, valid: false, stepLabel: "Select 1/8..8/8" };
    }
    stepSize = (clean.harmonicEighths / 8) * baseUnit;
    formulaPrefix = `${clean.harmonicEighths}/8 × ${clean.basePercent}%`;
  } else if (clean.mode === "MULTIPLE") {
    if (clean.multiple <= 0) {
      return { baseUnit, stepSize: 0, valid: false, stepLabel: "Multiple must be > 0" };
    }
    stepSize = clean.multiple * baseUnit;
    formulaPrefix = `${clean.multiple}× × ${clean.basePercent}%`;
  } else {
    // COMPOUND: (multiple * baseUnit) + ((harmonicEighths / 8) * baseUnit)
    stepSize = clean.multiple * baseUnit + (clean.harmonicEighths / 8) * baseUnit;
    if (!Number.isFinite(stepSize) || stepSize <= 0) {
      return { baseUnit, stepSize: 0, valid: false, stepLabel: "Compound step must be > 0" };
    }
    formulaPrefix =
      clean.harmonicEighths > 0
        ? `(${clean.multiple} + ${clean.harmonicEighths}/8) × ${clean.basePercent}%`
        : `${clean.multiple}× × ${clean.basePercent}%`;
  }

  if (!Number.isFinite(stepSize) || stepSize <= 0) {
    return { baseUnit, stepSize: 0, valid: false, stepLabel: "Invalid step" };
  }

  return {
    baseUnit,
    stepSize,
    valid: true,
    stepLabel: `${formulaPrefix} = ${formatInrPrice(stepSize)}`,
  };
}

export function computeHarmonicResistanceLevels(
  rawConfig: HarmonicResistanceConfig,
  opts?: { activeLane?: HarmonicResistanceLane }
): HarmonicResistanceResult {
  const cfg = sanitizeHarmonicResistanceConfig(rawConfig);
  if (cfg.anchorPrice === null || !Number.isFinite(cfg.anchorPrice) || cfg.anchorPrice <= 0) {
    return {
      valid: false,
      laneMismatch: false,
      anchorPrice: 0,
      anchorFormatted: "",
      baseUnit: 0,
      stepSize: 0,
      stepLabel: "Set or pick anchor",
      levels: [],
    };
  }

  // Strict HTF vs INTRADAY lane isolation for MAGNET_PICK anchors
  if (
    cfg.anchorSource === "MAGNET_PICK" &&
    cfg.anchorLane &&
    opts?.activeLane &&
    cfg.anchorLane !== opts.activeLane
  ) {
    return {
      valid: false,
      laneMismatch: true,
      anchorPrice: cfg.anchorPrice,
      anchorFormatted: formatInrPrice(cfg.anchorPrice),
      baseUnit: 0,
      stepSize: 0,
      stepLabel: `Anchor locked in ${cfg.anchorLane} lane`,
      levels: [],
    };
  }

  // SQUARE mode: pure Gann integer square levels around P (zero harmonic/multiple/compound math)
  // When P is not an exact square (e.g. 26050.2 => r = 161.40), floor(r)^2 (161^2 = 25921) is S1 below P
  // and (floor(r)+1)^2 (162^2 = 26244) is R1 above P so NO integer square is ever omitted.
  if (cfg.mode === "SQUARE") {
    const r = Math.sqrt(cfg.anchorPrice);
    const rFloor = Math.floor(r);
    const rRounded = Math.round(r);
    const isExactSquare = Math.abs(rRounded * rRounded - cfg.anchorPrice) < 1e-9;
    const firstAboveRoot = isExactSquare ? rRounded + 1 : rFloor + 1;
    const firstBelowRoot = isExactSquare ? rRounded - 1 : rFloor;

    const levels: HarmonicResistanceLevel[] = [];
    const emittedMidKeys = new Set<string>();
    const stepMeta = computeHarmonicResistanceStep(cfg.anchorPrice, cfg);

    if ((cfg.direction === "ABOVE" || cfg.direction === "BOTH") && cfg.resistanceCount > 0) {
      for (let k = 1; k <= cfg.resistanceCount; k++) {
        const currRoot = firstAboveRoot + (k - 1);
        const prevRoot = currRoot - 1;
        const currPrice = currRoot * currRoot;
        if (!Number.isFinite(currPrice) || currPrice < 0) continue;

        if (cfg.includeSquareMidpoint && prevRoot >= 0) {
          const midKey = `${prevRoot}_${currRoot}`;
          if (!emittedMidKeys.has(midKey)) {
            const midPrice =
              cfg.squareMidpointKind === "SQRT_HALF"
                ? (prevRoot + 0.5) * (prevRoot + 0.5)
                : (prevRoot * prevRoot + currPrice) / 2;
            if (Number.isFinite(midPrice) && midPrice >= 0 && (isExactSquare || midPrice >= cfg.anchorPrice || k > 1)) {
              emittedMidKeys.add(midKey);
              levels.push({
                index: k,
                side: "ABOVE",
                price: midPrice,
                deltaFromAnchor: midPrice - cfg.anchorPrice,
                tag: `R${k}½`,
                formattedPrice: formatInrPrice(midPrice),
                isMidpoint: true,
              });
            }
          }
        }

        levels.push({
          index: k,
          side: "ABOVE",
          price: currPrice,
          deltaFromAnchor: currPrice - cfg.anchorPrice,
          tag: `R${k} (${currRoot}²)`,
          formattedPrice: formatInrPrice(currPrice),
          isMidpoint: false,
        });
      }
    }

    if ((cfg.direction === "BELOW" || cfg.direction === "BOTH") && cfg.supportCount > 0) {
      for (let k = 1; k <= cfg.supportCount; k++) {
        const currRoot = firstBelowRoot - (k - 1);
        // Never square a negative root in Quadrant I
        if (currRoot < 0) continue;
        const prevRoot = currRoot + 1;
        const currPrice = Math.max(0, currRoot * currRoot);
        if (!Number.isFinite(currPrice)) continue;

        if (cfg.includeSquareMidpoint) {
          const midKey = `${currRoot}_${prevRoot}`;
          if (!emittedMidKeys.has(midKey)) {
            const midPrice =
              cfg.squareMidpointKind === "SQRT_HALF"
                ? (currRoot + 0.5) * (currRoot + 0.5)
                : (prevRoot * prevRoot + currPrice) / 2;
            if (Number.isFinite(midPrice) && midPrice >= 0 && (isExactSquare || midPrice <= cfg.anchorPrice || k > 1)) {
              emittedMidKeys.add(midKey);
              levels.push({
                index: k,
                side: "BELOW",
                price: midPrice,
                deltaFromAnchor: midPrice - cfg.anchorPrice,
                tag: `S${k}½`,
                formattedPrice: formatInrPrice(midPrice),
                isMidpoint: true,
              });
            }
          }
        }

        levels.push({
          index: k,
          side: "BELOW",
          price: currPrice,
          deltaFromAnchor: currPrice - cfg.anchorPrice,
          tag: `S${k} (${currRoot}²)`,
          formattedPrice: formatInrPrice(currPrice),
          isMidpoint: false,
        });
      }
    }

    return {
      valid: true,
      laneMismatch: false,
      anchorPrice: cfg.anchorPrice,
      anchorFormatted: formatInrPrice(cfg.anchorPrice),
      baseUnit: 0,
      stepSize: 0,
      stepLabel: stepMeta.stepLabel,
      levels,
    };
  }

  const { baseUnit, stepSize, valid, stepLabel } = computeHarmonicResistanceStep(cfg.anchorPrice, cfg);
  if (!valid) {
    return {
      valid: false,
      laneMismatch: false,
      anchorPrice: cfg.anchorPrice,
      anchorFormatted: formatInrPrice(cfg.anchorPrice),
      baseUnit,
      stepSize,
      stepLabel,
      levels: [],
    };
  }

  const levels: HarmonicResistanceLevel[] = [];

  if (cfg.direction === "ABOVE" || cfg.direction === "BOTH") {
    for (let n = 1; n <= cfg.levelCount; n++) {
      const price = cfg.anchorPrice + n * stepSize;
      if (!Number.isFinite(price) || price < 0) continue;
      levels.push({
        index: n,
        side: "ABOVE",
        price,
        deltaFromAnchor: n * stepSize,
        tag: `R${n}`,
        formattedPrice: formatInrPrice(price),
      });
    }
  }

  if (cfg.direction === "BELOW" || cfg.direction === "BOTH") {
    for (let n = 1; n <= cfg.levelCount; n++) {
      const rawPrice = cfg.anchorPrice - n * stepSize;
      // Strict Quadrant I non-negative floor (>= ₹0): skip levels below ₹0
      if (!Number.isFinite(rawPrice) || rawPrice < 0) continue;
      const price = Math.max(0, rawPrice);
      levels.push({
        index: n,
        side: "BELOW",
        price,
        deltaFromAnchor: -(cfg.anchorPrice - price),
        tag: `S${n}`,
        formattedPrice: formatInrPrice(price),
      });
    }
  }

  return {
    valid: true,
    laneMismatch: false,
    anchorPrice: cfg.anchorPrice,
    anchorFormatted: formatInrPrice(cfg.anchorPrice),
    baseUnit,
    stepSize,
    stepLabel,
    levels,
  };
}

/**
 * Pure magnet-snap resolver for the Resistance & Support Line anchor picker.
 * Prefers confirmed 1-Day, 2-Day, or 3-Day Mechanical Trend Line vertices inside
 * the magnet radius before falling back to the nearest candle HIGH/LOW.
 */
export interface MagnetTrendVertexLike {
  gridCol: number;
  price: number;
  anchorType: "HIGH" | "LOW";
}

export function findNearestMagnetAnchor(params: {
  mouseX: number;
  mouseY: number;
  candles: CandleData[];
  trendVertices?: Array<{ source: "1D" | "2D" | "3D"; vertices: ReadonlyArray<MagnetTrendVertexLike> }>;
  colToScreenX: (gridCol: number) => number;
  priceToScreenY: (price: number) => number;
  magnetRadiusPx?: number;
}): MagnetAnchorCandidate | null {
  const {
    mouseX,
    mouseY,
    candles,
    trendVertices = [],
    colToScreenX,
    priceToScreenY,
    magnetRadiusPx = 28,
  } = params;

  if (!Number.isFinite(mouseX) || !Number.isFinite(mouseY)) return null;

  // 1. Prefer confirmed 1D/2D/3D Mechanical Trend vertices inside magnetRadiusPx
  let bestVertex: MagnetAnchorCandidate | null = null;
  for (const group of trendVertices) {
    for (let i = 0; i < group.vertices.length; i++) {
      const v = group.vertices[i];
      if (!Number.isFinite(v.price) || v.price <= 0 || !Number.isFinite(v.gridCol) || v.gridCol < 0) continue;
      const vx = colToScreenX(v.gridCol);
      const vy = priceToScreenY(v.price);
      const dist = Math.hypot(mouseX - vx, mouseY - vy);
      if (dist <= magnetRadiusPx && (!bestVertex || dist < bestVertex.distancePx)) {
        bestVertex = {
          price: v.price,
          gridCol: v.gridCol,
          kind: v.anchorType === "LOW" ? "LOW" : "HIGH",
          isTrendVertex: true,
          trendSourceLabel: group.source,
          distancePx: dist,
        };
      }
    }
  }
  if (bestVertex) return bestVertex;

  // 2. Fall back to nearest candle HIGH or LOW inside a generous horizontal/vertical capture window
  if (candles.length === 0) return null;
  let bestCandle: MagnetAnchorCandidate | null = null;
  const candleSearchLimit = Math.max(magnetRadiusPx * 2.5, 64);

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const col = c.gridCol;
    if (!Number.isFinite(col) || col < 0) continue;
    const cx = colToScreenX(col);
    const dx = Math.abs(mouseX - cx);
    if (dx > candleSearchLimit) continue;

    if (Number.isFinite(c.high) && c.high > 0) {
      const hy = priceToScreenY(c.high);
      const distH = Math.hypot(mouseX - cx, mouseY - hy);
      if (!bestCandle || distH < bestCandle.distancePx) {
        bestCandle = {
          price: c.high,
          gridCol: col,
          kind: "HIGH",
          isTrendVertex: false,
          distancePx: distH,
        };
      }
    }
    if (Number.isFinite(c.low) && c.low > 0) {
      const ly = priceToScreenY(c.low);
      const distL = Math.hypot(mouseX - cx, mouseY - ly);
      if (!bestCandle || distL < bestCandle.distancePx) {
        bestCandle = {
          price: c.low,
          gridCol: col,
          kind: "LOW",
          isTrendVertex: false,
          distancePx: distL,
        };
      }
    }
  }

  return bestCandle;
}
