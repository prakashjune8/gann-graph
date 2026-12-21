import { CandleData, ManualSeedPoint, Point2D } from "../../types/gann";
import { parseRatioSpec, getAngleColor, resolveAngleDisplayCol } from "../custom-angles";
import { resolveDateForGridCol, formatCompactDayMonth } from "../time-cycles";
import {
  TieredSeed,
  isSeedVisibleOnTimeframe,
  isHTFTimeframe,
  resolveSeedDisplayCol,
} from "../manual-seeds";
import { OverlaySheetRegistry } from "./OverlaySheetRegistry";

export type OverlaySheetMode = "GENERAL" | "PERMANENT" | "CUSTOM";
export type BuiltInGeneralSheetType = "SQ52" | "SQ90" | "SQ144" | "CIRCLE360";
export type GeneralSheetType = BuiltInGeneralSheetType | string;
export type OverlaySubdivision = 8 | 12 | 16;
export type OverlayAnchorSource = "AUTO_SEED" | "LOWEST_SEED" | "HIGHEST_SEED";
export type OverlayDirection = "UP" | "DOWN";
export type OverlayRepeatCount = number;
export const MAX_OVERLAY_REPEAT = 12;

export const PERMANENT_CHART_PRESETS = [8, 9, 10, 12, 16, 19] as const;

export interface CustomOverlayPreset {
  id: string;
  name: string;
  priceSpan: number;          // ΔP in ₹ (> 0)
  timeSpan: number;           // ΔT in grid columns/bars (>= 1)
  subdivisions: OverlaySubdivision;
  rays: string[];             // Subset of 8*1..1*8
  direction: OverlayDirection;
  priceMultiplier?: number;   // Optional price-unit multiplier
  showSixteenths?: boolean;
}

export interface TransparentOverlayConfig {
  enabled: boolean;
  mode: OverlaySheetMode;
  generalType: GeneralSheetType;
  permanentSize: number;      // Permanent Chart N×N (8, 9, 10, 12, 16, 19, or Custom N)
  opacity: number;            // 0.15 to 0.60 (default 0.35)
  priceMultiplier: number;    // 1x or custom (> 0)
  timeRepeat: OverlayRepeatCount;  // Authentic Gann edge-to-edge Time extension (1x, 2x, 3x, + ... East)
  priceRepeat: OverlayRepeatCount; // Authentic Gann edge-to-edge Price extension (1x, 2x, 3x, + ... North/South)
  showSixteenths: boolean;    // Optional 1/16th fine subdivisions toggle
  circleSqrtLevels: boolean;  // Optional √P angular price steps (45°/90°/180°/360°) for Circle 360
  anchorSource: OverlayAnchorSource;
  direction: OverlayDirection;
  customPriceSpan: number;    // ΔP in ₹
  customTimeSpan: number;     // ΔT in grid columns/bars
  customSubdivisions: OverlaySubdivision;
  customRays: string[];
}

export const OVERLAY_PRICE_MULTIPLIERS = [1];

export const GENERAL_SHEET_SPECS: Record<
  BuiltInGeneralSheetType,
  { id: GeneralSheetType; label: string; shortLabel: string; units: number; desc: string }
> = {
  SQ52: {
    id: "SQ52",
    label: "Square of 52",
    shortLabel: "Sq 52",
    units: 52,
    desc: "52×52 Weekly/Annual Gann Master Square (8ths, 1/3 & 2/3, 1×1/2×1/4×1 diagonals)",
  },
  SQ90: {
    id: "SQ90",
    label: "Square of 90",
    shortLabel: "Sq 90",
    units: 90,
    desc: "90×90 Quarterly/Daily Master Square (8ths, 1/3 & 2/3, 45°/90° balance)",
  },
  SQ144: {
    id: "SQ144",
    label: "Square of 144",
    shortLabel: "Sq 144",
    units: 144,
    desc: "144×144 Gann Master Square (12² major campaign geometry)",
  },
  CIRCLE360: {
    id: "CIRCLE360",
    label: "Circle of 360",
    shortLabel: "Circle 360",
    units: 360,
    desc: "360° Inscribed Harmonic Wheel (30°, 45°, 60°, 90°, 120°, 180° spokes & rings)",
  },
};

/**
 * Resolves any General Overlay Sheet spec (built-in SQ52/SQ90/SQ144/CIRCLE360 or user custom SQ<N>).
 */
export function resolveGeneralSheetSpec(generalType: string): {
  id: string;
  label: string;
  shortLabel: string;
  units: number;
  desc: string;
} {
  const clean = (generalType || "SQ144").trim().toUpperCase();
  if (clean in GENERAL_SHEET_SPECS) {
    return GENERAL_SHEET_SPECS[clean as BuiltInGeneralSheetType];
  }
  const registered = OverlaySheetRegistry.getGeneralSheetById(clean);
  if (registered) {
    return registered;
  }
  const match = clean.match(/^SQ(\d+)$/);
  if (match) {
    const units = Math.max(4, Math.min(1000, parseInt(match[1], 10)));
    return {
      id: `SQ${units}`,
      label: `Square of ${units}`,
      shortLabel: `Sq ${units}`,
      units,
      desc: `${units}×${units} Custom Gann Master Square`,
    };
  }
  return GENERAL_SHEET_SPECS.SQ144;
}

export const OVERLAY_RAY_OPTIONS = [
  "8*1",
  "4*1",
  "3*1",
  "2*1",
  "1*1",
  "1*2",
  "1*3",
  "1*4",
  "1*8",
];

export const DEFAULT_TRANSPARENT_OVERLAY_CONFIG: TransparentOverlayConfig = {
  enabled: false,
  mode: "GENERAL",
  generalType: "SQ144",
  permanentSize: 19,
  opacity: 0.35,
  priceMultiplier: 1,
  timeRepeat: 1,
  priceRepeat: 1,
  showSixteenths: false,
  circleSqrtLevels: true,
  anchorSource: "AUTO_SEED",
  direction: "UP",
  customPriceSpan: 1800,
  customTimeSpan: 90,
  customSubdivisions: 8,
  customRays: ["4*1", "2*1", "1*1", "1*2", "1*4"],
};

export const DEFAULT_CUSTOM_OVERLAY_PRESETS: CustomOverlayPreset[] = [
  {
    id: "preset-nifty-144",
    name: "Nifty 144 (8ths)",
    priceSpan: 3600,
    timeSpan: 144,
    subdivisions: 8,
    rays: ["4*1", "2*1", "1*1", "1*2", "1*4"],
    direction: "UP",
    priceMultiplier: 1,
    showSixteenths: false,
  },
  {
    id: "preset-quarterly-90",
    name: "Quarterly 90 (12ths)",
    priceSpan: 2250,
    timeSpan: 90,
    subdivisions: 12,
    rays: ["3*1", "2*1", "1*1", "1*2"],
    direction: "UP",
    priceMultiplier: 1,
    showSixteenths: false,
  },
  {
    id: "preset-swing-64",
    name: "Swing 64 (16ths)",
    priceSpan: 1600,
    timeSpan: 64,
    subdivisions: 16,
    rays: ["4*1", "2*1", "1*1", "1*2", "1*4"],
    direction: "UP",
    priceMultiplier: 1,
    showSixteenths: true,
  },
];

const PRESETS_STORAGE_KEY = "gann_custom_overlay_presets_v1";

