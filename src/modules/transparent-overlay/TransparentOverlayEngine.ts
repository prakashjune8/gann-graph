import { CandleData, ManualSeedPoint, Point2D } from "../../types/gann";
import { parseRatioSpec, getAngleColor } from "../custom-angles";

export type OverlaySheetMode = "GENERAL" | "CUSTOM";
export type GeneralSheetType = "SQ52" | "SQ90" | "SQ144" | "CIRCLE360";
export type OverlaySubdivision = 8 | 12 | 16;
export type OverlayAnchorSource = "AUTO_SEED" | "LOWEST_SEED" | "HIGHEST_SEED";
export type OverlayDirection = "UP" | "DOWN";

export interface CustomOverlayPreset {
  id: string;
  name: string;
  priceSpan: number;         // ΔP in ₹ (> 0)
  timeSpan: number;          // ΔT in grid columns/bars (>= 1)
  subdivisions: OverlaySubdivision;
  rays: string[];            // Subset of 8*1..1*8
  direction: OverlayDirection;
}

export interface TransparentOverlayConfig {
  enabled: boolean;
  mode: OverlaySheetMode;
  generalType: GeneralSheetType;
  opacity: number;           // 0.15 to 0.60 (default 0.35)
  anchorSource: OverlayAnchorSource;
  direction: OverlayDirection;
  customPriceSpan: number;   // ΔP in ₹
  customTimeSpan: number;    // ΔT in grid columns/bars
  customSubdivisions: OverlaySubdivision;
  customRays: string[];
}

export const GENERAL_SHEET_SPECS: Record<
  GeneralSheetType,
  { id: GeneralSheetType; label: string; shortLabel: string; units: number; desc: string }
