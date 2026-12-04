import { CandleData, ManualSeedPoint, Point2D } from "../../types/gann";
import { parseRatioSpec, getAngleColor } from "../custom-angles";
import { resolveDateForGridCol, formatCompactDayMonth } from "../time-cycles";

export type OverlaySheetMode = "GENERAL" | "PERMANENT" | "CUSTOM";
export type GeneralSheetType = "SQ52" | "SQ90" | "SQ144" | "CIRCLE360";
export type OverlaySubdivision = 8 | 12 | 16;
export type OverlayAnchorSource = "AUTO_SEED" | "LOWEST_SEED" | "HIGHEST_SEED";
export type OverlayDirection = "UP" | "DOWN";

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
  priceMultiplier: number;    // 0.1x, 0.25x, 0.5x, 1x, 2x, 5x, 10x, or custom (> 0)
  showSixteenths: boolean;    // Optional 1/16th fine subdivisions toggle
  circleSqrtLevels: boolean;  // Optional √P angular price steps (45°/90°/180°/360°) for Circle 360
  anchorSource: OverlayAnchorSource;
  direction: OverlayDirection;
  customPriceSpan: number;    // ΔP in ₹
  customTimeSpan: number;     // ΔT in grid columns/bars
  customSubdivisions: OverlaySubdivision;
  customRays: string[];
}

export const OVERLAY_PRICE_MULTIPLIERS = [0.1, 0.25, 0.5, 1, 2, 5, 10];