export function loadSavedOverlayPresets(): CustomOverlayPreset[] {
  if (typeof window === "undefined") return DEFAULT_CUSTOM_OVERLAY_PRESETS;
  try {
    const raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return DEFAULT_CUSTOM_OVERLAY_PRESETS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_CUSTOM_OVERLAY_PRESETS;
}

export function persistOverlayPresets(presets: CustomOverlayPreset[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage write errors
  }
}

export function clampOverlayOpacity(val: number): number {
  if (!Number.isFinite(val)) return 0.35;
  return Math.max(0.15, Math.min(0.60, Math.round(val * 100) / 100));
}

export function clampPriceMultiplier(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 1;
  return Math.max(0.01, Math.min(100, Math.round(val * 1000) / 1000));
}

export function clampRepeatCount(val: number): OverlayRepeatCount {
  if (!Number.isFinite(val)) return 1;
  return Math.max(1, Math.min(MAX_OVERLAY_REPEAT, Math.round(val)));
}

/**
 * Sanitizes any persisted or partial TransparentOverlayConfig into strict finite Quadrant I bounds.
 * Preserves custom General Sheet IDs (e.g. "SQ72", "SQ120", "SQ240") while guarding against NaN/Infinity/negative drift.
 */
export function sanitizeTransparentOverlayConfig(raw: unknown): TransparentOverlayConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_TRANSPARENT_OVERLAY_CONFIG, enabled: false };
  }
  const r = raw as Record<string, unknown>;
  const mode: OverlaySheetMode =
    r.mode === "PERMANENT" || r.mode === "CUSTOM" || r.mode === "GENERAL"
      ? r.mode
      : DEFAULT_TRANSPARENT_OVERLAY_CONFIG.mode;
  const rawGen = typeof r.generalType === "string" && r.generalType.trim().length > 0
    ? r.generalType.trim().toUpperCase()
    : DEFAULT_TRANSPARENT_OVERLAY_CONFIG.generalType;
  const resolvedGen = resolveGeneralSheetSpec(rawGen).id;
  const permNum =
    typeof r.permanentSize === "number" ||
    (typeof r.permanentSize === "string" && r.permanentSize.trim().length > 0)
      ? Number(r.permanentSize)
      : NaN;
  const permanentSize =
    Number.isFinite(permNum) && permNum >= 4
      ? Math.max(4, Math.min(500, Math.round(permNum)))
      : DEFAULT_TRANSPARENT_OVERLAY_CONFIG.permanentSize;
  const rawAnchor = r.anchorSource ?? r.anchorMode;
  const anchorSource: OverlayAnchorSource =
    rawAnchor === "LOWEST_SEED" || rawAnchor === "HIGHEST_SEED" || rawAnchor === "AUTO_SEED"
      ? rawAnchor
      : DEFAULT_TRANSPARENT_OVERLAY_CONFIG.anchorSource;
  const direction: OverlayDirection =
    r.direction === "DOWN" || r.direction === "UP"
      ? r.direction
      : DEFAULT_TRANSPARENT_OVERLAY_CONFIG.direction;
  const rawPriceSpan = Number(r.customPriceSpan);
  const customPriceSpan =
    Number.isFinite(rawPriceSpan) && rawPriceSpan > 0
      ? Math.max(1, Math.min(1000000, rawPriceSpan))
      : DEFAULT_TRANSPARENT_OVERLAY_CONFIG.customPriceSpan;
  const rawTimeSpan = Number(r.customTimeSpan);
  const customTimeSpan =
    Number.isFinite(rawTimeSpan) && rawTimeSpan >= 4
      ? Math.max(4, Math.min(5000, Math.round(rawTimeSpan)))
      : DEFAULT_TRANSPARENT_OVERLAY_CONFIG.customTimeSpan;
  const rawSub = Number(r.customSubdivisions);
  const customSubdivisions: OverlaySubdivision =
    rawSub === 8 || rawSub === 12 || rawSub === 16
      ? rawSub
      : DEFAULT_TRANSPARENT_OVERLAY_CONFIG.customSubdivisions;
  const customRays = Array.isArray(r.customRays)
    ? r.customRays.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    : [...DEFAULT_TRANSPARENT_OVERLAY_CONFIG.customRays];

  return {
    enabled: Boolean(r.enabled),
    mode,
    generalType: resolvedGen,
    permanentSize,
    opacity: clampOverlayOpacity(Number(r.opacity)),
    priceMultiplier: clampPriceMultiplier(Number(r.priceMultiplier)),
    timeRepeat: clampRepeatCount(Number(r.timeRepeat)),
    priceRepeat: clampRepeatCount(Number(r.priceRepeat)),
    showSixteenths: Boolean(r.showSixteenths),
    circleSqrtLevels: r.circleSqrtLevels !== undefined ? Boolean(r.circleSqrtLevels) : true,
    anchorSource,
    direction,
    customPriceSpan,
    customTimeSpan,
    customSubdivisions,
    customRays,
  };
}

export interface CircleSqrtPriceLevel {
  angleDeg: number;
  rootStep: number;
  direction: OverlayDirection;
  price: number;
  label: string;
}

/**
 * Computes W.D. Gann Circle of 360 Square-Root (√P) angular price levels from a manual seed price P:
 * 45° = 0.25, 90° = 0.50, 180° = 1.00, 360° = 2.00.
 * Applies power-of-10 normalization for low-priced contracts (< 10) and clamps strictly >= 0.
 */
export function computeCircle360SqrtLevels(
  seedPrice: number,
  direction: OverlayDirection
): CircleSqrtPriceLevel[] {
  if (!Number.isFinite(seedPrice) || seedPrice <= 0) return [];

  let scaleFactor = 1;
  while (seedPrice * scaleFactor < 10) {
    scaleFactor *= 100;
  }

  const baseRoot = Math.sqrt(seedPrice * scaleFactor);
  const steps: { deg: number; delta: number }[] = [
    { deg: 45, delta: 0.25 },
    { deg: 90, delta: 0.5 },
    { deg: 180, delta: 1.0 },
    { deg: 360, delta: 2.0 },
  ];

  const sign = direction === "UP" ? 1 : -1;
  const levels: CircleSqrtPriceLevel[] = [];

  for (const s of steps) {
    const targetRoot = Math.max(0, baseRoot + sign * s.delta);
    const rawPrice = (targetRoot * targetRoot) / scaleFactor;
    const price = Math.max(0, Math.round(rawPrice * 100) / 100);
    levels.push({
      angleDeg: s.deg,
      rootStep: s.delta,
      direction,
      price,
      label: `${sign > 0 ? "+" : "-"}${s.deg}° ₹${price.toLocaleString("en-IN")}`,
    });
  }

  return levels;
}

/**
 * Resolves the read-only anchor (gridCol, price) for the Transparent Overlay Sheet.
 * Never alters or overrides the user's manual seeds.
 */
export function resolveOverlayAnchor(params: {
  config: TransparentOverlayConfig;
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  tieredSeeds?: TieredSeed[];
  candles: CandleData[];
  timePerUnit?: string;
}): { anchorCol: number; anchorPrice: number; direction: OverlayDirection; anchorLabel: string } | null {
  const { config, lowestSeed, highestSeed, tieredSeeds, candles, timePerUnit = "1D" } = params;

  const safeQ1 = (v: number): number => (Number.isFinite(v) ? Math.max(0, v) : 0);
  const targetLane = isHTFTimeframe(timePerUnit) ? "HTF" : "INTRADAY";
  const hasTieredRegistry = Array.isArray(tieredSeeds);

  const resolveSeedCol = (seed: ManualSeedPoint): number =>
    seed.date
      ? safeQ1(resolveAngleDisplayCol(seed.date, safeQ1(seed.gridCol), candles, timePerUnit))
      : safeQ1(seed.gridCol);

  // Strict HTF vs INTRADAY lane isolation — zero cross-lane seed bleed (P0-1)
  let tierLowest: TieredSeed | null = null;
  let tierHighest: TieredSeed | null = null;
  if (tieredSeeds && tieredSeeds.length > 0) {
    const laneMatched = tieredSeeds.filter(
      (s) =>
        s.active &&
        s.lane === targetLane &&
        Number.isFinite(s.price) &&
        s.price >= 0 &&
        isSeedVisibleOnTimeframe(s, timePerUnit)
    );
    for (const s of laneMatched) {
      if (s.polarity === "LOW") {
        if (!tierLowest || s.price < tierLowest.price) tierLowest = s;
      } else if (s.polarity === "HIGH") {
        if (!tierHighest || s.price > tierHighest.price) tierHighest = s;
      }
    }
  }

  const fromTierSeed = (seed: TieredSeed, prefix: string) => ({
    anchorCol: safeQ1(resolveSeedDisplayCol(seed, candles, timePerUnit)),
    anchorPrice: safeQ1(seed.price),
    direction: config.direction,
    anchorLabel: `${prefix} (${seed.date})`,
  });

  // Restrict legacy lowestSeed/highestSeed fallback to callers without tieredSeeds AND matching lane
  const legacyMatchesLane = (seed: ManualSeedPoint | null): seed is ManualSeedPoint => {
    if (!seed || !Number.isFinite(seed.price) || seed.price < 0) return false;
    if (hasTieredRegistry) return false;
    const seedIsHtf = !seed.exactTimeframe || isHTFTimeframe(seed.exactTimeframe);
    return targetLane === "HTF" ? seedIsHtf : !seedIsHtf;
  };

  if (config.anchorSource === "LOWEST_SEED") {
    if (tierLowest) return fromTierSeed(tierLowest, "Low Seed");
    if (legacyMatchesLane(lowestSeed)) {
      return {
        anchorCol: resolveSeedCol(lowestSeed),
        anchorPrice: safeQ1(lowestSeed.price),
        direction: config.direction,
        anchorLabel: `Low Seed (${lowestSeed.date})`,
      };
    }
  }

  if (config.anchorSource === "HIGHEST_SEED") {
    if (tierHighest) return fromTierSeed(tierHighest, "High Seed");
    if (legacyMatchesLane(highestSeed)) {
      return {
        anchorCol: resolveSeedCol(highestSeed),
        anchorPrice: safeQ1(highestSeed.price),
        direction: config.direction,
        anchorLabel: `High Seed (${highestSeed.date})`,
      };
    }
  }

  // AUTO_SEED: prefer lane-matched 3-tier seed, then legacy seed (when no tiered registry), then read-only visible swing fallback
  if (tierLowest) return fromTierSeed(tierLowest, "Low Seed");
  if (tierHighest) return fromTierSeed(tierHighest, "High Seed");

  if (legacyMatchesLane(lowestSeed)) {
    return {
      anchorCol: resolveSeedCol(lowestSeed),
      anchorPrice: safeQ1(lowestSeed.price),
      direction: config.direction,
      anchorLabel: `Low Seed (${lowestSeed.date})`,
    };
  }

  if (legacyMatchesLane(highestSeed)) {
    return {
      anchorCol: resolveSeedCol(highestSeed),
      anchorPrice: safeQ1(highestSeed.price),
      direction: config.direction,
      anchorLabel: `High Seed (${highestSeed.date})`,
    };
  }

  if (!candles || candles.length === 0) return null;

  // Read-only fallback to recent 180-bar swing high (HIGHEST_SEED) or low (LOWEST_SEED/AUTO_SEED) with finite guards
  const startIdx = Math.max(0, candles.length - 180);
  const wantHigh = config.anchorSource === "HIGHEST_SEED";
  let best: CandleData | null = null;
  for (let i = startIdx; i < candles.length; i++) {
    const c = candles[i];
    const v = wantHigh ? c.high : c.low;
    if (!Number.isFinite(v) || v <= 0) continue;
    if (!best || (wantHigh ? v > best.high : v < best.low)) {
      best = c;
    }
  }
  if (!best) return null;
  return {
    anchorCol: safeQ1(best.gridCol),
    anchorPrice: safeQ1(wantHigh ? best.high : best.low),
    direction: config.direction,
    anchorLabel: `${wantHigh ? "Swing High" : "Swing Low"} (${best.timestamp.slice(0, 10)})`,
  };
}