> = {
  SQ52: {
    id: "SQ52",
    label: "Square of 52",
    shortLabel: "Sq 52",
    units: 52,
    desc: "52×52 Weekly/Annual Gann Master Square (8ths + 1/3 & 2/3 + diagonals)",
  },
  SQ90: {
    id: "SQ90",
    label: "Square of 90",
    shortLabel: "Sq 90",
    units: 90,
    desc: "90×90 Quarterly/Daily Master Square (8ths, 1/3, 2/3, 45°/90° balance)",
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
    units: 144,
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
  opacity: 0.35,
  anchorSource: "AUTO_SEED",
  direction: "UP",
  customPriceSpan: 1800,
  customTimeSpan: 90,
  customSubdivisions: 8,
  customRays: ["2*1", "1*1", "1*2"],
};

export const DEFAULT_CUSTOM_OVERLAY_PRESETS: CustomOverlayPreset[] = [
  {
    id: "preset-nifty-144",
    name: "Nifty 144 (8ths)",
    priceSpan: 3600,
    timeSpan: 144,
    subdivisions: 8,
    rays: ["2*1", "1*1", "1*2"],
    direction: "UP",
  },
  {
    id: "preset-quarterly-90",
    name: "Quarterly 90 (12ths)",
    priceSpan: 2250,
    timeSpan: 90,
    subdivisions: 12,
    rays: ["3*1", "2*1", "1*1", "1*2"],
    direction: "UP",
  },
  {
    id: "preset-swing-64",
    name: "Swing 64 (16ths)",
    priceSpan: 1600,
    timeSpan: 64,
    subdivisions: 16,
    rays: ["4*1", "2*1", "1*1", "1*2", "1*4"],
    direction: "UP",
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
      direction: "DOWN",
      anchorLabel: `High Seed (${highestSeed.date})`,
    };
  }

  if (!candles || candles.length === 0) return null;

  // Read-only fallback to lowest candle in recent 180-bar window (never writes to manual seeds)
  const startIdx = Math.max(0, candles.length - 180);
  let best = candles[startIdx];
  for (let i = startIdx + 1; i < candles.length; i++) {
    if (candles[i].low > 0 && candles[i].low < best.low) {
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
 * Renders the semi-transparent Gann Overlay Sheet strictly inside Quadrant I (+x >= 0, price >= 0),
 * behind candlesticks and individual custom angles so candles and wicks stay crisp.
 */
export function renderTransparentOverlaySheet(params: {
  ctx: CanvasRenderingContext2D;
  config: TransparentOverlayConfig;
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  candles: CandleData[];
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

  // Determine sheet dimensions strictly coupled to active ₹/sq scale & 1/8-inch baseUnit
  let timeCols = 144;
  let priceSpan = 144 * safePpu;
  let subdivisions: OverlaySubdivision = 8;
  let sheetTitle = "SQ 144";
  let isCircle = false;

  if (config.mode === "GENERAL") {
    const spec = GENERAL_SHEET_SPECS[config.generalType] || GENERAL_SHEET_SPECS.SQ144;
    timeCols = spec.units;
    priceSpan = spec.units * safePpu;
    subdivisions = config.generalType === "SQ90" ? 8 : 8;
    sheetTitle = spec.shortLabel.toUpperCase();
    isCircle = config.generalType === "CIRCLE360";
  } else {
    timeCols = Math.max(4, Math.round(config.customTimeSpan || 90));
    priceSpan = Math.max(safePpu * 2, Number(config.customPriceSpan) || 90 * safePpu);
    subdivisions = config.customSubdivisions || 8;
    sheetTitle = `CUSTOM ${subdivisions}ths`;
  }

  const colStart = anchor.anchorCol;
  const colEnd = colStart + timeCols;

  // Enforce non-negative price floor (>= 0)
  const priceLow =
    anchor.direction === "UP"
      ? Math.max(0, anchor.anchorPrice)
      : Math.max(0, anchor.anchorPrice - priceSpan);
  const priceHigh =
    anchor.direction === "UP"
      ? Math.max(0, anchor.anchorPrice + priceSpan)
      : Math.max(priceLow + safePpu, anchor.anchorPrice);

  const pBL = worldToScreen(colStart * baseUnit, priceToWorldY(priceLow));
  const pTR = worldToScreen(colEnd * baseUnit, priceToWorldY(priceHigh));

  const rectLeft = pBL.x;
  const rectRight = pTR.x;
  const rectTop = pTR.y;
  const rectBottom = pBL.y;
  const rectW = rectRight - rectLeft;
  const rectH = rectBottom - rectTop;

  if (rectW < 4 || rectH < 4) return;
  // Frustum cull if completely outside viewport
  if (
    rectRight < q1ClipLeft ||
    rectLeft > q1ClipLeft + q1ClipWidth ||
    rectBottom < q1ClipTop ||
    rectTop > q1ClipTop + q1ClipHeight
  ) {
    return;
  }

  ctx.save();
  // Clip strictly to Quadrant I plot region (never bleeds into negative X/Y or rulers)
  ctx.beginPath();
  ctx.rect(q1ClipLeft, q1ClipTop, q1ClipWidth, q1ClipHeight);
  ctx.clip();

  // 1. Translucent Cellophane / Vellum Sheet Fill
  ctx.globalAlpha = opacity * 0.24;
  ctx.fillStyle = isCircle ? "#0E7490" : config.mode === "CUSTOM" ? "#4F46E5" : "#0F766E";
  ctx.fillRect(rectLeft, rectTop, rectW, rectH);

  // 2. Outer Sheet Frame
  ctx.globalAlpha = Math.min(0.85, opacity * 1.45);
  ctx.strokeStyle = isCircle ? "#0E7490" : config.mode === "CUSTOM" ? "#4338CA" : "#0F766E";
  ctx.lineWidth = 1.6;
  ctx.setLineDash([]);
  ctx.strokeRect(rectLeft, rectTop, rectW, rectH);

  // 3. Internal Horizontal Price Divisions (8ths / 12ths / 16ths) + 50% Gravity Line
  for (let i = 1; i < subdivisions; i++) {
    const frac = i / subdivisions;
    const py = rectBottom - frac * rectH;
    const isMid = i * 2 === subdivisions;
    const isQuarter = (i * 4) % subdivisions === 0;

    ctx.beginPath();
    ctx.moveTo(rectLeft, py);
    ctx.lineTo(rectRight, py);

    if (isMid) {
      ctx.globalAlpha = Math.min(0.85, opacity * 1.5);
      ctx.strokeStyle = "#B91C1C"; // Classic Gann 50% gravity center
      ctx.lineWidth = 1.4;
      ctx.setLineDash([6, 3]);
    } else if (isQuarter) {
      ctx.globalAlpha = opacity * 1.15;
      ctx.strokeStyle = "#0F766E";
      ctx.lineWidth = 1.05;
      ctx.setLineDash([4, 3]);
    } else {
      ctx.globalAlpha = opacity * 0.72;
      ctx.strokeStyle = "#0F766E";
      ctx.lineWidth = 0.75;
      ctx.setLineDash([2, 3]);
    }
    ctx.stroke();
  }

  // 3b. Rule of Thirds (1/3 & 2/3 Horizontal Harmonic Lines)
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = "#D97706";
  ctx.lineWidth = 1.0;
  ctx.globalAlpha = opacity * 1.05;
  for (const thirdFrac of [1 / 3, 2 / 3]) {
    const py = rectBottom - thirdFrac * rectH;
    ctx.beginPath();
    ctx.moveTo(rectLeft, py);
    ctx.lineTo(rectRight, py);
    ctx.stroke();
  }

  // 4. Internal Vertical Time-Cycle Divisions
  for (let i = 1; i < subdivisions; i++) {
    const frac = i / subdivisions;
    const px = rectLeft + frac * rectW;
    const isMid = i * 2 === subdivisions;
    const isQuarter = (i * 4) % subdivisions === 0;

    ctx.beginPath();
    ctx.moveTo(px, rectTop);
    ctx.lineTo(px, rectBottom);

    if (isMid) {
      ctx.globalAlpha = Math.min(0.82, opacity * 1.4);
      ctx.strokeStyle = "#B91C1C";
      ctx.lineWidth = 1.3;
      ctx.setLineDash([6, 3]);
    } else if (isQuarter) {
      ctx.globalAlpha = opacity * 1.1;
      ctx.strokeStyle = "#0F766E";
      ctx.lineWidth = 1.0;
      ctx.setLineDash([4, 3]);
    } else {
      ctx.globalAlpha = opacity * 0.68;
      ctx.strokeStyle = "#0F766E";
      ctx.lineWidth = 0.75;
      ctx.setLineDash([2, 3]);
    }
    ctx.stroke();
  }

  // 5. Internal Geometric Diagonals / Circle of 360 / Custom Selectable Rays
  ctx.save();
  ctx.beginPath();
  ctx.rect(rectLeft, rectTop, rectW, rectH);
  ctx.clip();

  if (config.mode === "GENERAL" && isCircle) {
    // Inscribed Circle of 360° + 50% Inner Ring + 30°/45° Radial Spokes
    const cx = rectLeft + rectW / 2;
    const cy = rectTop + rectH / 2;
    const rx = rectW / 2;
    const ry = rectH / 2;

    ctx.setLineDash([]);
    ctx.strokeStyle = "#0E7490";
    ctx.globalAlpha = Math.min(0.85, opacity * 1.45);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Inner 50% Concentric Harmonic Circle
    ctx.globalAlpha = opacity * 1.0;
    ctx.lineWidth = 1.0;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.5, ry * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Inscribed Diamond (45° cardinal tangent points)
    ctx.setLineDash([]);
    ctx.globalAlpha = opacity * 1.05;
    ctx.strokeStyle = "#B45309";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(cx, rectTop);
    ctx.lineTo(rectRight, cy);
    ctx.lineTo(cx, rectBottom);
    ctx.lineTo(rectLeft, cy);
    ctx.closePath();
    ctx.stroke();

    // Radial spokes at 30°, 45°, 60°, 90°, 120°, 135°, 150°...
    const degList = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330];
    ctx.strokeStyle = "#0E7490";
    ctx.globalAlpha = opacity * 0.85;
    ctx.lineWidth = 0.9;
    for (const deg of degList) {
      const rad = (deg * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(rad) * rx, cy - Math.sin(rad) * ry);
      ctx.stroke();
    }
  } else if (config.mode === "GENERAL") {
    // Classical Square of 52 / 90 / 144: Cross 1x1 diagonals + 2x1 / 1x2 fan + inscribed diamond
    const cx = rectLeft + rectW / 2;
    const cy = rectTop + rectH / 2;

    // Main 1×1 Cross Diagonals
    ctx.setLineDash([]);
    ctx.globalAlpha = Math.min(0.85, opacity * 1.45);
    ctx.strokeStyle = "#0F766E";
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(rectLeft, rectBottom);
    ctx.lineTo(rectRight, rectTop);
    ctx.moveTo(rectLeft, rectTop);
    ctx.lineTo(rectRight, rectBottom);
    ctx.stroke();

    // Secondary 2×1 & 1×2 Fan Rays from origin corner
    ctx.globalAlpha = opacity * 1.0;
    ctx.strokeStyle = "#1D4ED8";
    ctx.lineWidth = 1.05;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    // Ascending 2×1 and 1×2 from bottom-left
    ctx.moveTo(rectLeft, rectBottom);
    ctx.lineTo(cx, rectTop);
    ctx.moveTo(rectLeft, rectBottom);
    ctx.lineTo(rectRight, cy);
    // Descending 2×1 and 1×2 from top-left
    ctx.moveTo(rectLeft, rectTop);
    ctx.lineTo(cx, rectBottom);
    ctx.moveTo(rectLeft, rectTop);
    ctx.lineTo(rectRight, cy);
    ctx.stroke();

    // Inscribed Harmonic Diamond
    ctx.setLineDash([]);
    ctx.globalAlpha = opacity * 1.0;
    ctx.strokeStyle = "#B45309";
    ctx.lineWidth = 1.1;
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
      const slopePricePerCol = (spec.priceMult / spec.timeMult) * safePpu * sign;
      // Project across the sheet's full time span (clipped cleanly by sheet rect + price >= 0)
      const endCol = colEnd;
      const rawEndPrice = startPrice + slopePricePerCol * (endCol - startCol);
      const endPt = worldToScreen(endCol * baseUnit, priceToWorldY(rawEndPrice));

      ctx.strokeStyle = getAngleColor(spec.key);
      ctx.globalAlpha = Math.min(0.88, opacity * 1.45);
      ctx.lineWidth = spec.key === "1*1" ? 1.6 : 1.15;
      ctx.beginPath();
      ctx.moveTo(startPt.x, startPt.y);
      ctx.lineTo(endPt.x, endPt.y);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 6. Compact Non-Obstructive Corner Title Pill inside top-left of sheet
  const pillLabel = `${sheetTitle} · ${Math.round(opacity * 100)}% · ${anchor.anchorLabel}`;
  ctx.setLineDash([]);
  ctx.globalAlpha = Math.min(0.95, opacity + 0.35);
  ctx.font = "bold 9px 'Courier New', Courier, monospace";
  const tw = ctx.measureText(pillLabel).width + 10;
  const px = Math.max(q1ClipLeft + 4, rectLeft + 4);
  const py = Math.max(q1ClipTop + 4, rectTop + 4);

  ctx.fillStyle = "rgba(250, 249, 245, 0.90)";
  ctx.strokeStyle = isCircle ? "#0E7490" : config.mode === "CUSTOM" ? "#4338CA" : "#0F766E";
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(px, py, tw, 15, 3);
  else ctx.rect(px, py, tw, 15);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isCircle ? "#0E7490" : config.mode === "CUSTOM" ? "#4338CA" : "#0F766E";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(pillLabel, px + 5, py + 7.5);

  ctx.restore();
}