export const GENERAL_SHEET_SPECS: Record<
  GeneralSheetType,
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
  candles: CandleData[];
}): { anchorCol: number; anchorPrice: number; direction: OverlayDirection; anchorLabel: string } | null {
  const { config, lowestSeed, highestSeed, candles } = params;

  if (config.anchorSource === "LOWEST_SEED" && lowestSeed) {
    return {
      anchorCol: Math.max(0, lowestSeed.gridCol),
      anchorPrice: Math.max(0, lowestSeed.price),
      direction: config.direction,
      anchorLabel: `Low Seed (${lowestSeed.date})`,
    };
  }

  if (config.anchorSource === "HIGHEST_SEED" && highestSeed) {
    return {
      anchorCol: Math.max(0, highestSeed.gridCol),
      anchorPrice: Math.max(0, highestSeed.price),
      direction: config.direction,
      anchorLabel: `High Seed (${highestSeed.date})`,
    };
  }

  // AUTO_SEED: prefer user's manual Lowest Seed, then Highest Seed, then read-only visible low fallback
  if (lowestSeed) {
    return {
      anchorCol: Math.max(0, lowestSeed.gridCol),
      anchorPrice: Math.max(0, lowestSeed.price),
      direction: config.direction,
      anchorLabel: `Low Seed (${lowestSeed.date})`,
    };
  }

  if (highestSeed) {
    return {
      anchorCol: Math.max(0, highestSeed.gridCol),
      anchorPrice: Math.max(0, highestSeed.price),
      direction: config.direction,
      anchorLabel: `High Seed (${highestSeed.date})`,
    };
  }

  if (!candles || candles.length === 0) return null;

  // Read-only fallback to lowest candle in recent 180-bar window (never writes to manual seeds)
  const startIdx = Math.max(0, candles.length - 180);
  let best = candles[startIdx];
  for (let i = startIdx + 1; i < candles.length; i++) {
    if (candles[i].low > 0 && (best.low <= 0 || candles[i].low < best.low)) {
      best = candles[i];
    }
  }
  return {
    anchorCol: Math.max(0, best.gridCol),
    anchorPrice: Math.max(0, best.low),
    direction: config.direction,
    anchorLabel: `Swing Low (${best.timestamp.slice(0, 10)})`,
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
  const tw = ctx.measureText(text).width + 6;
  const th = 12;
  const bx = align === "right" ? x - tw : align === "center" ? x - tw / 2 : x;
  const by = y - th / 2;

  ctx.globalAlpha = Math.min(0.95, alpha + 0.30);
  ctx.fillStyle = "rgba(250, 249, 245, 0.90)";
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.85;
  ctx.fillRect(bx, by, tw, th);
  ctx.strokeRect(bx, by, tw, th);

  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, bx + tw / 2, y + 0.5);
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
  candles: CandleData[];
  baseUnit: number;
  pricePerUnit: number;
  worldToScreen: (wx: number, wy: number) => Point2D;
  priceToWorldY: (price: number) => number;
}): OverlayScreenBounds | null {
  const {
    config,
    lowestSeed,
    highestSeed,
    candles,
    baseUnit,
    pricePerUnit,
    worldToScreen,
    priceToWorldY,
  } = params;

  if (!config.enabled) return null;
  const anchor = resolveOverlayAnchor({ config, lowestSeed, highestSeed, candles });
  if (!anchor) return null;

  const safePpu = Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25.0;
  const mult = clampPriceMultiplier(config.priceMultiplier ?? 1);

  let timeCols = 144;
  let priceSpan = 144 * safePpu * mult;
  let sheetTitle = "SQ 144";
  let isCircle = false;

  if (config.mode === "GENERAL") {
    const spec = GENERAL_SHEET_SPECS[config.generalType] || GENERAL_SHEET_SPECS.SQ144;
    timeCols = spec.units;
    priceSpan = Math.max(safePpu * 2, spec.units * safePpu * mult);
    sheetTitle = spec.shortLabel.toUpperCase();
    isCircle = config.generalType === "CIRCLE360";
  } else if (config.mode === "PERMANENT") {
    const permN = Math.max(4, Math.min(500, Math.round(config.permanentSize || 19)));
    timeCols = permN;
    priceSpan = Math.max(safePpu * 2, permN * safePpu * mult);
    sheetTitle = `PERM ${permN}×${permN}`;
  } else {
    timeCols = Math.max(4, Math.round(config.customTimeSpan || 90));
    priceSpan = Math.max(safePpu * 2, (Number(config.customPriceSpan) || 90 * safePpu) * mult);
    sheetTitle = `CUSTOM ${config.customSubdivisions || 8}ths`;
  }

  const colStart = anchor.anchorCol;
  const colEnd = colStart + timeCols;

  let priceLow: number;
  let priceHigh: number;
  if (anchor.direction === "UP") {
    priceLow = Math.max(0, anchor.anchorPrice);
    priceHigh = Math.max(priceLow + safePpu * 2, anchor.anchorPrice + priceSpan);
  } else {
    priceHigh = Math.max(safePpu * 2, anchor.anchorPrice);
    priceLow = Math.max(0, priceHigh - priceSpan);
    if (priceHigh - priceLow < safePpu * 2) {
      priceHigh = priceLow + safePpu * 2;
    }
  }

  const pBL = worldToScreen(colStart * baseUnit, priceToWorldY(priceLow));
  const pTR = worldToScreen(colEnd * baseUnit, priceToWorldY(priceHigh));

  const rectLeft = pBL.x;
  const rectRight = pTR.x;
  const rectTop = pTR.y;
  const rectBottom = pBL.y;
  if (rectRight - rectLeft < 4 || rectBottom - rectTop < 4) return null;

  const primaryStroke = isCircle
    ? "#0E7490"
    : config.mode === "PERMANENT"
    ? "#1D4ED8"
    : config.mode === "CUSTOM"
    ? "#4338CA"
    : "#0F766E";

  return {
    rectLeft,
    rectRight,
    rectTop,
    rectBottom,
    colStart,
    colEnd,
    priceLow,
    priceHigh,
    xUnitsTotal: timeCols,
    yUnitsTotal: timeCols,
    primaryStroke,
    sheetTitle,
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

  const anchor = resolveOverlayAnchor({ config, lowestSeed, highestSeed, candles });
  if (!anchor) return;

  const safePpu = Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25.0;
  const opacity = clampOverlayOpacity(config.opacity);
  const mult = clampPriceMultiplier(config.priceMultiplier ?? 1);

  // Determine sheet dimensions strictly coupled to active ₹/sq scale, 1/8-inch baseUnit, and priceMultiplier
  let timeCols = 144;
  let priceSpan = 144 * safePpu * mult;
  let subdivisions: number = 8;
  let sheetTitle = "SQ 144";
  let unitBadge = "144";
  let isCircle = false;

  if (config.mode === "GENERAL") {
    const spec = GENERAL_SHEET_SPECS[config.generalType] || GENERAL_SHEET_SPECS.SQ144;
    timeCols = spec.units;
    priceSpan = Math.max(safePpu * 2, spec.units * safePpu * mult);
    subdivisions = 8;
    sheetTitle = spec.shortLabel.toUpperCase();
    unitBadge = String(spec.units);
    isCircle = config.generalType === "CIRCLE360";
  } else if (config.mode === "PERMANENT") {
    const permN = Math.max(4, Math.min(500, Math.round(config.permanentSize || 19)));
    timeCols = permN;
    priceSpan = Math.max(safePpu * 2, permN * safePpu * mult);
    subdivisions = permN <= 24 ? permN : 8;
    sheetTitle = `PERM ${permN}×${permN} (${permN * permN})`;
    unitBadge = String(permN * permN);
  } else {
    timeCols = Math.max(4, Math.round(config.customTimeSpan || 90));
    priceSpan = Math.max(safePpu * 2, (Number(config.customPriceSpan) || 90 * safePpu) * mult);
    subdivisions = config.customSubdivisions || 8;
    sheetTitle = `CUSTOM ${subdivisions}ths`;
    unitBadge = `${timeCols}T`;
  }

  const colStart = anchor.anchorCol;
  const colEnd = colStart + timeCols;

  // Enforce strict non-negative price floor (>= 0) without collapsing box to zero
  let priceLow: number;
  let priceHigh: number;
  if (anchor.direction === "UP") {
    priceLow = Math.max(0, anchor.anchorPrice);
    priceHigh = Math.max(priceLow + safePpu * 2, anchor.anchorPrice + priceSpan);
  } else {
    priceHigh = Math.max(safePpu * 2, anchor.anchorPrice);
    priceLow = Math.max(0, priceHigh - priceSpan);
    if (priceHigh - priceLow < safePpu * 2) {
      priceHigh = priceLow + safePpu * 2;
    }
  }

  const pBL = worldToScreen(colStart * baseUnit, priceToWorldY(priceLow));
  const pTR = worldToScreen(colEnd * baseUnit, priceToWorldY(priceHigh));

  const rectLeft = pBL.x;
  const rectRight = pTR.x;
  const rectTop = pTR.y;
  const rectBottom = pBL.y;
  const rectW = rectRight - rectLeft;
  const rectH = rectBottom - rectTop;

  if (rectW < 4 || rectH < 4) return;
  // Frustum cull only if completely outside the Quadrant I viewport
  const q1ClipRight = q1ClipLeft + q1ClipWidth;
  const q1ClipBottom = q1ClipTop + q1ClipHeight;
  if (
    rectRight < q1ClipLeft ||
    rectLeft > q1ClipRight ||
    rectBottom < q1ClipTop ||
    rectTop > q1ClipBottom
  ) {
    return;
  }

  // Proportional alpha tiers scaled cleanly with Opacity slider (15%-60%)
  // Tuned for ON-TOP cellophane rendering so candles & wicks remain crisp underneath
  const fillAlpha = opacity * 0.14;
  const frameAlpha = Math.min(0.92, opacity * 1.85);
  const halfAlpha = Math.min(0.90, opacity * 1.75);
  const thirdAlpha = Math.min(0.85, opacity * 1.55);
  const quarterAlpha = Math.min(0.80, opacity * 1.35);
  const eighthAlpha = Math.min(0.70, opacity * 1.08);
  const sixteenthAlpha = Math.min(0.50, opacity * 0.78);

  const primaryStroke = isCircle
    ? "#0E7490"
    : config.mode === "PERMANENT"
    ? "#1D4ED8"
    : config.mode === "CUSTOM"
    ? "#4338CA"
    : "#0F766E";

  ctx.save();
  // Clip strictly to Quadrant I plot region (never bleeds into negative X/Y or rulers)
  ctx.beginPath();
  ctx.rect(q1ClipLeft, q1ClipTop, q1ClipWidth, q1ClipHeight);
  ctx.clip();

  // 1. Translucent Cellophane / Vellum Sheet Fill
  ctx.globalAlpha = fillAlpha;
  ctx.fillStyle = primaryStroke;
  ctx.fillRect(rectLeft, rectTop, rectW, rectH);

  // 2. Optional 1/16th Fine Subdivisions (when toggled ON and not already in 16ths Custom mode)
  if (config.showSixteenths && subdivisions !== 16) {
    ctx.strokeStyle = primaryStroke;
    ctx.globalAlpha = sixteenthAlpha;
    ctx.lineWidth = 0.65;
    ctx.setLineDash([1.5, 3]);
    ctx.beginPath();
    for (let i = 1; i < 16; i += 2) {
      const frac = i / 16;
      const py = rectBottom - frac * rectH;
      const px = rectLeft + frac * rectW;
      ctx.moveTo(rectLeft, py);
      ctx.lineTo(rectRight, py);
      ctx.moveTo(px, rectTop);
      ctx.lineTo(px, rectBottom);
    }
    ctx.stroke();
  }

  // 3. Internal Horizontal Price Divisions (8ths / 12ths / 16ths) + 50% (1/2) Grand Center
  const visRightEdge = Math.min(q1ClipRight - 6, rectRight - 4);
  const visLeftEdge = Math.max(q1ClipLeft + 4, rectLeft + 4);
  const visTopEdge = Math.max(q1ClipTop + 22, rectTop + 6);
  const visBottomEdge = Math.min(q1ClipBottom - 10, rectBottom - 8);

  for (let i = 1; i < subdivisions; i++) {
    const frac = i / subdivisions;
    const py = rectBottom - frac * rectH;
    const isMid = i * 2 === subdivisions;
    const isQuarter = (i * 4) % subdivisions === 0;

    ctx.beginPath();
    ctx.moveTo(rectLeft, py);
    ctx.lineTo(rectRight, py);

    if (isMid) {
      ctx.globalAlpha = halfAlpha;
      ctx.strokeStyle = "#B91C1C"; // Classic Gann 50% Grand Center
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 3]);
    } else if (isQuarter) {
      ctx.globalAlpha = quarterAlpha;
      ctx.strokeStyle = primaryStroke;
      ctx.lineWidth = 1.15;
      ctx.setLineDash([4, 3]);
    } else {
      ctx.globalAlpha = eighthAlpha;
      ctx.strokeStyle = primaryStroke;
      ctx.lineWidth = 0.85;
      ctx.setLineDash([2, 3]);
    }
    ctx.stroke();

    // Crisp horizontal edge labels with adapted ₹ price (visible when box is tall enough)
    const levelPrice = Math.max(0, Math.round((priceLow + frac * (priceHigh - priceLow)) * 100) / 100);
    if (py >= q1ClipTop + 18 && py <= q1ClipBottom - 10 && rectH >= 90) {
      if (isMid) {
        drawEdgeLabel(ctx, `1/2 (50%) ₹${levelPrice.toLocaleString("en-IN")}`, visRightEdge, py, "#B91C1C", opacity, "right");
      } else if (isQuarter && rectH >= 140) {
        const qNum = Math.round((i * 4) / subdivisions);
        drawEdgeLabel(ctx, `${qNum}/4 ₹${levelPrice.toLocaleString("en-IN")}`, visRightEdge, py, primaryStroke, opacity, "right");
      } else if (subdivisions === 8 && rectH >= 240) {
        drawEdgeLabel(ctx, `${i}/8`, visRightEdge, py, primaryStroke, opacity, "right");
      }
    }
  }

  // 4. Internal Vertical Time-Cycle Divisions (8ths / 12ths / 16ths) + 50% (1/2) Vertical Center
  for (let i = 1; i < subdivisions; i++) {
    const frac = i / subdivisions;
    const px = rectLeft + frac * rectW;
    const isMid = i * 2 === subdivisions;
    const isQuarter = (i * 4) % subdivisions === 0;

    ctx.beginPath();
    ctx.moveTo(px, rectTop);
    ctx.lineTo(px, rectBottom);

    if (isMid) {
      ctx.globalAlpha = halfAlpha;
      ctx.strokeStyle = "#B91C1C";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 3]);
    } else if (isQuarter) {
      ctx.globalAlpha = quarterAlpha;
      ctx.strokeStyle = primaryStroke;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 3]);
    } else {
      ctx.globalAlpha = eighthAlpha;
      ctx.strokeStyle = primaryStroke;
      ctx.lineWidth = 0.85;
      ctx.setLineDash([2, 3]);
    }
    ctx.stroke();

    if (px >= q1ClipLeft + 24 && px <= q1ClipRight - 24 && rectW >= 120) {
      if (isMid) {
        drawEdgeLabel(ctx, "1/2 T", px, visBottomEdge, "#B91C1C", opacity, "center");
      } else if (isQuarter && rectW >= 220) {
        const qNum = Math.round((i * 4) / subdivisions);
        drawEdgeLabel(ctx, `${qNum}/4 T`, px, visBottomEdge, primaryStroke, opacity, "center");
      }
    }
  }

  // 5. Rule of Thirds (1/3 & 2/3 — BOTH Horizontal Price & Vertical Time) in Distinct Amber Accent
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = "#D97706";
  ctx.lineWidth = 1.25;
  ctx.globalAlpha = thirdAlpha;
  for (const [thirdFrac, lbl] of [
    [1 / 3, "1/3"],
    [2 / 3, "2/3"],
  ] as const) {
    // Horizontal Third (Price) with exact adapted ₹ level
    const py = rectBottom - thirdFrac * rectH;
    const thirdPrice = Math.max(0, Math.round((priceLow + thirdFrac * (priceHigh - priceLow)) * 100) / 100);
    ctx.beginPath();
    ctx.moveTo(rectLeft, py);
    ctx.lineTo(rectRight, py);
    ctx.stroke();
    if (py >= q1ClipTop + 18 && py <= q1ClipBottom - 10 && rectH >= 90) {
      drawEdgeLabel(ctx, `${lbl} ₹${thirdPrice.toLocaleString("en-IN")}`, visLeftEdge, py, "#D97706", opacity, "left");
    }

    // Vertical Third (Time)
    const px = rectLeft + thirdFrac * rectW;
    ctx.beginPath();
    ctx.moveTo(px, rectTop);
    ctx.lineTo(px, rectBottom);
    ctx.stroke();
    if (px >= q1ClipLeft + 24 && px <= q1ClipRight - 24 && rectW >= 120) {
      drawEdgeLabel(ctx, `${lbl} T`, px, visTopEdge + 12, "#D97706", opacity, "center");
    }
  }

  // 6. Internal Geometric Diagonals (1x1, 2x1, 1x2, 4x1, 1x4) / Circle of 360 / Custom Selectable Rays
  ctx.save();
  ctx.beginPath();
  ctx.rect(rectLeft, rectTop, rectW, rectH);
  ctx.clip();

  if (config.mode === "GENERAL" && isCircle) {
    // Inscribed Circle of 360° + 50% Inner Ring + Diamond + 30°/45° Radial Spokes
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

    // Inner 50% Concentric Harmonic Circle
    ctx.globalAlpha = quarterAlpha;
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.5, ry * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Inscribed Diamond (45° cardinal tangent points)
    ctx.setLineDash([]);
    ctx.globalAlpha = quarterAlpha;
    ctx.strokeStyle = "#B45309";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx, rectTop);
    ctx.lineTo(rectRight, cy);
    ctx.lineTo(cx, rectBottom);
    ctx.lineTo(rectLeft, cy);
    ctx.closePath();
    ctx.stroke();

    // Radial spokes every 30° & 45°
    const degList = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330];
    ctx.strokeStyle = "#0E7490";
    ctx.globalAlpha = eighthAlpha;
    ctx.lineWidth = 0.95;
    for (const deg of degList) {
      const rad = (deg * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(rad) * rx, cy - Math.sin(rad) * ry);
      ctx.stroke();
    }

    // Optional Square-Root (√P) Angular Price Levels (45°=0.25, 90°=0.50, 180°=1.00, 360°=2.00)
    if (config.circleSqrtLevels !== false) {
      const sqrtLevels = computeCircle360SqrtLevels(anchor.anchorPrice, anchor.direction);
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = "#4338CA";
      ctx.lineWidth = 1.15;
      ctx.globalAlpha = Math.min(0.90, opacity * 1.65);
      for (const lv of sqrtLevels) {
        if (lv.price < 0) continue;
        const lvY = worldToScreen(colStart * baseUnit, priceToWorldY(lv.price)).y;
        if (lvY < rectTop || lvY > rectBottom) continue;
        ctx.beginPath();
        ctx.moveTo(rectLeft, lvY);
        ctx.lineTo(rectRight, lvY);
        ctx.stroke();
        if (lvY >= q1ClipTop + 14 && lvY <= q1ClipBottom - 10) {
          drawEdgeLabel(ctx, lv.label, visRightEdge, lvY, "#4338CA", opacity, "right");
        }
      }
    }
  } else if (config.mode === "GENERAL" || config.mode === "PERMANENT") {
    // Classical Square of 52 / 90 / 144: 1×1 cross, 2×1 & 1×2 fan, 4×1 & 1×4 fan, inscribed diamond
    const cx = rectLeft + rectW / 2;
    const cy = rectTop + rectH / 2;
    const qx = rectLeft + rectW * 0.25;
    const qyUp = rectBottom - rectH * 0.25;
    const qyDn = rectTop + rectH * 0.25;

    // 1×1 Cross Diagonals
    ctx.setLineDash([]);
    ctx.globalAlpha = frameAlpha;
    ctx.strokeStyle = "#0F766E";
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    ctx.moveTo(rectLeft, rectBottom);
    ctx.lineTo(rectRight, rectTop);
    ctx.moveTo(rectLeft, rectTop);
    ctx.lineTo(rectRight, rectBottom);
    ctx.stroke();

    // 2×1 & 1×2 Fan Rays (Blue)
    ctx.globalAlpha = quarterAlpha;
    ctx.strokeStyle = "#1D4ED8";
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

    // 4×1 & 1×4 Fan Rays (Violet)
    ctx.globalAlpha = eighthAlpha;
    ctx.strokeStyle = "#7C3AED";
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

    // Inscribed Harmonic Diamond
    ctx.setLineDash([]);
    ctx.globalAlpha = quarterAlpha;
    ctx.strokeStyle = "#B45309";
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(cx, rectTop);
    ctx.lineTo(rectRight, cy);
    ctx.lineTo(cx, rectBottom);
    ctx.lineTo(rectLeft, cy);
    ctx.closePath();
    ctx.stroke();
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
      const endPt = worldToScreen(endCol * baseUnit, priceToWorldY(rawEndPrice));

      ctx.strokeStyle = getAngleColor(spec.key);
      ctx.globalAlpha = frameAlpha;
      ctx.lineWidth = spec.key === "1*1" ? 1.7 : 1.25;
      ctx.beginPath();
      ctx.moveTo(startPt.x, startPt.y);
      ctx.lineTo(endPt.x, endPt.y);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 8. Overlay's Own Local (x, y) Axis Rulers:
  //    - Price (₹) on BOTH Left (West) and Right (East) edges (>= ₹0)
  //    - Calendar Day + T+no on BOTH Top (North) and Bottom (South) edges (padded above 32px bottom ruler)
  ctx.save();
  ctx.setLineDash([]);
  ctx.strokeStyle = primaryStroke;
  ctx.fillStyle = primaryStroke;
  ctx.globalAlpha = Math.min(0.92, opacity + 0.36);
  ctx.font = "bold 8px 'Courier New', Courier, monospace";

  const yUnitsTotal = timeCols;
  const xUnitsTotal = timeCols;
  const axisTickSteps = subdivisions <= 19 ? subdivisions : 8;
  const totalPriceSpan = Math.max(0, priceHigh - priceLow);

  // 8a. Left (West) & Right (East) Price (₹) Rulers
  const showLeftEdge = rectLeft >= q1ClipLeft + 2 && rectLeft <= q1ClipRight - 4;
  const showRightEdge = rectRight >= q1ClipLeft + 4 && rectRight <= q1ClipRight - 2;
  if (showLeftEdge || showRightEdge) {
    ctx.lineWidth = 1.05;
    let lastYLabel = Infinity;
    for (let i = 0; i <= axisTickSteps; i++) {
      const frac = i / axisTickSteps;
      const ty = rectBottom - frac * rectH;
      if (ty < q1ClipTop + 8 || ty > q1ClipBottom - 8) continue;

      const isMajorTick = i === 0 || i === axisTickSteps || i * 2 === axisTickSteps;
      const tickLen = isMajorTick ? 6 : 4;
      const rungPrice = Math.max(0, Math.round(priceLow + frac * totalPriceSpan));
      const priceLabel = `₹${rungPrice.toLocaleString("en-IN")}`;

      if (showLeftEdge) {
        ctx.beginPath();
        ctx.moveTo(rectLeft, ty);
        ctx.lineTo(rectLeft - tickLen, ty);
        ctx.stroke();
      }
      if (showRightEdge) {
        ctx.beginPath();
        ctx.moveTo(rectRight, ty);
        ctx.lineTo(rectRight + tickLen, ty);
        ctx.stroke();
      }

      if (Math.abs(lastYLabel - ty) >= 22 || i === 0 || i === axisTickSteps) {
        if (showLeftEdge && rectLeft - tickLen - 44 >= q1ClipLeft) {
          drawEdgeLabel(ctx, priceLabel, rectLeft - tickLen - 2, ty, primaryStroke, opacity, "right");
        }
        if (showRightEdge && rectRight + tickLen + 44 <= q1ClipRight) {
          drawEdgeLabel(ctx, priceLabel, rectRight + tickLen + 2, ty, primaryStroke, opacity, "left");
        }
        lastYLabel = ty;
      }
    }
  }

  // 8b. Bottom (South) & Top (North) Calendar Day + T+no Rulers
  const showBottomEdge = rectBottom >= q1ClipTop + 18 && rectBottom <= q1ClipBottom - 14;
  const showTopEdge = rectTop >= q1ClipTop + 16 && rectTop <= q1ClipBottom - 18;
  if (showBottomEdge || showTopEdge) {
    ctx.lineWidth = 1.05;
    let lastXLabel = -Infinity;
    for (let i = 0; i <= axisTickSteps; i++) {
      const frac = i / axisTickSteps;
      const tx = rectLeft + frac * rectW;
      if (tx < q1ClipLeft + 18 || tx > q1ClipRight - 18) continue;

      const isMajorTick = i === 0 || i === axisTickSteps || i * 2 === axisTickSteps;
      const tickLen = isMajorTick ? 6 : 4;
      const colAtTick = Math.round(colStart + frac * xUnitsTotal);
      const isoDate = resolveDateForGridCol(candles, colAtTick, timePerUnit);
      const dayMonth = formatCompactDayMonth(isoDate);
      const timeLabel = `T+${colAtTick} ${dayMonth}`;

      if (showBottomEdge) {
        ctx.beginPath();
        ctx.moveTo(tx, rectBottom);
        ctx.lineTo(tx, rectBottom + tickLen);
        ctx.stroke();
      }
      if (showTopEdge) {
        ctx.beginPath();
        ctx.moveTo(tx, rectTop);
        ctx.lineTo(tx, rectTop - tickLen);
        ctx.stroke();
      }

      if (tx - lastXLabel >= 78 || i === axisTickSteps) {
        if (showBottomEdge && rectBottom + tickLen + 12 <= q1ClipBottom) {
          drawEdgeLabel(ctx, timeLabel, tx, rectBottom + tickLen + 6, primaryStroke, opacity, "center");
        }
        // Keep top edge time labels clear of the exterior top-left scaling box
        if (showTopEdge && rectTop - tickLen - 12 >= q1ClipTop && tx > rectLeft + 220) {
          drawEdgeLabel(ctx, timeLabel, tx, rectTop - tickLen - 6, primaryStroke, opacity, "center");
        }
        lastXLabel = tx;
      }
    }
  }

  // Local Origin (0,0) Anchor Dot at bottom-left (SW) corner of overlay
  if (
    rectLeft >= q1ClipLeft &&
    rectLeft <= q1ClipRight &&
    rectBottom >= q1ClipTop &&
    rectBottom <= q1ClipBottom
  ) {
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = primaryStroke;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(rectLeft, rectBottom, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // 8c. STATIC FIXED VIEWPORT COMPASS LABELS (North, South, East, West & NW, NE, SE, SW)
  // Pinned strictly to Quadrant I viewport screen coordinates so zoom in/out & pan NEVER move them!
  const vpMidX = Math.round((q1ClipLeft + q1ClipRight) / 2);
  const vpMidY = Math.round((q1ClipTop + q1ClipBottom) / 2);

  if (q1ClipWidth >= 220 && q1ClipHeight >= 160) {
    // Static Cardinal Directions
    drawEdgeLabel(ctx, "▲ NORTH", vpMidX, q1ClipTop + 14, primaryStroke, Math.max(0.55, opacity), "center");
    drawEdgeLabel(ctx, "▼ SOUTH", vpMidX, q1ClipBottom - 14, primaryStroke, Math.max(0.55, opacity), "center");
    drawEdgeLabel(ctx, "◄ WEST", q1ClipLeft + 8, vpMidY, primaryStroke, Math.max(0.55, opacity), "left");
    drawEdgeLabel(ctx, "EAST ►", q1ClipRight - 8, vpMidY, primaryStroke, Math.max(0.55, opacity), "right");

    // Static Diagonal Corner Bearings (clear of top-left overlay card & top-right BASE-UNIT card)
    drawEdgeLabel(ctx, "NW · Northwest", q1ClipLeft + 10, q1ClipTop + 68, "#4338CA", Math.max(0.55, opacity), "left");
    drawEdgeLabel(ctx, `NE · Northeast (${unitBadge})`, q1ClipRight - 10, q1ClipTop + 108, "#4338CA", Math.max(0.55, opacity), "right");
    drawEdgeLabel(ctx, "SW · Southwest", q1ClipLeft + 10, q1ClipBottom - 14, "#4338CA", Math.max(0.55, opacity), "left");
    drawEdgeLabel(ctx, "SE · Southeast", q1ClipRight - 10, q1ClipBottom - 14, "#4338CA", Math.max(0.55, opacity), "right");
  }

  // 9. STATIC FIXED OVERLAY SCALING CARD (Enhanced Dimensions & Crisp X, Y Visibility)
  // Pinned strictly to fixed screen coordinates in the top-left of the plot so zoom/pan NEVER moves it!
  ctx.save();
  ctx.setLineDash([]);
  const multTag = mult !== 1 ? ` ×${mult}` : "";
  const effectivePpu = Math.round(safePpu * mult * 10000) / 10000;
  const line1 = `${sheetTitle}${multTag}  |  Opacity ${Math.round(opacity * 100)}%  |  ${anchor.anchorLabel}`;
  const line2 = `X: 0..${xUnitsTotal} (1 bar/sq)   |   Y: 0..${yUnitsTotal} (₹${effectivePpu}/sq)   |   ΔP: ₹${Math.round(totalPriceSpan).toLocaleString("en-IN")}`;

  ctx.font = "bold 11px 'Courier New', Courier, monospace";
  const w1 = ctx.measureText(line1).width;
  ctx.font = "bold 10.5px 'Courier New', Courier, monospace";
  const w2 = ctx.measureText(line2).width;

  const boxW = Math.min(q1ClipWidth - 20, Math.ceil(Math.max(w1, w2)) + 22);
  const boxH = 48;
  const boxX = q1ClipLeft + 10;
  const boxY = q1ClipTop + 10;

  ctx.globalAlpha = 0.96;
  ctx.fillStyle = "#FAF9F5";
  ctx.strokeStyle = primaryStroke;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(boxX, boxY, boxW, boxH, 5);
  else ctx.rect(boxX, boxY, boxW, boxH);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = primaryStroke;
  ctx.font = "bold 11px 'Courier New', Courier, monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(line1, boxX + 10, boxY + 15, boxW - 20);

  ctx.fillStyle = "#111827";
  ctx.font = "bold 10.5px 'Courier New', Courier, monospace";
  ctx.fillText(line2, boxX + 10, boxY + 34, boxW - 20);
  ctx.restore();

  ctx.restore();
}
