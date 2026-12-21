import { CandleData, ManualSeedPoint, Point2D } from "../../types/gann";
import { resolveAngleDisplayCol } from "../custom-angles";
import {
  TieredSeed,
  isHTFTimeframe,
  isSeedVisibleOnTimeframe,
  resolveSeedDisplayCol,
} from "../manual-seeds";
import { resolveDateForGridCol, formatCompactDayMonth } from "../time-cycles";

/**
 * INTEGRATED MASTER SHEET: Master Chart 360° Circle (W.D. Gann Master 360° Square of 12 Chart)
 *
 * Exact visual and mathematical replica of W.D. Gann's Page 401 "Master 360° Circle Chart":
 * - 12 columns per 360° cycle tile (1..12 / 30°..360°), zero blank columns, seamless X-cycle tiling.
 * - 24 inner rows (1..24, 15° each = 360°), paired into 12 outer units (1..12, 30° each) with mid-pair ticks.
 * - Exact cell values: value(col, row) = (col - 1) * 360 + row * 15 (15..4320 on Cycle 1, continuous across X-cycles).
 * - Exact inner geometry:
 *   - 16 square 90°×90° blocks per tile (4×4 grid of 3-col × 6-row blocks = 18s × 18s world units each, 72s × 72s per tile).
 *   - Crisp continuous solid vertical (30°) and horizontal (30° & 15°) gridlines, Rule of Thirds (1/3 & 2/3 in Cyan-Teal),
 *     heavy quarter-cycle walls (90°, 180° in Crimson Red, 270°), Deep Emerald 360° outer frame, and ±45° X-cross diagonals.
 * - Edge-to-Edge Repeat Tiling (1×–12× Time X, 1×–12× Price Y) with UP/DOWN projection and strict Quadrant I (+x >= 0, +y >= 0) clamping.
 */

export type Master360ScaleFactor = 1 | 2 | 4 | 5;
export type Master360AnchorSource = "AUTO_SWING" | "LOWEST_SEED" | "HIGHEST_SEED";
export type Master360Direction = "UP" | "DOWN";
export const MAX_MASTER_360_REPEAT = 12;

export interface Master360CircleConfig {
  enabled: boolean;
  opacity: number; // 0.15 to 0.60 (default 0.40)
  scaleFactor?: Master360ScaleFactor; // 1 (72×72), 2 (144×144), 4 (288×288), 5 (360×360)
  timeRepeat?: number;  // 1..12 edge-to-edge East cycles
  priceRepeat?: number; // 1..12 edge-to-edge Vertical cycles (repeats Y-axis after 360°)
  anchorSource?: Master360AnchorSource;
  direction?: Master360Direction;
}

export const DEFAULT_MASTER_360_CIRCLE_CONFIG: Master360CircleConfig = {
  enabled: false,
  opacity: 0.40,
  scaleFactor: 1,
  timeRepeat: 1,
  priceRepeat: 1,
  anchorSource: "AUTO_SWING",
  direction: "UP",
};

export const MASTER_360_SCALE_OPTIONS: readonly Master360ScaleFactor[] = [1, 2, 4, 5];

function safeQ1(v: number): number {
  return Number.isFinite(v) ? Math.max(0, v) : 0;
}

export function clampMaster360Opacity(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_MASTER_360_CIRCLE_CONFIG.opacity;
  return Math.max(0.15, Math.min(0.60, Math.round(val * 100) / 100));
}

export function clampMaster360ScaleFactor(val: number | undefined): Master360ScaleFactor {
  const n = typeof val === "number" ? Math.round(val) : Number(val);
  if (n === 2 || n === 4 || n === 5) return n;
  return 1;
}

export function clampMaster360Repeat(val: number | undefined): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(MAX_MASTER_360_REPEAT, Math.round(n)));
}

/**
 * Sanitizes any persisted or partial Master 360° Circle config into a strict, finite object.
 */
export function sanitizeMaster360CircleConfig(raw: unknown): Master360CircleConfig {
  const src =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const rawAnchor = src.anchorSource;
  const anchorSource: Master360AnchorSource =
    rawAnchor === "LOWEST_SEED" || rawAnchor === "HIGHEST_SEED" || rawAnchor === "AUTO_SWING"
      ? rawAnchor
      : "AUTO_SWING";
  const direction: Master360Direction = src.direction === "DOWN" ? "DOWN" : "UP";
  const opacityNum = typeof src.opacity === "number" ? src.opacity : Number(src.opacity);
  return {
    enabled: src.enabled === true,
    opacity: clampMaster360Opacity(opacityNum),
    scaleFactor: clampMaster360ScaleFactor(src.scaleFactor as number | undefined),
    timeRepeat: clampMaster360Repeat(src.timeRepeat as number | undefined),
    priceRepeat: clampMaster360Repeat(src.priceRepeat as number | undefined),
    anchorSource,
    direction,
  };
}

// Reference chart grid structure: 1 full 360° cycle = 12 columns (30° each) × 24 inner rows (15° each)
const TOTAL_COLS = 12; // Exact 12-column (360°) cycle per X-Cycle tile — zero blank columns, seamless repetition
const TOTAL_ROWS = 24; // 24 inner rows (1..24, bottom to top = 360°)
const BASE_GRID_COLS_PER_CHART_COL = 6; // At 1×: 6 grid cols per chart col -> 3 cols = 18 squares
const BASE_GRID_ROWS_PER_CHART_ROW = 3; // At 1×: 3 grid rows per chart row -> 6 rows = 18 squares (exact 1:1!)

const BOTTOM_COL_LABELS: readonly { deg: string; frac: string }[] = [
  { deg: "30°", frac: "1/12" },
  { deg: "60°", frac: "1/6" },
  { deg: "90°", frac: "1/4" },
  { deg: "120°", frac: "1/3" },
  { deg: "150°", frac: "5/12" },
  { deg: "180°", frac: "1/2" },
  { deg: "210°", frac: "7/12" },
  { deg: "240°", frac: "2/3" },
  { deg: "270°", frac: "3/4" },
  { deg: "300°", frac: "5/6" },
  { deg: "330°", frac: "11/12" },
  { deg: "360°", frac: "□0" },
];

const ROW_FRACTIONS: Record<number, string> = {
  3: "1/8",
  4: "1/6",
  6: "1/4",
  8: "1/3",
  12: "1/2",
  15: "5/8",
  16: "2/3",
  18: "3/4",
  21: "7/8",
};