/**
 * Helper to draw a crisp compact division label pill on the overlay edge.
 */
function drawEdgeLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  alpha: number,
  align: CanvasTextAlign = "left"
): void {
  ctx.save();
  ctx.setLineDash([]);
  ctx.font = "bold 8.5px 'Courier New', Courier, monospace";
  const tw = Math.ceil(ctx.measureText(text).width) + 6;
  const th = 12;
  const rawBx = align === "right" ? x - tw : align === "center" ? x - tw / 2 : x;
  const bx = Math.round(rawBx) + 0.5;
  const by = Math.round(y - th / 2) + 0.5;

  ctx.globalAlpha = Math.min(0.95, alpha + 0.30);
  ctx.fillStyle = "rgba(250, 249, 245, 0.90)";
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.85;
  ctx.fillRect(bx, by, tw, th);
  ctx.strokeRect(bx, by, tw, th);

  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, bx + tw / 2, by + th / 2);
  ctx.restore();
}

/**
 * Helper to draw a crisp vertical (90° CCW) division + calendar date pill on Top/Bottom overlay edges
 * so adjacent X-axis calendar dates never crowd or overlap.
 */
function drawVerticalEdgeLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  anchorY: number,
  color: string,
  alpha: number,
  placement: "above" | "below"
): void {
  ctx.save();
  ctx.setLineDash([]);
  ctx.font = "bold 8.5px 'Courier New', Courier, monospace";
  const textLen = ctx.measureText(text).width + 6;
  const pillW = 12;
  const centerY = placement === "above" ? anchorY - textLen / 2 : anchorY + textLen / 2;

  ctx.translate(x, centerY);
  ctx.rotate(-Math.PI / 2);

  ctx.globalAlpha = Math.min(0.95, alpha + 0.30);
  ctx.fillStyle = "rgba(250, 249, 245, 0.90)";
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.85;
  ctx.fillRect(-textLen / 2, -pillW / 2, textLen, pillW);
  ctx.strokeRect(-textLen / 2, -pillW / 2, textLen, pillW);

  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, 0.5);
  ctx.restore();
}

export interface OverlayScreenBounds {
  rectLeft: number;
  rectRight: number;
  rectTop: number;
  rectBottom: number;
  colStart: number;
  colEnd: number;
  priceLow: number;
  priceHigh: number;
  xUnitsTotal: number;
  yUnitsTotal: number;
  primaryStroke: string;
  sheetTitle: string;
}

/**
 * Computes exact screen-space bounding box and local coordinate ranges for the active
 * Transparent Sheet Overlay so Layer 4 can render an independent free-moving local cursor inside it.
 */
export function computeOverlayScreenBounds(params: {
  config: TransparentOverlayConfig;
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  tieredSeeds?: TieredSeed[];
  candles: CandleData[];
  timePerUnit?: string;
  baseUnit: number;
  pricePerUnit: number;
  worldToScreen: (wx: number, wy: number) => Point2D;
  priceToWorldY: (price: number) => number;
}): OverlayScreenBounds | null {
  const {
    config,
    lowestSeed,
    highestSeed,
    tieredSeeds,
    candles,
    timePerUnit = "1D",
    baseUnit,
    pricePerUnit,
    worldToScreen,
    priceToWorldY,
  } = params;

  if (!config.enabled) return null;
  const anchor = resolveOverlayAnchor({ config, lowestSeed, highestSeed, tieredSeeds, candles, timePerUnit });
  if (!anchor) return null;

  const safePpu = Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25.0;
  const mult = clampPriceMultiplier(config.priceMultiplier ?? 1);

  let timeCols = 144;
  let priceSpan = 144 * safePpu * mult;
  let sheetTitle = "SQ 144";

  if (config.mode === "GENERAL") {
    const spec = resolveGeneralSheetSpec(config.generalType);
    timeCols = spec.units;
    priceSpan = Math.max(1e-6, spec.units * safePpu * mult);
    sheetTitle = spec.shortLabel.toUpperCase();
  } else if (config.mode === "PERMANENT") {
    const permN = Math.max(4, Math.min(500, Math.round(config.permanentSize || 19)));
    timeCols = permN;
    priceSpan = Math.max(1e-6, permN * safePpu * mult);
    sheetTitle = `PERM ${permN}×${permN}`;
  } else {
    timeCols = Math.max(4, Math.round(config.customTimeSpan || 90));
    priceSpan = Math.max(1e-6, (Number(config.customPriceSpan) || 90 * safePpu) * mult);
    sheetTitle = `CUSTOM ${config.customSubdivisions || 8}ths`;
  }

  const tRep = clampRepeatCount(config.timeRepeat ?? 1);
  const pRep = clampRepeatCount(config.priceRepeat ?? 1);

  const colStart = anchor.anchorCol;
  const colEnd = colStart + timeCols * tRep;

  // Overall tiled vertical span (strictly >= ₹0; never stretches Square 1)
  let priceLow: number;
  let priceHigh: number;
  let effectivePRep = 0;
  if (anchor.direction === "UP") {
    priceLow = Math.max(0, anchor.anchorPrice);
    priceHigh = priceLow + priceSpan * pRep;
    effectivePRep = pRep;
  } else {
    priceHigh = Math.max(1e-6, anchor.anchorPrice);
    priceLow = Math.max(0, priceHigh - priceSpan * pRep);
    if (priceHigh - priceLow < 1e-6) {
      priceHigh = priceLow + priceSpan;
    }
    effectivePRep = Math.max(1, Math.min(pRep, Math.ceil((priceHigh - priceLow) / Math.max(1e-6, priceSpan))));
  }

  const pBL = worldToScreen(colStart * baseUnit, priceToWorldY(priceLow));
  const pTR = worldToScreen(colEnd * baseUnit, priceToWorldY(priceHigh));

  const rectLeft = pBL.x;
  const rectRight = pTR.x;
  const rectTop = pTR.y;
  const rectBottom = pBL.y;
  if (rectRight - rectLeft < 4 || rectBottom - rectTop < 4) return null;

  // Royal Blue (#1D4ED8) identity for Permanent N×N vs Cyan-Teal Circle360 vs Emerald General (P1-13)
  const primaryStroke =
    config.mode === "PERMANENT"
      ? "#1D4ED8"
      : config.mode === "GENERAL" && resolveGeneralSheetSpec(config.generalType).id === "CIRCLE360"
      ? "#0E7490"
      : "#047857";

  const repTag = tRep > 1 || pRep > 1 ? ` ${tRep}×${effectivePRep}` : "";

  const effPricePerUnit = Math.max(1e-6, priceSpan / Math.max(1, timeCols));
  const yUnitsTotal = Math.round(((priceHigh - priceLow) / effPricePerUnit) * 100) / 100;

  return {
    rectLeft,
    rectRight,
    rectTop,
    rectBottom,
    colStart,
    colEnd,
    priceLow,
    priceHigh,
    xUnitsTotal: timeCols * tRep,
    yUnitsTotal,
    primaryStroke,
    sheetTitle: `${sheetTitle}${repTag}`,
  };
}