/**
 * Computes the exact cell number on W.D. Gann's Master 360° Circle Chart
 * for 1-based column (1..12 per cycle, continuous across X-cycles) and 1-based inner row (1..24, bottom to top).
 */
export function getMaster360CellValue(col1Based: number, row1Based: number): number {
  return (col1Based - 1) * 360 + row1Based * 15;
}

function formatCompactInr(price: number): string {
  if (!Number.isFinite(price) || price < 0) return "₹0";
  if (price >= 1000) return `₹${Math.round(price).toLocaleString("en-IN")}`;
  if (price >= 10) return `₹${price.toFixed(1).replace(/\.0$/, "")}`;
  return `₹${price.toFixed(2)}`;
}

function formatTickDateLabel(dateStr: string, isHtf: boolean): string {
  if (!dateStr) return "";
  if (!isHtf) {
    const timeMatch = dateStr.match(/(\d{2}:\d{2})/);
    if (timeMatch) return timeMatch[1];
  }
  return formatCompactDayMonth(dateStr) || dateStr.slice(0, 10);
}

export interface Master360ScreenBounds {
  rectLeft: number;
  rectRight: number;
  rectTop: number;
  rectBottom: number;
  colStart: number;
  colEnd: number;
  priceLow: number;
  priceHigh: number;
  scaleFactor: Master360ScaleFactor;
  timeRepeat: number;
  priceRepeat: number;
  direction: Master360Direction;
  anchorLabel: string;
  primaryStroke: string;
  sheetTitle: string;
}

/**
 * Resolves a read-only Quadrant I anchor (col >= 0, price >= 0) with strict HTF vs. INTRADAY
 * lane isolation via `tieredSeeds`, without ever mutating manual seeds.
 */
export function resolveMaster360Anchor(params: {
  config?: Master360CircleConfig;
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  tieredSeeds?: TieredSeed[];
  candles: CandleData[];
  timePerUnit?: string;
}): { anchorCol: number; anchorPrice: number; direction: Master360Direction; anchorLabel: string } | null {
  const {
    config = DEFAULT_MASTER_360_CIRCLE_CONFIG,
    lowestSeed,
    highestSeed,
    tieredSeeds,
    candles,
    timePerUnit = "1D",
  } = params;

  const anchorSource: Master360AnchorSource = config.anchorSource || "AUTO_SWING";
  const direction: Master360Direction = config.direction === "DOWN" ? "DOWN" : "UP";
  const targetLane = isHTFTimeframe(timePerUnit) ? "HTF" : "INTRADAY";

  // 1. Strict lane-isolated 3-Tier Manual Seeds resolution (P0-1)
  if (Array.isArray(tieredSeeds)) {
    const laneSeeds = tieredSeeds.filter(
      (s) =>
        s.active &&
        s.lane === targetLane &&
        Number.isFinite(s.price) &&
        s.price >= 0 &&
        isSeedVisibleOnTimeframe(s, timePerUnit)
    );

    const pickSeed = (polarity: "LOW" | "HIGH"): TieredSeed | null => {
      const matching = laneSeeds.filter((s) => s.polarity === polarity);
      if (matching.length === 0) return null;
      const tierRank = (t: TieredSeed["tier"]) => (t === "HISTORIC" ? 0 : t === "INTERMEDIATE" ? 1 : 2);
      matching.sort((a, b) => {
        const tr = tierRank(a.tier) - tierRank(b.tier);
        if (tr !== 0) return tr;
        return polarity === "LOW" ? a.price - b.price : b.price - a.price;
      });
      return matching[0];
    };

    const resolveTiered = (seed: TieredSeed, prefix: string) => {
      const col = resolveSeedDisplayCol(seed, candles, timePerUnit);
      return {
        anchorCol: safeQ1(col),
        anchorPrice: safeQ1(seed.price),
        direction,
        anchorLabel: `${prefix} (${seed.date.slice(0, 10)})`,
      };
    };

    if (anchorSource === "LOWEST_SEED") {
      const low = pickSeed("LOW");
      if (low) return resolveTiered(low, "Low Seed");
    } else if (anchorSource === "HIGHEST_SEED") {
      const high = pickSeed("HIGH");
      if (high) return resolveTiered(high, "High Seed");
    } else {
      const low = pickSeed("LOW");
      if (low) return resolveTiered(low, "Low Seed");
      const high = pickSeed("HIGH");
      if (high) return resolveTiered(high, "High Seed");
    }
  } else {
    // Legacy fallback ONLY when caller did not pass tieredSeeds
    const tryLegacy = (seed: ManualSeedPoint | null, prefix: string) => {
      if (!seed || !Number.isFinite(seed.price) || seed.price < 0) return null;
      const col = seed.date
        ? resolveAngleDisplayCol(seed.date, seed.gridCol, candles, timePerUnit)
        : safeQ1(seed.gridCol);
      return {
        anchorCol: safeQ1(col),
        anchorPrice: safeQ1(seed.price),
        direction,
        anchorLabel: `${prefix} (${(seed.date || "").slice(0, 10)})`,
      };
    };
    if (anchorSource === "HIGHEST_SEED") {
      const h = tryLegacy(highestSeed, "High Seed");
      if (h) return h;
    } else if (anchorSource === "LOWEST_SEED") {
      const l = tryLegacy(lowestSeed, "Low Seed");
      if (l) return l;
    } else {
      const l = tryLegacy(lowestSeed, "Low Seed");
      if (l) return l;
      const h = tryLegacy(highestSeed, "High Seed");
      if (h) return h;
    }
  }

  if (!candles || candles.length === 0) return null;

  // 2. Read-only fallback to recent 180-bar swing extreme (skipping NaN and Zero-OHL <= 0 bars) (P1-2)
  const wantHigh = anchorSource === "HIGHEST_SEED";
  const startIdx = Math.max(0, candles.length - 180);
  let best: CandleData | null = null;
  let bestVal = wantHigh ? -Infinity : Infinity;
  for (let i = startIdx; i < candles.length; i++) {
    const c = candles[i];
    if (!c) continue;
    const v = wantHigh ? c.high : c.low;
    if (!Number.isFinite(v) || v <= 0) continue;
    if (wantHigh ? v > bestVal : v < bestVal) {
      bestVal = v;
      best = c;
    }
  }
  if (!best || !Number.isFinite(bestVal)) return null;
  const ts = typeof best.timestamp === "string" ? best.timestamp.slice(0, 10) : "";
  return {
    anchorCol: safeQ1(best.gridCol),
    anchorPrice: safeQ1(bestVal),
    direction,
    anchorLabel: `${wantHigh ? "Swing High" : "Swing Low"}${ts ? ` (${ts})` : ""}`,
  };
}

/**
 * Computes exact screen-space bounding box and coordinate ranges for Layer 4 local cursor inspection (P1-7).
 */
export function computeMaster360ScreenBounds(params: {
  config: Master360CircleConfig;
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  tieredSeeds?: TieredSeed[];
  candles: CandleData[];
  timePerUnit?: string;
  baseUnit: number;
  pricePerUnit: number;
  worldToScreen: (wx: number, wy: number) => Point2D;
  priceToWorldY: (price: number) => number;
}): Master360ScreenBounds | null {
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

  if (!config.enabled || !Number.isFinite(baseUnit) || baseUnit <= 0) return null;
  const anchor = resolveMaster360Anchor({
    config,
    lowestSeed,
    highestSeed,
    tieredSeeds,
    candles,
    timePerUnit,
  });
  if (!anchor) return null;

  const safePpu = Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25.0;
  const scaleFactor = clampMaster360ScaleFactor(config.scaleFactor);
  const tRep = clampMaster360Repeat(config.timeRepeat);
  const pRep = clampMaster360Repeat(config.priceRepeat);
  const direction = anchor.direction;

  const tileGridCols = TOTAL_COLS * BASE_GRID_COLS_PER_CHART_COL * scaleFactor;
  const tilePriceSpan = TOTAL_ROWS * BASE_GRID_ROWS_PER_CHART_ROW * scaleFactor * safePpu;

  const baseColStart = safeQ1(anchor.anchorCol);
  const overallColEnd = baseColStart + tileGridCols * tRep;
  const geomPriceLow =
    direction === "DOWN" ? anchor.anchorPrice - tilePriceSpan * pRep : anchor.anchorPrice;
  const geomPriceHigh =
    direction === "DOWN" ? anchor.anchorPrice : anchor.anchorPrice + tilePriceSpan * pRep;
  const clampedPriceLow = Math.max(0, geomPriceLow);

  const outerBL = worldToScreen(baseColStart * baseUnit, priceToWorldY(clampedPriceLow));
  const outerTR = worldToScreen(overallColEnd * baseUnit, priceToWorldY(geomPriceHigh));
  const rectLeft = outerBL.x;
  const rectRight = outerTR.x;
  const rectTop = outerTR.y;
  const rectBottom = outerBL.y;
  if (!(rectRight - rectLeft >= 10 && rectBottom - rectTop >= 10)) return null;

  const repTag = tRep > 1 || pRep > 1 ? ` ${tRep}×${pRep}` : "";
  return {
    rectLeft,
    rectRight,
    rectTop,
    rectBottom,
    colStart: baseColStart,
    colEnd: overallColEnd,
    priceLow: clampedPriceLow,
    priceHigh: geomPriceHigh,
    scaleFactor,
    timeRepeat: tRep,
    priceRepeat: pRep,
    direction,
    anchorLabel: anchor.anchorLabel,
    primaryStroke: "#047857",
    sheetTitle: `Master 360° ${scaleFactor}×${repTag}`,
  };
}

/**
 * Renders W.D. Gann's "Master 360° Circle Chart" strictly inside Quadrant I (+x >= 0, +y >= 0),
 * scaled 1:1 with active ₹/sq and 1/8-inch K&E baseUnit, with edge-to-edge Time (X) and Price (Y) tiling.
 */