/**
 * Renders the semi-transparent Gann Overlay Sheet strictly inside Quadrant I (+x >= 0, price >= 0),
 * behind candlesticks and individual custom angles so candles and wicks stay crisp.
 */
export function renderTransparentOverlaySheet(params: {
  ctx: CanvasRenderingContext2D;
  config: TransparentOverlayConfig;
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  tieredSeeds?: TieredSeed[];
  candles: CandleData[];
  timePerUnit?: string;
  baseUnit: number;
  pricePerUnit: number;
  q1ClipLeft: number;
  q1ClipTop: number;
  q1ClipWidth: number;
  q1ClipHeight: number;
  worldToScreen: (wx: number, wy: number) => Point2D;
  priceToWorldY: (price: number) => number;
}): void {
  const {
    ctx,
    config,
    lowestSeed,
    highestSeed,
    tieredSeeds,
    candles,
    timePerUnit = "1D",
    baseUnit,
    pricePerUnit,
    q1ClipLeft,
    q1ClipTop,
    q1ClipWidth,
    q1ClipHeight,
    worldToScreen,
    priceToWorldY,
  } = params;

  if (!config.enabled || q1ClipWidth <= 0 || q1ClipHeight <= 0) return;

  const anchor = resolveOverlayAnchor({ config, lowestSeed, highestSeed, tieredSeeds, candles, timePerUnit });
  if (!anchor) return;

  const safePpu = Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25.0;
  const opacity = clampOverlayOpacity(config.opacity);
  const mult = clampPriceMultiplier(config.priceMultiplier ?? 1);

  // Determine sheet dimensions strictly coupled to active ₹/sq scale, 1/8-inch baseUnit, and priceMultiplier
  let timeCols = 144;
  let priceSpan = 144 * safePpu * mult;
  let subdivisions: number = 8;
  let isCircle = false;

  if (config.mode === "GENERAL") {
    const spec = resolveGeneralSheetSpec(config.generalType);
    timeCols = spec.units;
    priceSpan = Math.max(1e-6, spec.units * safePpu * mult);
    subdivisions = 8;
    isCircle = spec.id === "CIRCLE360";
  } else if (config.mode === "PERMANENT") {
    const permN = Math.max(4, Math.min(500, Math.round(config.permanentSize || 19)));
    timeCols = permN;
    priceSpan = Math.max(1e-6, permN * safePpu * mult);
    subdivisions = permN <= 24 ? permN : 8;
  } else {
    timeCols = Math.max(4, Math.round(config.customTimeSpan || 90));
    priceSpan = Math.max(1e-6, (Number(config.customPriceSpan) || 90 * safePpu) * mult);
    subdivisions = config.customSubdivisions || 8;
  }

  const tRep = clampRepeatCount(config.timeRepeat ?? 1);
  const pRep = clampRepeatCount(config.priceRepeat ?? 1);

  // Build edge-to-edge tiled Time bands (East) and Price bands (North/South, strictly clamped >= ₹0)
  // Square 1 is NEVER stretched — every repeated tile uses the exact same ₹/sq and 1/8-inch base unit.
  // In DOWN mode, geomPriceLow preserves unclipped square height so Quadrant I clip cleanly cuts at ₹0 without squashing 45° geometry (P1-5).
  const timeBands: { txIdx: number; colStart: number; colEnd: number }[] = [];
  for (let tx = 0; tx < tRep; tx++) {
    const cStart = anchor.anchorCol + tx * timeCols;
    timeBands.push({ txIdx: tx, colStart: cStart, colEnd: cStart + timeCols });
  }

  const priceBands: { tyIdx: number; priceLow: number; geomPriceLow: number; priceHigh: number }[] = [];
  if (anchor.direction === "UP") {
    const baseLow = Math.max(0, anchor.anchorPrice);
    for (let ty = 0; ty < pRep; ty++) {
      const pLo = baseLow + ty * priceSpan;
      const pHi = pLo + priceSpan;
      priceBands.push({ tyIdx: ty, priceLow: pLo, geomPriceLow: pLo, priceHigh: pHi });
    }
  } else {
    const baseHigh = Math.max(1e-6, anchor.anchorPrice);
    for (let ty = 0; ty < pRep; ty++) {
      const pHi = baseHigh - ty * priceSpan;
      if (pHi <= 0) break;
      const geomLo = pHi - priceSpan;
      const pLo = Math.max(0, geomLo);
      if (pHi - pLo < 1e-6) break;
      priceBands.push({ tyIdx: ty, priceLow: pLo, geomPriceLow: geomLo, priceHigh: pHi });
    }
    if (priceBands.length === 0) {
      priceBands.push({ tyIdx: 0, priceLow: 0, geomPriceLow: 0, priceHigh: priceSpan });
    }
  }

  const overallColStart = timeBands[0].colStart;
  const overallColEnd = timeBands[timeBands.length - 1].colEnd;
  const overallPriceLow = Math.min(...priceBands.map((b) => b.priceLow));
  const overallPriceHigh = Math.max(...priceBands.map((b) => b.priceHigh));

  const outerBL = worldToScreen(overallColStart * baseUnit, priceToWorldY(overallPriceLow));
  const outerTR = worldToScreen(overallColEnd * baseUnit, priceToWorldY(overallPriceHigh));
  const outerLeft = outerBL.x;
  const outerRight = outerTR.x;
  const outerTop = outerTR.y;
  const outerBottom = outerBL.y;

  if (outerRight - outerLeft < 4 || outerBottom - outerTop < 4) return;
  const q1ClipRight = q1ClipLeft + q1ClipWidth;
  const q1ClipBottom = q1ClipTop + q1ClipHeight;
  if (
    outerRight < q1ClipLeft ||
    outerLeft > q1ClipRight ||
    outerBottom < q1ClipTop ||
    outerTop > q1ClipBottom
  ) {
    return;
  }

  // Top-right BaseUnitCornerReadout reserve zone check (P2-7)
  const inCornerHudZone = (x: number, y: number): boolean =>
    x >= q1ClipRight - 328 && y <= q1ClipTop + 84;
  const snapPx = (v: number): number => Math.round(v) + 0.5;

  // Proportional alpha tiers scaled cleanly with Opacity slider (15%-60%)
  // Tuned for ON-TOP cellophane rendering so candles & wicks remain crisp underneath
  const fillAlpha = opacity * 0.14;
  const frameAlpha = Math.min(0.92, opacity * 1.85);
  const halfAlpha = Math.min(0.90, opacity * 1.75);
  const thirdAlpha = Math.min(0.85, opacity * 1.55);
  const quarterAlpha = Math.min(0.80, opacity * 1.35);
  const eighthAlpha = Math.min(0.70, opacity * 1.08);
  const sixteenthAlpha = Math.min(0.50, opacity * 0.78);

  // Unified Architectural Drafting Palette — Royal Blue (#1D4ED8) for Permanent N×N, Cyan-Teal for Circle360, Emerald for General (P1-13)
  const outerBoxColor =
    config.mode === "PERMANENT"
      ? "#1D4ED8"
      : config.mode === "GENERAL" && isCircle
      ? "#0E7490"
      : "#047857";
  const horizColor = "#78350F";     // Deep Espresso Brown — Horizontal Price Divisions
  const horizFineColor = "#A16207"; // Warm Ochre-Brown — Fine 1/16th Horizontal Subdivisions
  const vertColor = "#1D4ED8";      // Vibrant Royal Blue — Vertical Time Divisions
  const thirdColor = "#0E7490";     // Deep Cyan-Teal — Rule of Thirds (1/3 & 2/3) on BOTH X & Y
  const diagColor = "#EA580C";      // Vibrant Burnt Orange — 1×1 (45°) Diagonals & Diamond
  const accentMid = "#DC2626";      // Bright Crimson Red — 50% (1/2) Grand Equilibrium Center
  const primaryStroke = outerBoxColor;

  ctx.save();
  // Clip strictly to Quadrant I plot region (never bleeds into negative X/Y or rulers)
  ctx.beginPath();
  ctx.rect(q1ClipLeft, q1ClipTop, q1ClipWidth, q1ClipHeight);
  ctx.clip();

  const isTiled = timeBands.length > 1 || priceBands.length > 1;
  // Hoist Circle360 √P angular levels once outside tile loop (P1-4)
  const hoistedSqrtLevels =
    config.mode === "GENERAL" && isCircle && config.circleSqrtLevels !== false
      ? computeCircle360SqrtLevels(anchor.anchorPrice, anchor.direction)
      : [];

  // Affine unclipped world-Y projection so DOWN-mode tiles & custom rays crossing ₹0 never squash 45° geometry (Gamma P0)
  const yZeroWorld = priceToWorldY(0);
  const refDeltaPrice = Math.max(1, safePpu);
  const worldYPerPrice = (priceToWorldY(refDeltaPrice) - yZeroWorld) / refDeltaPrice;
  const unclippedPriceToWorldY = (p: number): number =>
    p >= 0 ? priceToWorldY(p) : yZeroWorld + p * worldYPerPrice;

  // Render each identical edge-to-edge tile (tx, ty)
  for (const pBand of priceBands) {
    for (const tBand of timeBands) {
      const colStart = tBand.colStart;
      const colEnd = tBand.colEnd;
      const priceLow = pBand.geomPriceLow;
      const priceHigh = pBand.priceHigh;

      const pBL = worldToScreen(colStart * baseUnit, unclippedPriceToWorldY(priceLow));
      const pTR = worldToScreen(colEnd * baseUnit, unclippedPriceToWorldY(priceHigh));

      const rectLeft = pBL.x;
      const rectRight = pTR.x;
      const rectTop = pTR.y;
      const rectBottom = pBL.y;
      const rectW = rectRight - rectLeft;
      const rectH = rectBottom - rectTop;

      if (
        rectW < 2 ||
        rectH < 2 ||
        rectRight < q1ClipLeft ||
        rectLeft > q1ClipRight ||
        rectBottom < q1ClipTop ||
        rectTop > q1ClipBottom
      ) {
        continue;
      }

      // Tile-size LOD thresholds scaled with active subdivisions so Permanent 19×19–24×24 never smears (P1-10)
      const minSubCellPx = Math.min(rectW, rectH) / Math.max(1, subdivisions);
      const lodShowFineGrid = minSubCellPx >= 5;
      const lodShowSixteenths = rectW >= 80 && rectH >= 80;
      const lodShowEighthsAnd4x1 = rectW >= 40 && rectH >= 40;
      const lodShowThirdsAnd2x1 = rectW >= 24 && rectH >= 24;

      // 1. Translucent Cellophane / Vellum Sheet Fill
      ctx.globalAlpha = fillAlpha;
      ctx.fillStyle = primaryStroke;
      ctx.fillRect(rectLeft, rectTop, rectW, rectH);

      // 2. Optional 1/16th Fine Subdivisions — restricted to 8-division grids to prevent moiré on 9×9/10×10/12×12/19×19 (P2-8)
      if (config.showSixteenths && subdivisions === 8 && lodShowSixteenths) {
        ctx.globalAlpha = sixteenthAlpha;
        ctx.lineWidth = 0.7;
        ctx.setLineDash([1.5, 3]);
        // Horizontal 1/16ths (Warm Ochre-Brown)
        ctx.strokeStyle = horizFineColor;
        ctx.beginPath();
        for (let i = 1; i < 16; i += 2) {
          const py = Math.round(rectBottom - (i / 16) * rectH) + 0.5;
          ctx.moveTo(rectLeft, py);
          ctx.lineTo(rectRight, py);
        }
        ctx.stroke();
        // Vertical 1/16ths (Royal Blue)
        ctx.strokeStyle = vertColor;
        ctx.beginPath();
        for (let i = 1; i < 16; i += 2) {
          const px = Math.round(rectLeft + (i / 16) * rectW) + 0.5;
          ctx.moveTo(px, rectTop);
          ctx.lineTo(px, rectBottom);
        }
        ctx.stroke();
      }

      // 3. Batched Internal Horizontal Price Divisions (Deep Espresso Brown) + Explicit 1/4 & 3/4 + 50% Grand Center (Crimson Red)
      const visLeftEdge = Math.max(q1ClipLeft + 4, rectLeft + 4);
      const visTopEdge = Math.max(q1ClipTop + 22, rectTop + 6);

      if (lodShowFineGrid) {
        ctx.globalAlpha = eighthAlpha;
        ctx.strokeStyle = horizColor;
        ctx.lineWidth = 0.95;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        for (let i = 1; i < subdivisions; i++) {
          if (
            i * 2 === subdivisions ||
            (i * 4) % subdivisions === 0 ||
            (i * 3) % subdivisions === 0
          ) {
            continue;
          }
          const py = Math.round(rectBottom - (i / subdivisions) * rectH) + 0.5;
          ctx.moveTo(rectLeft, py);
          ctx.lineTo(rectRight, py);
        }
        ctx.stroke();
      }

      // Explicit 1/4 (25%) & 3/4 (75%) Horizontal Gann Quarter Lines unconditionally for all N (9×9, 10×10, 19×19 — P1-10)
      if (lodShowThirdsAnd2x1) {
        ctx.globalAlpha = quarterAlpha;
        ctx.strokeStyle = horizColor;
        ctx.lineWidth = 1.35;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        for (const qFrac of [0.25, 0.75]) {
          const py = Math.round(rectBottom - qFrac * rectH) + 0.5;
          ctx.moveTo(rectLeft, py);
          ctx.lineTo(rectRight, py);
        }
        ctx.stroke();
      }

      // 50% (4/8) Horizontal Grand Center (Crimson Red)
      {
        const midY = Math.round(rectBottom - 0.5 * rectH) + 0.5;
        ctx.globalAlpha = halfAlpha;
        ctx.strokeStyle = accentMid;
        ctx.lineWidth = 1.85;
        ctx.setLineDash([6, 3]);
        ctx.beginPath();
        ctx.moveTo(rectLeft, midY);
        ctx.lineTo(rectRight, midY);
        ctx.stroke();
      }

      // 4. Batched Internal Vertical Time-Cycle Divisions (Vibrant Royal Blue) + Explicit 1/4 & 3/4 + 50% Vertical Center (Crimson Red)
      if (lodShowFineGrid) {
        ctx.globalAlpha = eighthAlpha;
        ctx.strokeStyle = vertColor;
        ctx.lineWidth = 0.95;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        for (let i = 1; i < subdivisions; i++) {
          if (
            i * 2 === subdivisions ||
            (i * 4) % subdivisions === 0 ||
            (i * 3) % subdivisions === 0
          ) {
            continue;
          }
          const px = Math.round(rectLeft + (i / subdivisions) * rectW) + 0.5;
          ctx.moveTo(px, rectTop);
          ctx.lineTo(px, rectBottom);
        }
        ctx.stroke();
      }

      // Explicit 1/4 (25%) & 3/4 (75%) Vertical Gann Quarter Lines unconditionally for all N (P1-10)
      if (lodShowThirdsAnd2x1) {
        ctx.globalAlpha = quarterAlpha;
        ctx.strokeStyle = vertColor;
        ctx.lineWidth = 1.3;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        for (const qFrac of [0.25, 0.75]) {
          const px = Math.round(rectLeft + qFrac * rectW) + 0.5;
          ctx.moveTo(px, rectTop);
          ctx.lineTo(px, rectBottom);
        }
        ctx.stroke();
      }

      // 50% (4/8) Vertical Center (Crimson Red)
      {
        const midX = Math.round(rectLeft + 0.5 * rectW) + 0.5;
        ctx.globalAlpha = halfAlpha;
        ctx.strokeStyle = accentMid;
        ctx.lineWidth = 1.75;
        ctx.setLineDash([6, 3]);
        ctx.beginPath();
        ctx.moveTo(midX, rectTop);
        ctx.lineTo(midX, rectBottom);
        ctx.stroke();
      }

      // 5. Rule of Thirds (1/3 & 2/3 — BOTH Horizontal Price & Vertical Time) in Distinct Deep Cyan-Teal
      if (lodShowThirdsAnd2x1) {
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = thirdColor;
        ctx.lineWidth = 1.55;
        ctx.globalAlpha = thirdAlpha;
        ctx.beginPath();
        for (const thirdFrac of [1 / 3, 2 / 3]) {
          const py = Math.round(rectBottom - thirdFrac * rectH) + 0.5;
          ctx.moveTo(rectLeft, py);
          ctx.lineTo(rectRight, py);
          const px = Math.round(rectLeft + thirdFrac * rectW) + 0.5;
          ctx.moveTo(px, rectTop);
          ctx.lineTo(px, rectBottom);
        }
        ctx.stroke();
        for (const [thirdFrac, lbl] of [
          [1 / 3, "1/3"],
          [2 / 3, "2/3"],
        ] as const) {
          const py = Math.round(rectBottom - thirdFrac * rectH) + 0.5;
          const rawThirdPrice = priceLow + thirdFrac * (priceHigh - priceLow);
          if (rawThirdPrice >= -1e-6 && py >= q1ClipTop + 18 && py <= q1ClipBottom - 10 && rectH >= 90) {
            const thirdPrice = Math.max(0, Math.round(rawThirdPrice * 100) / 100);
            drawEdgeLabel(ctx, `${lbl} ₹${thirdPrice.toLocaleString("en-IN")}`, visLeftEdge, py, thirdColor, opacity, "left");
          }
          const px = Math.round(rectLeft + thirdFrac * rectW) + 0.5;
          if (px >= q1ClipLeft + 24 && px <= q1ClipRight - 24 && rectW >= 120 && !inCornerHudZone(px, visTopEdge + 12)) {
            drawEdgeLabel(ctx, `${lbl} T`, px, visTopEdge + 12, thirdColor, opacity, "center");
          }
        }
      }

      // 6. Internal Geometric Diagonals (1x1, 2x1, 1x2, 4x1, 1x4) / Circle of 360 / Custom Selectable Rays
      // Only push per-tile GPU clip in CUSTOM mode where arbitrary angle rays can overshoot the tile (P1-12)
      const needsTileClip = config.mode === "CUSTOM";
      if (needsTileClip) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(rectLeft, rectTop, rectW, rectH);
        ctx.clip();
      }

      if (config.mode === "GENERAL" && isCircle) {
        // Inscribed Circle of 360° + 50% Inner Ring + Diamond + Batched 30°/45° Radial Spokes
        const cx = rectLeft + rectW / 2;
        const cy = rectTop + rectH / 2;
        const rx = rectW / 2;
        const ry = rectH / 2;

        ctx.setLineDash([]);
        ctx.strokeStyle = "#0E7490";
        ctx.globalAlpha = frameAlpha;
        ctx.lineWidth = 1.65;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        if (lodShowThirdsAnd2x1) {
          // Inner 50% Concentric Harmonic Circle
          ctx.globalAlpha = quarterAlpha;
          ctx.lineWidth = 1.1;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx * 0.5, ry * 0.5, 0, 0, Math.PI * 2);
          ctx.stroke();

          // Inscribed Diamond (45° cardinal tangent points — Vibrant Burnt Orange)
          ctx.setLineDash([]);
          ctx.globalAlpha = quarterAlpha;
          ctx.strokeStyle = diagColor;
          ctx.lineWidth = 1.35;
          ctx.beginPath();
          ctx.moveTo(cx, rectTop);
          ctx.lineTo(rectRight, cy);
          ctx.lineTo(cx, rectBottom);
          ctx.lineTo(rectLeft, cy);
          ctx.closePath();
          ctx.stroke();

          // Batched Radial Spokes (exclude 0/90/180/270 so 50% Crimson Cross stays crisp — P1-4, P2-6)
          ctx.globalAlpha = eighthAlpha;
          ctx.lineWidth = 1.05;
          // 45°/135°/225°/315° Burnt Orange spokes
          ctx.strokeStyle = diagColor;
          ctx.beginPath();
          for (const deg of [45, 135, 225, 315]) {
            const rad = (deg * Math.PI) / 180;
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + Math.cos(rad) * rx, cy - Math.sin(rad) * ry);
          }
          ctx.stroke();
          // 30°/60°/120°/150°/210°/240°/300°/330° Deep Cyan-Teal spokes
          ctx.strokeStyle = thirdColor;
          ctx.beginPath();
          for (const deg of [30, 60, 120, 150, 210, 240, 300, 330]) {
            const rad = (deg * Math.PI) / 180;
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + Math.cos(rad) * rx, cy - Math.sin(rad) * ry);
          }
          ctx.stroke();
        }
      } else if (config.mode === "GENERAL" || config.mode === "PERMANENT") {
        // Classical Square of 52 / 90 / 144 / Custom SQ<N>: 1×1 cross, 2×1 & 1×2 fan, 4×1 & 1×4 fan, inscribed diamond
        const cx = rectLeft + rectW / 2;
        const cy = rectTop + rectH / 2;
        const qx = rectLeft + rectW * 0.25;
        const qyUp = rectBottom - rectH * 0.25;
        const qyDn = rectTop + rectH * 0.25;

        // 1×1 Cross Diagonals (Vibrant Burnt Orange — unified 45° angle color)
        ctx.setLineDash([]);
        ctx.globalAlpha = frameAlpha;
        ctx.strokeStyle = diagColor;
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.moveTo(rectLeft, rectBottom);
        ctx.lineTo(rectRight, rectTop);
        ctx.moveTo(rectLeft, rectTop);
        ctx.lineTo(rectRight, rectBottom);
        ctx.stroke();

        // 2×1 & 1×2 Fan Rays (Royal Blue)
        if (lodShowThirdsAnd2x1) {
          ctx.globalAlpha = quarterAlpha;
          ctx.strokeStyle = vertColor;
          ctx.lineWidth = 1.15;
          ctx.setLineDash([5, 3]);
          ctx.beginPath();
          ctx.moveTo(rectLeft, rectBottom);
          ctx.lineTo(cx, rectTop);
          ctx.moveTo(rectLeft, rectBottom);
          ctx.lineTo(rectRight, cy);
          ctx.moveTo(rectLeft, rectTop);
          ctx.lineTo(cx, rectBottom);
          ctx.moveTo(rectLeft, rectTop);
          ctx.lineTo(rectRight, cy);
          ctx.stroke();
        }

        // 4×1 & 1×4 Fan Rays (Warm Ochre-Brown — zero purple)
        if (lodShowEighthsAnd4x1) {
          ctx.globalAlpha = eighthAlpha;
          ctx.strokeStyle = horizFineColor;
          ctx.lineWidth = 1.0;
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.moveTo(rectLeft, rectBottom);
          ctx.lineTo(qx, rectTop);
          ctx.moveTo(rectLeft, rectBottom);
          ctx.lineTo(rectRight, qyUp);
          ctx.moveTo(rectLeft, rectTop);
          ctx.lineTo(qx, rectBottom);
          ctx.moveTo(rectLeft, rectTop);
          ctx.lineTo(rectRight, qyDn);
          ctx.stroke();
        }

        // Inscribed Harmonic Diamond (Vibrant Burnt Orange)
        if (lodShowThirdsAnd2x1) {
          ctx.setLineDash([]);
          ctx.globalAlpha = quarterAlpha;
          ctx.strokeStyle = diagColor;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(cx, rectTop);
          ctx.lineTo(rectRight, cy);
          ctx.lineTo(cx, rectBottom);
          ctx.lineTo(rectLeft, cy);
          ctx.closePath();
          ctx.stroke();
        }
      } else {
    // CUSTOM USER-DEFINED SHEET: Render user-selected angle rays (8*1..1*8) from origin corner
    const startCol = colStart;
    const startPrice = anchor.direction === "UP" ? priceLow : priceHigh;
    const sign = anchor.direction === "UP" ? 1 : -1;
    const startPt = worldToScreen(startCol * baseUnit, priceToWorldY(startPrice));

    ctx.setLineDash([]);
    for (const rayKey of config.customRays || []) {
      const spec = parseRatioSpec(rayKey);
      const slopePricePerCol = (spec.priceMult / spec.timeMult) * safePpu * mult * sign;
      const endCol = colEnd;
      const rawEndPrice = startPrice + slopePricePerCol * (endCol - startCol);
      const endPt = worldToScreen(endCol * baseUnit, unclippedPriceToWorldY(rawEndPrice));

      ctx.strokeStyle = getAngleColor(spec.key);
      ctx.globalAlpha = frameAlpha;
      ctx.lineWidth = spec.key === "1*1" ? 1.7 : 1.25;
      ctx.beginPath();
      ctx.moveTo(startPt.x, startPt.y);
      ctx.lineTo(endPt.x, endPt.y);
      ctx.stroke();
    }
  }
  if (needsTileClip) {
    ctx.restore();
  }

      // 7. Outer Square Box Frame + Subtle Tile Index Tag (scaled proportionally with Opacity slider — P2-8)
      ctx.save();
      ctx.setLineDash([]);
      ctx.strokeStyle = outerBoxColor;
      ctx.globalAlpha = Math.min(0.96, Math.max(0.32, opacity * 2.1));
      ctx.lineWidth = 2.5;
      const fx = Math.round(rectLeft) + 0.5;
      const fy = Math.round(rectTop) + 0.5;
      const fw = Math.round(rectRight) - Math.round(rectLeft);
      const fh = Math.round(rectBottom) - Math.round(rectTop);
      ctx.strokeRect(fx, fy, fw, fh);

      if (isTiled && rectW >= 72 && rectH >= 48) {
        const tileTag = `T${tBand.txIdx + 1}·P${pBand.tyIdx + 1}`;
        const tagX = Math.max(q1ClipLeft + 4, rectLeft + 5);
        const tagY = Math.max(q1ClipTop + 10, rectTop + 10);
        if (tagX + 36 <= rectRight && tagY + 8 <= rectBottom && !inCornerHudZone(tagX + 36, tagY)) {
          drawEdgeLabel(ctx, tileTag, tagX, tagY, outerBoxColor, Math.max(0.35, opacity), "left");
        }
      }
      ctx.restore();
    }
  }

  // 7b. Hoisted Circle of 360 √P Angular Price Levels — rendered once across overall overlay span (P1-4)
  if (hoistedSqrtLevels.length > 0) {
    const ovVisRightEdge = Math.min(q1ClipRight - 6, outerRight - 4);
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = thirdColor;
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = Math.min(0.90, opacity * 1.65);
    ctx.beginPath();
    const visibleSqrtPills: { label: string; y: number }[] = [];
    for (const lv of hoistedSqrtLevels) {
      if (lv.price < 0) continue;
      const lvY = worldToScreen(overallColStart * baseUnit, priceToWorldY(lv.price)).y;
      if (lvY < outerTop || lvY > outerBottom) continue;
      ctx.moveTo(Math.max(q1ClipLeft, outerLeft), lvY);
      ctx.lineTo(Math.min(q1ClipRight, outerRight), lvY);
      if (lvY >= q1ClipTop + 14 && lvY <= q1ClipBottom - 10) {
        visibleSqrtPills.push({ label: lv.label, y: lvY });
      }
    }
    ctx.stroke();
    let lastSqrtY = -Infinity;
    for (const pill of visibleSqrtPills) {
      if (Math.abs(pill.y - lastSqrtY) >= 14) {
        drawEdgeLabel(ctx, pill.label, ovVisRightEdge, pill.y, thirdColor, opacity, "right");
        lastSqrtY = pill.y;
      }
    }
    ctx.restore();
  }

  // 8. Combined Perimeter Rulers (All 8 Divisions: 0, 1/8, 2/8, 3/8, 4/8, 5/8, 6/8, 7/8, 1 per tile):
  //    - Outer Left (West) & Right (East): Division + Price Unit (₹, clamped >= ₹0)
  //    - Outer Top (North) & Bottom (South): Vertical Division + Calendar Date Unit (no T+ prefix)
  ctx.save();
  ctx.setLineDash([]);
  ctx.strokeStyle = primaryStroke;
  ctx.fillStyle = primaryStroke;
  ctx.globalAlpha = Math.min(0.92, opacity + 0.36);
  ctx.font = "bold 8px 'Courier New', Courier, monospace";

  const rulerSteps =
    config.mode === "PERMANENT" && subdivisions <= 24 ? subdivisions : 8;
  const divLabel = (idx: number): string =>
    idx === 0 ? "0" : idx === rulerSteps ? "1" : `${idx}/${rulerSteps}`;

  const snappedOuterLeft = snapPx(outerLeft);
  const snappedOuterRight = snapPx(outerRight);
  const snappedOuterTop = snapPx(outerTop);
  const snappedOuterBottom = snapPx(outerBottom);

  // 8a. Outer Left (West) & Right (East) Price (₹) + Unit/8th Rulers across every Price tile (batched ticks — P1-8, P1-11, P1-12, P2-9)
  const sortedPriceBands = [...priceBands].sort((a, b) => a.priceLow - b.priceLow);
  const showLeftEdge = outerLeft >= q1ClipLeft + 2 && outerLeft <= q1ClipRight - 4;
  const showRightEdge = outerRight >= q1ClipLeft + 4 && outerRight <= q1ClipRight - 2;
  if (showLeftEdge || showRightEdge) {
    ctx.lineWidth = 1.05;
    const normalYTicks: { y: number; len: number }[] = [];
    const halfYTicks: { y: number; len: number }[] = [];
    const pendingYLabels: { text: string; y: number; len: number; color: string }[] = [];
    let lastYLabel = Infinity;

    for (let bIdx = 0; bIdx < sortedPriceBands.length; bIdx++) {
      const pBand = sortedPriceBands[bIdx];
      // Use unclipped geomPriceLow so DOWN-mode tiles crossing ₹0 keep exact 50% & unit alignment (P1-8 + Gamma P0)
      const geomLow = pBand.geomPriceLow;
      const bBL = worldToScreen(overallColStart * baseUnit, unclippedPriceToWorldY(geomLow));
      const bTR = worldToScreen(overallColStart * baseUnit, unclippedPriceToWorldY(pBand.priceHigh));
      const bandBottom = bBL.y;
      const bandTop = bTR.y;
      const bandH = bandBottom - bandTop;
      const bandSpan = Math.max(0, pBand.priceHigh - geomLow);
      const startI = bIdx === 0 ? 0 : 1;

      for (let i = startI; i <= rulerSteps; i++) {
        const frac = i / rulerSteps;
        const rawRungPrice = geomLow + frac * bandSpan;
        if (rawRungPrice < -1e-6) continue; // Strictly Quadrant I (price >= ₹0)
        const ty = snapPx(bandBottom - frac * bandH);
        if (ty < q1ClipTop + 8 || ty > q1ClipBottom - 8) continue;

        const isHalf = i * 2 === rulerSteps;
        const isMajorTick = i === 0 || i === rulerSteps || isHalf || (i * 4) % rulerSteps === 0;
        const tickLen = isMajorTick ? 6 : 4;
        if (isHalf) halfYTicks.push({ y: ty, len: tickLen });
        else normalYTicks.push({ y: ty, len: tickLen });

        const allowForceHalf = isHalf && bandH >= 32;
        const allowForceEnd = (i === 0 && bIdx === 0) || (i === rulerSteps && bIdx === sortedPriceBands.length - 1);
        if (Math.abs(lastYLabel - ty) >= 14 && (Math.abs(lastYLabel - ty) >= 15 || allowForceHalf || allowForceEnd || bandH >= 64)) {
          const rungPrice = Math.max(0, Math.round(rawRungPrice));
          const priceLabel = `${divLabel(i)} ₹${rungPrice.toLocaleString("en-IN")}`;
          pendingYLabels.push({
            text: priceLabel,
            y: ty,
            len: tickLen,
            color: isHalf ? "#B91C1C" : primaryStroke,
          });
          lastYLabel = ty;
        }
      }
    }

    const strokeBatchedYTicks = (ticks: { y: number; len: number }[], strokeColor: string) => {
      if (ticks.length === 0) return;
      ctx.strokeStyle = strokeColor;
      ctx.beginPath();
      for (const tk of ticks) {
        if (showLeftEdge) {
          ctx.moveTo(snappedOuterLeft, tk.y);
          ctx.lineTo(snappedOuterLeft - tk.len, tk.y);
        }
        if (showRightEdge) {
          ctx.moveTo(snappedOuterRight, tk.y);
          ctx.lineTo(snappedOuterRight + tk.len, tk.y);
        }
      }
      ctx.stroke();
    };
    strokeBatchedYTicks(normalYTicks, primaryStroke);
    strokeBatchedYTicks(halfYTicks, "#B91C1C");

    for (const lbl of pendingYLabels) {
      const lblW = Math.ceil(ctx.measureText(lbl.text).width) + 10;
      if (showLeftEdge) {
        if (outerLeft - lbl.len - lblW >= q1ClipLeft) {
          drawEdgeLabel(ctx, lbl.text, outerLeft - lbl.len - 2, lbl.y, lbl.color, opacity, "right");
        } else {
          drawEdgeLabel(ctx, lbl.text, outerLeft + 4, lbl.y, lbl.color, opacity, "left");
        }
      }
      if (showRightEdge) {
        const rightLblX = outerRight + lbl.len + lblW <= q1ClipRight ? outerRight + lbl.len + 2 : outerRight - 4;
        const rightAlign: CanvasTextAlign = outerRight + lbl.len + lblW <= q1ClipRight ? "left" : "right";
        if (!inCornerHudZone(rightAlign === "left" ? rightLblX + lblW : rightLblX, lbl.y)) {
          drawEdgeLabel(ctx, lbl.text, rightLblX, lbl.y, lbl.color, opacity, rightAlign);
        }
      }
    }
  }

  // 8b. Outer Bottom (South) & Top (North) Vertical Calendar Date + Unit/8th Rulers (batched ticks & deferred date resolution — P1-11, P1-12, P2-9)
  const showBottomEdge = outerBottom >= q1ClipTop + 18 && outerBottom <= q1ClipBottom - 14;
  const showTopEdge = outerTop >= q1ClipTop + 16 && outerTop <= q1ClipBottom - 18;
  if (showBottomEdge || showTopEdge) {
    ctx.lineWidth = 1.05;
    const normalXTicks: { x: number; len: number }[] = [];
    const halfXTicks: { x: number; len: number }[] = [];
    const pendingXLabels: { text: string; x: number; len: number; color: string }[] = [];
    let lastXLabel = -Infinity;

    for (let tIdx = 0; tIdx < timeBands.length; tIdx++) {
      const tBand = timeBands[tIdx];
      const tBL = worldToScreen(tBand.colStart * baseUnit, priceToWorldY(overallPriceLow));
      const tBR = worldToScreen(tBand.colEnd * baseUnit, priceToWorldY(overallPriceLow));
      const bandLeft = tBL.x;
      const bandW = tBR.x - tBL.x;
      const startI = tIdx === 0 ? 0 : 1;

      for (let i = startI; i <= rulerSteps; i++) {
        const frac = i / rulerSteps;
        const tx = snapPx(bandLeft + frac * bandW);
        if (tx < q1ClipLeft + 18 || tx > q1ClipRight - 18) continue;

        const isHalf = i * 2 === rulerSteps;
        const isMajorTick = i === 0 || i === rulerSteps || isHalf || (i * 4) % rulerSteps === 0;
        const tickLen = isMajorTick ? 6 : 4;
        if (isHalf) halfXTicks.push({ x: tx, len: tickLen });
        else normalXTicks.push({ x: tx, len: tickLen });

        // Resolve calendar date ONLY when the label spacing gate passes (P1-12)
        const allowForceHalfX = isHalf && bandW >= 32;
        const allowForceEndX = (i === 0 && tIdx === 0) || (i === rulerSteps && tIdx === timeBands.length - 1);
        if (tx - lastXLabel >= 14 && (tx - lastXLabel >= 15 || allowForceHalfX || allowForceEndX || bandW >= 64)) {
          const colAtTick = Math.round(tBand.colStart + frac * timeCols);
          const isoDate = resolveDateForGridCol(candles, colAtTick, timePerUnit);
          const dayMonth = formatCompactDayMonth(isoDate);
          pendingXLabels.push({
            text: `${divLabel(i)} ${dayMonth}`,
            x: tx,
            len: tickLen,
            color: isHalf ? "#B91C1C" : primaryStroke,
          });
          lastXLabel = tx;
        }
      }
    }

    const strokeBatchedXTicks = (ticks: { x: number; len: number }[], strokeColor: string) => {
      if (ticks.length === 0) return;
      ctx.strokeStyle = strokeColor;
      ctx.beginPath();
      for (const tk of ticks) {
        if (showBottomEdge) {
          ctx.moveTo(tk.x, snappedOuterBottom);
          ctx.lineTo(tk.x, snappedOuterBottom + tk.len);
        }
        if (showTopEdge) {
          ctx.moveTo(tk.x, snappedOuterTop);
          ctx.lineTo(tk.x, snappedOuterTop - tk.len);
        }
      }
      ctx.stroke();
    };
    strokeBatchedXTicks(normalXTicks, primaryStroke);
    strokeBatchedXTicks(halfXTicks, "#B91C1C");

    for (const lbl of pendingXLabels) {
      if (showBottomEdge) {
        if (outerBottom + lbl.len + 54 <= q1ClipBottom) {
          drawVerticalEdgeLabel(ctx, lbl.text, lbl.x, outerBottom + lbl.len + 2, lbl.color, opacity, "below");
        } else {
          drawVerticalEdgeLabel(ctx, lbl.text, lbl.x, outerBottom - 4, lbl.color, opacity, "above");
        }
      }
      if (showTopEdge) {
        const topAnchorY = outerTop - lbl.len - 54 >= q1ClipTop ? outerTop - lbl.len - 2 : outerTop + 4;
        const topPos: "above" | "below" = outerTop - lbl.len - 54 >= q1ClipTop ? "above" : "below";
        if (!inCornerHudZone(lbl.x, topAnchorY)) {
          drawVerticalEdgeLabel(ctx, lbl.text, lbl.x, topAnchorY, lbl.color, opacity, topPos);
        }
      }
    }
  }

  // Local Origin (0,0) Anchor Dot at SW corner (UP mode) or NW corner (DOWN mode) (P2-7)
  const originDotY = anchor.direction === "UP" ? outerBottom : outerTop;
  if (
    outerLeft >= q1ClipLeft &&
    outerLeft <= q1ClipRight &&
    originDotY >= q1ClipTop &&
    originDotY <= q1ClipBottom
  ) {
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = primaryStroke;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(outerLeft, originDotY, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // 8c. FIXED PERIMETER COMPASS LABELS (North, South, East, West & NW, NE, SE, SW)
  // Rigidly anchored around the combined tiled perimeter, 1/8 inch (12px) outside its corner/scale bands
  const gapEighth = Math.max(12, Math.round(baseUnit));
  const ovMidX = Math.round((outerLeft + outerRight) / 2);
  const ovMidY = Math.round((outerTop + outerBottom) / 2);

  const inClip = (x: number, y: number, padX = 16, padY = 10) =>
    x >= q1ClipLeft + padX &&
    x <= q1ClipRight - padX &&
    y >= q1ClipTop + padY &&
    y <= q1ClipBottom - padY;

  const compassAlpha = Math.min(0.85, Math.max(0.25, opacity * 1.15));

  const northY = outerTop - 56 - gapEighth;
  const southY = outerBottom + 56 + gapEighth;
  const westX = outerLeft - 68 - gapEighth;
  const eastX = outerRight + 68 + gapEighth;

  if (inClip(ovMidX, northY, 32, 8) && !inCornerHudZone(ovMidX, northY)) {
    drawEdgeLabel(ctx, "▲ NORTH", ovMidX, northY, primaryStroke, compassAlpha, "center");
  }
  if (inClip(ovMidX, southY, 32, 8)) {
    drawEdgeLabel(ctx, "▼ SOUTH", ovMidX, southY, primaryStroke, compassAlpha, "center");
  }
  if (inClip(westX, ovMidY, 44, 8)) {
    drawEdgeLabel(ctx, "◄ WEST", westX, ovMidY, primaryStroke, compassAlpha, "right");
  }
  if (inClip(eastX, ovMidY, 44, 8) && !inCornerHudZone(eastX, ovMidY)) {
    drawEdgeLabel(ctx, "EAST ►", eastX, ovMidY, primaryStroke, compassAlpha, "left");
  }

  const cornerYOffset = gapEighth + 6;
  if (inClip(outerLeft - gapEighth, outerTop - cornerYOffset, 28, 8) && !inCornerHudZone(outerLeft - gapEighth, outerTop - cornerYOffset)) {
    drawEdgeLabel(ctx, "NW", outerLeft - gapEighth, outerTop - cornerYOffset, "#4338CA", compassAlpha, "right");
  }
  if (inClip(outerRight + gapEighth, outerTop - cornerYOffset, 28, 8) && !inCornerHudZone(outerRight + gapEighth, outerTop - cornerYOffset)) {
    drawEdgeLabel(ctx, "NE", outerRight + gapEighth, outerTop - cornerYOffset, "#4338CA", compassAlpha, "left");
  }
  if (inClip(outerLeft - gapEighth, outerBottom + cornerYOffset, 28, 8)) {
    drawEdgeLabel(ctx, "SW", outerLeft - gapEighth, outerBottom + cornerYOffset, "#4338CA", compassAlpha, "right");
  }
  if (inClip(outerRight + gapEighth, outerBottom + cornerYOffset, 28, 8)) {
    drawEdgeLabel(ctx, "SE", outerRight + gapEighth, outerBottom + cornerYOffset, "#4338CA", compassAlpha, "left");
  }

  ctx.restore();
}