export function renderMaster360CircleSheet(params: {
  ctx: CanvasRenderingContext2D;
  config: Master360CircleConfig;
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

  if (
    !config.enabled ||
    !(q1ClipWidth > 0 && q1ClipHeight > 0) ||
    !Number.isFinite(baseUnit) ||
    baseUnit <= 0
  ) {
    return;
  }

  const anchor = resolveMaster360Anchor({
    config,
    lowestSeed,
    highestSeed,
    tieredSeeds,
    candles,
    timePerUnit,
  });
  if (!anchor) return;

  const safePpu = Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25.0;
  const opacity = clampMaster360Opacity(config.opacity);
  const scaleFactor = clampMaster360ScaleFactor(config.scaleFactor);
  const tRep = clampMaster360Repeat(config.timeRepeat);
  const pRep = clampMaster360Repeat(config.priceRepeat);
  const direction = anchor.direction;
  const isHtf = isHTFTimeframe(timePerUnit);

  const gridColsPerChartCol = BASE_GRID_COLS_PER_CHART_COL * scaleFactor;
  const gridRowsPerChartRow = BASE_GRID_ROWS_PER_CHART_ROW * scaleFactor;
  const tileGridCols = TOTAL_COLS * gridColsPerChartCol;
  const tilePriceSpan = TOTAL_ROWS * gridRowsPerChartRow * safePpu;

  const baseColStart = safeQ1(anchor.anchorCol);
  const overallColEnd = baseColStart + tileGridCols * tRep;
  // Affine unclipped world-Y projection so DOWN-mode tiles crossing ₹0 keep exact 1:1 ±45° slope while Q1 clip hides < ₹0 (Gamma P0)
  const yZeroWorld = priceToWorldY(0);
  const refDeltaPrice = Math.max(1, safePpu);
  const worldYPerPrice = (priceToWorldY(refDeltaPrice) - yZeroWorld) / refDeltaPrice;
  const unclippedPriceToWorldY = (p: number): number =>
    p >= 0 ? priceToWorldY(p) : yZeroWorld + p * worldYPerPrice;

  const geomPriceLow =
    direction === "DOWN" ? anchor.anchorPrice - tilePriceSpan * pRep : anchor.anchorPrice;
  const geomPriceHigh =
    direction === "DOWN" ? anchor.anchorPrice : anchor.anchorPrice + tilePriceSpan * pRep;

  const outerBL = worldToScreen(baseColStart * baseUnit, unclippedPriceToWorldY(geomPriceLow));
  const outerTR = worldToScreen(overallColEnd * baseUnit, unclippedPriceToWorldY(geomPriceHigh));

  const overallLeft = outerBL.x;
  const overallRight = outerTR.x;
  const overallTop = outerTR.y;
  const overallBottom = outerBL.y;
  const overallW = overallRight - overallLeft;
  const overallH = overallBottom - overallTop;

  const q1ClipRight = q1ClipLeft + q1ClipWidth;
  const q1ClipBottom = q1ClipTop + q1ClipHeight;

  // Fail-closed culling guard against NaN / off-screen bounds (P1-2)
  if (
    !(overallW >= 10 && overallH >= 10) ||
    !(overallRight >= q1ClipLeft - 80 && overallLeft <= q1ClipRight + 80) ||
    !(overallBottom >= q1ClipTop - 80 && overallTop <= q1ClipBottom + 80)
  ) {
    return;
  }

  const singleTileW = overallW / tRep;
  const singleTileH = overallH / pRep;
  const cellW = singleTileW / TOTAL_COLS;
  const cellH = singleTileH / TOTAL_ROWS;

  // High-Contrast Drafting Color Hierarchy
  const inkColor = "#0F172A";       // Deep Charcoal for cell numbers & neutral text
  const horizFineColor = "#A16207"; // Warm Ochre-Brown for 15° inner horizontal price lines
  const horizColor = "#78350F";     // Deep Espresso Brown for 30° / 90° / 270° horizontal price lines
  const vertColor = "#1D4ED8";      // Vibrant Royal Blue for 30° / 90° / 270° vertical time lines
  const thirdColor = "#0E7490";     // Deep Cyan-Teal for Rule of Thirds (1/3 & 2/3)
  const diagColor = "#EA580C";      // Vibrant Burnt Orange for ALL 45° Inner X-Cross Angles
  const accentMid = "#DC2626";      // Bright Crimson Red for 180° (col 6 & row 12) & 360° (□0) center/seam accents
  const outerBoxColor = "#047857";  // Unique Deep Forest Emerald for the 360° Square Outer Box Frame
  const paperBg = "rgba(250, 249, 245, 0.94)";

  // Proportional Opacity Scaling (15% = translucent vellum, 60% = crisp drafting ink) (P1-5)
  const fillAlpha = opacity * 0.08;
  const hairlineAlpha = Math.min(0.65, opacity * 0.90);
  const fineAlpha = Math.min(0.80, opacity * 1.25);
  const diagAlpha = Math.min(0.86, opacity * 1.38);
  const heavyAlpha = Math.min(0.95, opacity * 1.55);
  const textAlpha = Math.min(0.95, opacity * 1.50);
  const chromeAlpha = Math.min(0.94, 0.34 + opacity * 0.95);

  // Zoom-out LOD thresholds (P1-6)
  const lodShow15Deg = cellH >= 4;
  const lodShow30DegAndDiag = cellW >= 8 && cellH >= 4;
  const lodShowThirds = cellW >= 5 && cellH >= 3;
  const lodShowQuarterWalls = singleTileW >= 36 && singleTileH >= 36;

  const yAxisW = Math.max(58, Math.min(92, cellW * 1.75));
  const topHdrH = Math.max(20, Math.min(34, cellH * 1.55));
  const botHdrH = Math.max(46, Math.min(72, cellH * 3.10));

  ctx.save();
  // Clip strictly to Quadrant I plot region (never bleeds into negative X/Y or main rulers)
  ctx.beginPath();
  ctx.rect(q1ClipLeft, q1ClipTop, q1ClipWidth, q1ClipHeight);
  ctx.clip();

  // =========================================================================
  // RENDER EACH IDENTICAL EDGE-TO-EDGE TILE (tx = East Time, ty = Vertical 360° Price Cycle)
  // =========================================================================
  for (let ty = 0; ty < pRep; ty++) {
    const pLo =
      direction === "DOWN"
        ? geomPriceHigh - (ty + 1) * tilePriceSpan
        : geomPriceLow + ty * tilePriceSpan;
    const pHi = pLo + tilePriceSpan;

    for (let tx = 0; tx < tRep; tx++) {
      const cStart = baseColStart + tx * tileGridCols;
      const cEnd = cStart + tileGridCols;

      const pBL = worldToScreen(cStart * baseUnit, priceToWorldY(pLo));
      const pTR = worldToScreen(cEnd * baseUnit, priceToWorldY(pHi));

      const rectLeft = pBL.x;
      const rectRight = pTR.x;
      const rectTop = pTR.y;
      const rectBottom = pBL.y;
      const rectW = rectRight - rectLeft;
      const rectH = rectBottom - rectTop;

      if (
        !(rectW >= 4 && rectH >= 4) ||
        rectRight < q1ClipLeft - 4 ||
        rectLeft > q1ClipRight + 4 ||
        rectBottom < q1ClipTop - 4 ||
        rectTop > q1ClipBottom + 4
      ) {
        continue;
      }

      // 1. Subtle translucent vellum tint inside tile body
      ctx.globalAlpha = fillAlpha;
      ctx.fillStyle = inkColor;
      ctx.fillRect(rectLeft, rectTop, rectW, rectH);

      ctx.setLineDash([]);

      // 2. Color-Coded Pixel-Snapped Continuous Solid Internal Gridlines (LOD-gated) (P1-6)
      if (lodShow30DegAndDiag) {
        // 2a. Internal 30° vertical lines (Royal Blue, excluding 3,6,9,12 & thirds 4,8)
        ctx.strokeStyle = vertColor;
        ctx.globalAlpha = fineAlpha;
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        for (let c = 1; c < TOTAL_COLS; c++) {
          if (c === 3 || c === 6 || c === 9 || c === 4 || c === 8) continue;
          const x = Math.round(rectLeft + c * cellW) + 0.5;
          ctx.moveTo(x, rectTop);
          ctx.lineTo(x, rectBottom);
        }
        ctx.stroke();

        // 2b. Internal 30° horizontal lines (Deep Espresso Brown, excluding 6,12,18 & thirds 8,16)
        ctx.strokeStyle = horizColor;
        ctx.globalAlpha = fineAlpha;
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        for (let r = 2; r < TOTAL_ROWS; r += 2) {
          if (r % 6 === 0 || r === 8 || r === 16) continue;
          const y = Math.round(rectBottom - r * cellH) + 0.5;
          ctx.moveTo(rectLeft, y);
          ctx.lineTo(rectRight, y);
        }
        ctx.stroke();
      }

      // 2c. 15° inner-row horizontal hairlines (Warm Ochre-Brown)
      if (lodShow15Deg) {
        ctx.strokeStyle = horizFineColor;
        ctx.globalAlpha = hairlineAlpha;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        for (let r = 1; r < TOTAL_ROWS; r += 2) {
          const y = Math.round(rectBottom - r * cellH) + 0.5;
          ctx.moveTo(rectLeft, y);
          ctx.lineTo(rectRight, y);
        }
        ctx.stroke();
      }

      // 2d. Rule of Thirds (1/3 & 2/3) — Deep Cyan-Teal on X (cols 4, 8) and Y (rows 8, 16)
      if (lodShowThirds) {
        ctx.strokeStyle = thirdColor;
        ctx.globalAlpha = heavyAlpha;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        for (const c of [4, 8]) {
          const x = Math.round(rectLeft + c * cellW) + 0.5;
          ctx.moveTo(x, rectTop);
          ctx.lineTo(x, rectBottom);
        }
        for (const r of [8, 16]) {
          const y = Math.round(rectBottom - r * cellH) + 0.5;
          ctx.moveTo(rectLeft, y);
          ctx.lineTo(rectRight, y);
        }
        ctx.stroke();
      }

      // 3. Batched Heavy Quarter-Cycle Walls (90°, 180°, 270°) + Symmetric Crimson 180° Cross (P1-6, P2-3)
      ctx.globalAlpha = heavyAlpha;
      if (lodShowQuarterWalls) {
        // Batched vertical 90° (col 3) & 270° (col 9) in Royal Blue
        ctx.strokeStyle = vertColor;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        for (const c of [3, 9]) {
          const x = Math.round(rectLeft + c * cellW) + 0.5;
          ctx.moveTo(x, rectTop);
          ctx.lineTo(x, rectBottom);
        }
        ctx.stroke();

        // Batched horizontal 90° (row 6) & 270° (row 18) in Espresso Brown
        ctx.strokeStyle = horizColor;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        for (const r of [6, 18]) {
          const y = Math.round(rectBottom - r * cellH) + 0.5;
          ctx.moveTo(rectLeft, y);
          ctx.lineTo(rectRight, y);
        }
        ctx.stroke();
      }

      // Always draw 180° Center Cross (col 6 & row 12) in Crimson Red (symmetric 2.4px) (P2-3)
      {
        const midX = Math.round(rectLeft + 6 * cellW) + 0.5;
        const midY = Math.round(rectBottom - 12 * cellH) + 0.5;
        ctx.strokeStyle = accentMid;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(midX, rectTop);
        ctx.lineTo(midX, rectBottom);
        ctx.moveTo(rectLeft, midY);
        ctx.lineTo(rectRight, midY);
        ctx.stroke();
      }

      // Unique Deep Forest Emerald Outer Square Box enclosing each 360° × 360° square tile
      const xLeftSnap = Math.round(rectLeft) + 0.5;
      const yTopSnap = Math.round(rectTop) + 0.5;
      const boxW = Math.round(rectRight) - Math.round(rectLeft);
      const boxH = Math.round(rectBottom) - Math.round(rectTop);
      ctx.beginPath();
      ctx.strokeStyle = outerBoxColor;
      ctx.lineWidth = 2.6;
      ctx.strokeRect(xLeftSnap, yTopSnap, boxW, boxH);

      // 4. EXACT INNER ANGLES (Vibrant Burnt Orange): Crisp 45° X-Cross Diagonals (no redundant per-tile clip) (P1-6)
      if (lodShow30DegAndDiag) {
        ctx.strokeStyle = diagColor;
        ctx.globalAlpha = diagAlpha;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let c0 = 0; c0 < TOTAL_COLS; c0 += 3) {
          const x0 = rectLeft + c0 * cellW;
          const x1 = rectLeft + (c0 + 3) * cellW;
          for (let r0 = 0; r0 < TOTAL_ROWS; r0 += 6) {
            const yBottom = rectBottom - r0 * cellH;
            const yTop = rectBottom - (r0 + 6) * cellH;
            ctx.moveTo(x0, yBottom);
            ctx.lineTo(x1, yTop);
            ctx.moveTo(x0, yTop);
            ctx.lineTo(x1, yBottom);
          }
        }
        ctx.stroke();
      }

      // 5. Exact Cell Numbers — continuous across X-Cycles: (tx * 12 + c) * 360 + row * 15
      if (cellW >= 15 && cellH >= 7.5) {
        const fontSize = Math.max(6.5, Math.min(11, Math.floor(Math.min(cellW * 0.27, cellH * 0.68))));
        ctx.font = `bold ${fontSize}px 'Courier New', Courier, monospace`;
        ctx.fillStyle = inkColor;
        ctx.globalAlpha = textAlpha;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        const firstVisCol = Math.max(0, Math.floor((q1ClipLeft - rectLeft) / cellW));
        const lastVisCol = Math.min(TOTAL_COLS - 1, Math.ceil((q1ClipRight - rectLeft) / cellW));
        const firstVisRow = Math.max(0, Math.floor((rectBottom - q1ClipBottom) / cellH));
        const lastVisRow = Math.min(TOTAL_ROWS - 1, Math.ceil((rectBottom - q1ClipTop) / cellH));

        for (let c = firstVisCol; c <= lastVisCol; c++) {
          const cx = rectLeft + (c + 0.5) * cellW;
          const globalCol1Based = tx * TOTAL_COLS + c + 1;
          for (let r = firstVisRow; r <= lastVisRow; r++) {
            const cy = rectBottom - (r + 0.5) * cellH;
            const val = getMaster360CellValue(globalCol1Based, r + 1);
            ctx.fillText(String(val), cx, cy);
          }
        }
      }
    }
  }

  // =========================================================================
  // 6. TOP X-AXIS HEADER BOX (Batched dividers + HiDPI snapped borders + HUD clearance)
  // =========================================================================
  const safeTopHudBand = q1ClipTop + 44; // Keeps pinned header clear of fixed #gann-drafting-toolbar
  const hudRightSafeX = q1ClipRight - 336;
  const topBoxTop = Math.max(safeTopHudBand + 18, overallTop - topHdrH);
  const topBoxBottom = topBoxTop + topHdrH;
  const showTopHeader = cellW >= 10;

  if (showTopHeader) {
    ctx.save();
    ctx.globalAlpha = chromeAlpha;
    ctx.fillStyle = paperBg;
    const visBoxLeft = Math.max(q1ClipLeft, overallLeft);
    const visBoxRight =
      topBoxTop < q1ClipTop + 88
        ? Math.min(hudRightSafeX, overallRight)
        : Math.min(q1ClipRight, overallRight);
    if (visBoxRight > visBoxLeft) {
      ctx.fillRect(visBoxLeft, topBoxTop, visBoxRight - visBoxLeft, topHdrH);
    }

    const sLeft = Math.round(overallLeft) + 0.5;
    const sRight = Math.round(overallRight) + 0.5;
    const sTop = Math.round(topBoxTop) + 0.5;
    const sBot = Math.round(topBoxBottom) + 0.5;
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 1.0;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(sLeft, sTop);
    ctx.lineTo(sRight, sTop);
    ctx.moveTo(sLeft, sBot);
    ctx.lineTo(sRight, sBot);
    ctx.moveTo(sLeft, sTop);
    ctx.lineTo(sLeft, sBot);
    ctx.moveTo(sRight, sTop);
    ctx.lineTo(sRight, sBot);
    ctx.stroke();

    const hdrFont = Math.max(8, Math.min(11.5, Math.floor(cellW * 0.36)));
    const midY = topBoxTop + topHdrH / 2;

    // Batch vertical dividers into 3 stroke paths (Blue, Cyan-Teal thirds, Crimson 180°/360°) (P1-6, P2-3)
    const blueXs: number[] = [];
    const thirdXs: number[] = [];
    const crimsonXs: number[] = [];
    for (let tx = 0; tx < tRep; tx++) {
      const tileLeft = overallLeft + tx * singleTileW;
      if (tileLeft + singleTileW < q1ClipLeft - 10 || tileLeft > q1ClipRight + 10) continue;
      for (let c = 1; c <= TOTAL_COLS; c++) {
        const x = Math.round(tileLeft + c * cellW) + 0.5;
        if (x < q1ClipLeft - 4 || x > q1ClipRight + 4) continue;
        if (c === 6 || c === 12) crimsonXs.push(x);
        else if (c === 4 || c === 8) thirdXs.push(x);
        else blueXs.push(x);
      }
    }
    const drawTickBatch = (xs: number[], color: string, width: number) => {
      if (xs.length === 0) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (const x of xs) {
        ctx.moveTo(x, sTop);
        ctx.lineTo(x, sBot);
      }
      ctx.stroke();
    };
    drawTickBatch(blueXs, vertColor, 0.9);
    drawTickBatch(thirdXs, thirdColor, 1.5);
    drawTickBatch(crimsonXs, accentMid, 1.6);

    ctx.font = `bold ${hdrFont}px 'Courier New', Courier, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let tx = 0; tx < tRep; tx++) {
      const tileLeft = overallLeft + tx * singleTileW;
      if (tileLeft + singleTileW < q1ClipLeft - 10 || tileLeft > q1ClipRight + 10) continue;
      for (let c = 0; c < TOTAL_COLS; c++) {
        const cx = tileLeft + (c + 0.5) * cellW;
        if (cx < q1ClipLeft - 10 || cx > q1ClipRight + 10) continue;
        if (topBoxTop < q1ClipTop + 88 && cx > hudRightSafeX - 8) continue;
        const colLabel = String((c % 12) + 1);
        ctx.save();
        ctx.translate(cx, midY);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = c === 5 || c === 11 ? accentMid : c === 3 || c === 7 ? thirdColor : vertColor;
        ctx.fillText(colLabel, 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // Title banner with anchor label & compact legend — avoids top-left toolbar & top-right 1/8" HUD (P1-4, P1-8)
  const repTag = tRep > 1 || pRep > 1 ? ` • ${tRep}×${pRep}` : "";
  const dirTag = direction === "DOWN" ? " ↓" : " ↑";
  const fullTitle = `Master 360° ${scaleFactor}×${repTag}${dirTag} • ${anchor.anchorLabel} | □:Emerald ━H:Brown ┃V:Blue ╋1/3:Cyan ╳45°:Orange ╋180°:Red`;
  const compactTitle = `Master 360° ${scaleFactor}×${repTag}${dirTag} • ${anchor.anchorLabel}`;
  ctx.save();
  ctx.font = "bold 9.5px 'Courier New', Courier, monospace";
  const th = 15;
  const titleY = showTopHeader
    ? Math.max(safeTopHudBand, topBoxTop - th - 2)
    : Math.max(safeTopHudBand, overallTop - th - 2);
  const maxBannerRight = titleY <= q1ClipTop + 88 ? hudRightSafeX - 6 : q1ClipRight - 8;
  const availBannerW = Math.max(120, maxBannerRight - (q1ClipLeft + 8));
  let titleText = fullTitle;
  let tw = ctx.measureText(titleText).width + 12;
  if (tw > availBannerW) {
    titleText = compactTitle;
    tw = ctx.measureText(titleText).width + 12;
  }
  const titleX = Math.max(
    q1ClipLeft + 8,
    Math.min(maxBannerRight - tw, overallLeft + Math.max(0, (overallW - tw) / 2))
  );
  const sTitleX = Math.round(titleX) + 0.5;
  const sTitleY = Math.round(titleY) + 0.5;
  ctx.globalAlpha = chromeAlpha;
  ctx.fillStyle = "rgba(250, 249, 245, 0.95)";
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 1;
  ctx.fillRect(titleX, titleY, tw, th);
  ctx.strokeRect(sTitleX, sTitleY, Math.round(tw), th);
  ctx.fillStyle = inkColor;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(titleText, titleX + 6, titleY + th / 2 + 0.5);
  ctx.restore();

  // =========================================================================
  // 7. LEFT Y-AXIS MARGIN BOX (Repeats cleanly for every 360° vertical cycle + live ₹ harmonic ticks)
  // =========================================================================
  if (cellH >= 6) {
    const yAxisLeft = Math.max(q1ClipLeft + 2, overallLeft - yAxisW);
    const yAxisRight = yAxisLeft + yAxisW;
    const sYLeft = Math.round(yAxisLeft) + 0.5;
    const sYRight = Math.round(yAxisRight) + 0.5;
    const sOverallTop = Math.round(overallTop) + 0.5;
    const sOverallBot = Math.round(overallBottom) + 0.5;

    ctx.save();
    ctx.globalAlpha = chromeAlpha;
    ctx.fillStyle = paperBg;
    const visTop = Math.max(q1ClipTop, overallTop);
    const visBot = Math.min(q1ClipBottom, overallBottom);
    if (visBot > visTop) {
      ctx.fillRect(yAxisLeft, visTop, yAxisW, visBot - visTop);
    }

    // HiDPI-snapped outer frame of the full Y-axis strip (P2-1)
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(sYLeft, sOverallTop);
    ctx.lineTo(sYRight, sOverallTop);
    ctx.moveTo(sYLeft, sOverallBot);
    ctx.lineTo(sYRight, sOverallBot);
    ctx.moveTo(sYLeft, sOverallTop);
    ctx.lineTo(sYLeft, sOverallBot);
    ctx.moveTo(sYRight, sOverallTop);
    ctx.lineTo(sYRight, sOverallBot);
    ctx.stroke();

    const rowFont = Math.max(7, Math.min(10, Math.floor(cellH * 0.68)));
    const outerFont = Math.max(8, Math.min(11, rowFont + 1));

    for (let ty = 0; ty < pRep; ty++) {
      const tileBottom =
        direction === "DOWN"
          ? overallTop + (ty + 1) * singleTileH
          : overallBottom - ty * singleTileH;
      const tileTop = tileBottom - singleTileH;
      if (tileBottom < q1ClipTop - 10 || tileTop > q1ClipBottom + 10) continue;

      const tilePriceLo =
        direction === "DOWN"
          ? geomPriceHigh - (ty + 1) * tilePriceSpan
          : geomPriceLow + ty * tilePriceSpan;

      // 360° cycle boundary seam on the Y-axis strip (snapped) (P2-1)
      if (ty > 0) {
        const seamY = Math.round(direction === "DOWN" ? tileTop : tileBottom) + 0.5;
        ctx.globalAlpha = heavyAlpha;
        ctx.beginPath();
        ctx.strokeStyle = accentMid;
        ctx.lineWidth = 1.8;
        ctx.moveTo(sYLeft, seamY);
        ctx.lineTo(sYRight, seamY);
        ctx.stroke();
      }

      // Light horizontal extensions for 30° outer-unit boundaries (even rows, Brown)
      ctx.strokeStyle = horizColor;
      ctx.lineWidth = 0.85;
      ctx.globalAlpha = fineAlpha;
      ctx.beginPath();
      for (let r = 2; r < TOTAL_ROWS; r += 2) {
        if (r % 6 === 0 || r === 8 || r === 16) continue;
        const y = Math.round(tileBottom - r * cellH) + 0.5;
        if (y < q1ClipTop - 2 || y > q1ClipBottom + 2) continue;
        ctx.moveTo(sYLeft, y);
        ctx.lineTo(sYRight, y);
      }
      ctx.stroke();

      // Rule of Thirds (rows 8, 16) in Deep Cyan-Teal
      ctx.globalAlpha = heavyAlpha;
      ctx.strokeStyle = thirdColor;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      for (const r of [8, 16]) {
        const y = Math.round(tileBottom - r * cellH) + 0.5;
        if (y < q1ClipTop - 2 || y > q1ClipBottom + 2) continue;
        ctx.moveTo(sYLeft, y);
        ctx.lineTo(sYRight, y);
      }
      ctx.stroke();

      // Batched Quarter horizontal extensions (rows 6 & 18 in Brown, row 12 in Crimson)
      ctx.strokeStyle = horizColor;
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      for (const r of [6, 18]) {
        const y = Math.round(tileBottom - r * cellH) + 0.5;
        if (y < q1ClipTop - 2 || y > q1ClipBottom + 2) continue;
        ctx.moveTo(sYLeft, y);
        ctx.lineTo(sYRight, y);
      }
      ctx.stroke();

      {
        const y12 = Math.round(tileBottom - 12 * cellH) + 0.5;
        if (y12 >= q1ClipTop - 2 && y12 <= q1ClipBottom + 2) {
          ctx.strokeStyle = accentMid;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(sYLeft, y12);
          ctx.lineTo(sYRight, y12);
          ctx.stroke();
        }
      }

      // Short horizontal mid-pair divider ticks — explicitly reset to hairlineAlpha (P2-4)
      ctx.globalAlpha = hairlineAlpha;
      ctx.strokeStyle = horizFineColor;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      for (let r = 1; r < TOTAL_ROWS; r += 2) {
        const y = Math.round(tileBottom - r * cellH) + 0.5;
        if (y < q1ClipTop - 2 || y > q1ClipBottom + 2) continue;
        ctx.moveTo(yAxisRight - yAxisW * 0.40, y);
        ctx.lineTo(sYRight, y);
      }
      ctx.stroke();

      // Inner 1..24 numbers + Harmonic Fractions (1/8..7/8) — explicitly set textAlpha (P2-4)
      ctx.globalAlpha = textAlpha;
      for (let r = 0; r < TOTAL_ROWS; r++) {
        const rowNum = r + 1;
        const cy = tileBottom - (r + 0.5) * cellH;
        if (cy < q1ClipTop - 6 || cy > q1ClipBottom + 6) continue;

        ctx.font = `bold ${rowFont}px 'Courier New', Courier, monospace`;
        ctx.fillStyle = inkColor;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(String(rowNum), yAxisRight - 4, cy);

        const frac = ROW_FRACTIONS[rowNum];
        if (frac) {
          ctx.fillStyle =
            rowNum === 12
              ? accentMid
              : rowNum === 8 || rowNum === 16
              ? thirdColor
              : horizColor;
          ctx.textAlign = "center";
          ctx.fillText(frac, yAxisLeft + yAxisW * 0.44, cy);
        }
      }

      // Outer 1..12 pair numbers
      ctx.font = `bold ${outerFont}px 'Courier New', Courier, monospace`;
      ctx.fillStyle = inkColor;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let pair = 0; pair < 12; pair++) {
        const pairCy = tileBottom - (pair * 2 + 1) * cellH;
        if (pairCy < q1ClipTop - 8 || pairCy > q1ClipBottom + 8) continue;
        ctx.fillText(String(pair + 1), yAxisLeft + yAxisW * 0.16, pairCy);
      }

      // Live ₹ harmonic price callouts at 0, 1/4, 1/2, 3/4, 360° (skipping < ₹0 in DOWN mode) (P1-8)
      if (singleTileH >= 140) {
        ctx.font = "bold 8px 'Courier New', Courier, monospace";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        for (const r of [0, 6, 12, 18, 24]) {
          const priceVal = tilePriceLo + (r / TOTAL_ROWS) * tilePriceSpan;
          if (!Number.isFinite(priceVal) || priceVal < 0) continue;
          const py = tileBottom - r * cellH;
          if (py < q1ClipTop + 8 || py > q1ClipBottom - 8) continue;
          const label = formatCompactInr(priceVal);
          const lx = Math.max(q1ClipLeft + 4, overallLeft + 4);
          if (lx > q1ClipRight - 48) continue;
          ctx.fillStyle = r === 12 || r === 24 ? accentMid : horizColor;
          ctx.fillText(label, lx, py - (r === 24 ? -7 : 7));
        }
      }
    }
    ctx.restore();
  }

  // =========================================================================
  // 8. BOTTOM X-AXIS FOOTER BOX (Batched dividers + closing border + 360° seam fix + live Date/HH:MM ticks)
  // =========================================================================
  if (cellW >= 10) {
    const botBoxTop = Math.min(q1ClipBottom - botHdrH - 2, overallBottom);
    const botBoxBottom = botBoxTop + botHdrH;
    const sLeft = Math.round(overallLeft) + 0.5;
    const sRight = Math.round(overallRight) + 0.5;
    const sBotTop = Math.round(botBoxTop) + 0.5;
    const sBotBot = Math.round(botBoxBottom) + 0.5;

    ctx.save();
    ctx.globalAlpha = chromeAlpha;
    ctx.fillStyle = paperBg;
    const visBoxLeft = Math.max(q1ClipLeft, overallLeft);
    const visBoxRight = Math.min(q1ClipRight, overallRight);
    if (visBoxRight > visBoxLeft) {
      ctx.fillRect(visBoxLeft, botBoxTop, visBoxRight - visBoxLeft, botHdrH);
    }

    // Closed HiDPI-snapped top & bottom footer frame (P2-1, P2-2)
    ctx.strokeStyle = inkColor;
    ctx.setLineDash([]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(sLeft, sBotTop);
    ctx.lineTo(sRight, sBotTop);
    ctx.moveTo(sLeft, sBotBot);
    ctx.lineTo(sRight, sBotBot);
    ctx.stroke();

    const degFont = Math.max(7.5, Math.min(10.5, Math.floor(cellW * 0.30)));
    const midY = botBoxTop + botHdrH / 2;

    // Batch footer vertical dividers; start at c = (tx === 0 ? 0 : 1) so tile tx never overwrites tile tx-1's Crimson 360° seam (P1-6, P2-2)
    const thinBlue: number[] = [];
    const heavyBlue: number[] = [];
    const thirdXs: number[] = [];
    const crimsonXs: number[] = [];
    for (let tx = 0; tx < tRep; tx++) {
      const tileLeft = overallLeft + tx * singleTileW;
      if (tileLeft + singleTileW < q1ClipLeft - 10 || tileLeft > q1ClipRight + 10) continue;
      const startC = tx === 0 ? 0 : 1;
      for (let c = startC; c <= TOTAL_COLS; c++) {
        const x = Math.round(tileLeft + c * cellW) + 0.5;
        if (x < q1ClipLeft - 4 || x > q1ClipRight + 4) continue;
        if (c === 6 || c === 12) crimsonXs.push(x);
        else if (c === 4 || c === 8) thirdXs.push(x);
        else if (c === 0 || c === 3 || c === 9) heavyBlue.push(x);
        else thinBlue.push(x);
      }
    }
    const drawBotBatch = (xs: number[], color: string, width: number) => {
      if (xs.length === 0) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (const x of xs) {
        ctx.moveTo(x, sBotTop);
        ctx.lineTo(x, sBotBot);
      }
      ctx.stroke();
    };
    drawBotBatch(thinBlue, vertColor, 1.0);
    drawBotBatch(heavyBlue, vertColor, 1.7);
    drawBotBatch(thirdXs, thirdColor, 1.7);
    drawBotBatch(crimsonXs, accentMid, 1.8);

    ctx.font = `bold ${degFont}px 'Courier New', Courier, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let lastDateLabelX = -Infinity;
    for (let tx = 0; tx < tRep; tx++) {
      const tileLeft = overallLeft + tx * singleTileW;
      if (tileLeft + singleTileW < q1ClipLeft - 10 || tileLeft > q1ClipRight + 10) continue;
      for (let c = 0; c < TOTAL_COLS; c++) {
        const cx = tileLeft + (c + 0.5) * cellW;
        if (cx < q1ClipLeft - 10 || cx > q1ClipRight + 10) continue;
        const spec = BOTTOM_COL_LABELS[c % 12];
        ctx.save();
        ctx.translate(cx, midY);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = c === 5 || c === 11 ? accentMid : c === 3 || c === 7 ? thirdColor : vertColor;
        ctx.fillText(`${spec.deg} ${spec.frac}`, 0, 0);
        ctx.restore();
      }

      // Live timeframe-aligned Date / Intraday HH:MM ticks at 90°/180°/270°/360° columns (P1-8)
      if (candles.length > 0 && singleTileW >= 160) {
        ctx.font = "bold 8px 'Courier New', Courier, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        for (const c of [3, 6, 9, 12]) {
          const x = tileLeft + c * cellW;
          if (x < q1ClipLeft + 24 || x > q1ClipRight - 24) continue;
          if (x - lastDateLabelX < 56) continue;
          const colIdx = Math.round(baseColStart + tx * tileGridCols + c * gridColsPerChartCol);
          const resolved = resolveDateForGridCol(candles, colIdx, timePerUnit);
          const label = formatTickDateLabel(resolved, isHtf);
          if (!label) continue;
          ctx.fillStyle = c === 6 || c === 12 ? accentMid : vertColor;
          ctx.fillText(label, x, botBoxTop - 11);
          lastDateLabelX = x;
        }
        ctx.font = `bold ${degFont}px 'Courier New', Courier, monospace`;
        ctx.textBaseline = "middle";
      }
    }
    ctx.restore();
  }

  ctx.restore();
}
