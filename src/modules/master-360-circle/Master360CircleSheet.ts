import { CandleData, ManualSeedPoint, Point2D } from "../../types/gann";
import { resolveAngleDisplayCol } from "../custom-angles";

/**
 * INTEGRATED MASTER SHEET: Master Chart 360 Circle (W.D. Gann Master 360° Square of 12 Chart)
 *
 * Exact visual and mathematical replica of W.D. Gann's Page 401 "Master 360° Circle Chart":
 * - 18 columns total per sheet tile (12 columns for Cycle 1: 1..12 / 30°..360°, 5 populated columns for Cycle 2:
 *   1..5 / 30°..150°, plus the 18th completion column so the 6th 3-column block closes cleanly on the right border).
 * - 24 inner rows (1..24, 15° each = 360°), paired into 12 outer units (1..12, 30° each) with horizontal pair-divider ticks.
 * - Exact cell values: value(col, row) = (col - 1) * 360 + row * 15 (15 to 6120).
 * - Exact inner geometry:
 *   - Crisp continuous solid vertical lines for every 30° column and solid horizontal lines for every 30° outer row
 *     (forming an exact 3×3 square lattice inside every 90°×90° block) plus fine solid 15° inner-row lines.
 *   - Heavy quarter-cycle walls at rows 0, 6 (1/4), 12 (1/2), 18 (3/4), 24 (360°) and cols 0, 3, 6, 9, 12, 18.
 *   - Crisp 45° X-cross diagonals inside EVERY 3-column × 6-row (90° × 90°) block (all 24 blocks per tile),
 *     intersecting the 3×3 square grid corners cleanly.
 * - Edge-to-Edge Repeat Tiling (Add / Subtract):
 *   - Price Repeat (Y-axis, 1×–12×): After 360° on the Y-axis, stacks identical 360° vertical cycles seamlessly
 *     upward (+ / −) with repeating Y-axis 1..12 / 1..24 / fractional labels and zero stretching of Cycle 1.
 *   - Time Repeat (X-axis, 1×–12×): Extends identical sheets edge-to-edge East (+ / −) without stretching Cycle 1.
 *
 * Strictly attached to Quadrant I (+x >= 0, +y >= 0) and live ₹/sq scale.
 * Completely self-contained for easy removal.
 */

export type Master360ScaleFactor = 1 | 2 | 4 | 5;
export const MAX_MASTER_360_REPEAT = 12;

export interface Master360CircleConfig {
  enabled: boolean;
  opacity: number; // 0.15 to 0.60 (default 0.40)
  scaleFactor?: Master360ScaleFactor; // 1 (72×72), 2 (144×144), 4 (288×288), 5 (360×360)
  timeRepeat?: number;  // 1..12 edge-to-edge East cycles
  priceRepeat?: number; // 1..12 edge-to-edge North cycles (repeats Y-axis after 360°)
}

export const DEFAULT_MASTER_360_CIRCLE_CONFIG: Master360CircleConfig = {
  enabled: false,
  opacity: 0.40,
  scaleFactor: 1,
  timeRepeat: 1,
  priceRepeat: 1,
};

export const MASTER_360_SCALE_OPTIONS: readonly Master360ScaleFactor[] = [1, 2, 4, 5];

export function clampMaster360Opacity(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_MASTER_360_CIRCLE_CONFIG.opacity;
  return Math.max(0.15, Math.min(0.60, Math.round(val * 100) / 100));
}

export function clampMaster360ScaleFactor(val: number | undefined): Master360ScaleFactor {
  if (val === 2 || val === 4 || val === 5) return val;
  return 1;
}

export function clampMaster360Repeat(val: number | undefined): number {
  if (!Number.isFinite(val)) return 1;
  return Math.max(1, Math.min(MAX_MASTER_360_REPEAT, Math.round(val as number)));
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
 * for 1-based column (1..17) and 1-based inner row (1..24, bottom to top).
 */
export function getMaster360CellValue(col1Based: number, row1Based: number): number {
  return (col1Based - 1) * 360 + row1Based * 15;
}

/**
 * Resolves a read-only Quadrant I anchor (col >= 0, price >= 0) without ever mutating manual seeds.
 */
function resolveMaster360Anchor(params: {
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  candles: CandleData[];
  timePerUnit?: string;
}): { anchorCol: number; anchorPrice: number; anchorLabel: string } | null {
  const { lowestSeed, highestSeed, candles, timePerUnit = "1D" } = params;

  if (lowestSeed) {
    const col = lowestSeed.date
      ? resolveAngleDisplayCol(lowestSeed.date, lowestSeed.gridCol, candles, timePerUnit)
      : Math.max(0, lowestSeed.gridCol);
    return {
      anchorCol: Math.max(0, col),
      anchorPrice: Math.max(0, lowestSeed.price),
      anchorLabel: `Low Seed (${lowestSeed.date})`,
    };
  }

  if (highestSeed) {
    const col = highestSeed.date
      ? resolveAngleDisplayCol(highestSeed.date, highestSeed.gridCol, candles, timePerUnit)
      : Math.max(0, highestSeed.gridCol);
    return {
      anchorCol: Math.max(0, col),
      anchorPrice: Math.max(0, highestSeed.price),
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
    anchorLabel: `Swing Low (${best.timestamp.slice(0, 10)})`,
  };
}

/**
 * Renders the exact replica of W.D. Gann's "Master 360° Circle Chart" strictly inside Quadrant I
 * (+x >= 0, +y >= 0), scaled 1:1 with the active ₹/sq and 1/8-inch K&E baseUnit, with optional
 * edge-to-edge Time (X) and Price (Y, repeating after 360°) cycle tiling.
 */
export function renderMaster360CircleSheet(params: {
  ctx: CanvasRenderingContext2D;
  config: Master360CircleConfig;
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

  const anchor = resolveMaster360Anchor({ lowestSeed, highestSeed, candles, timePerUnit });
  if (!anchor) return;

  const safePpu = Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25.0;
  const opacity = clampMaster360Opacity(config.opacity);
  const scaleFactor = clampMaster360ScaleFactor(config.scaleFactor);
  const tRep = clampMaster360Repeat(config.timeRepeat);
  const pRep = clampMaster360Repeat(config.priceRepeat);

  const gridColsPerChartCol = BASE_GRID_COLS_PER_CHART_COL * scaleFactor;
  const gridRowsPerChartRow = BASE_GRID_ROWS_PER_CHART_ROW * scaleFactor;
  const tileGridCols = TOTAL_COLS * gridColsPerChartCol;
  const tilePriceSpan = TOTAL_ROWS * gridRowsPerChartRow * safePpu;

  const baseColStart = Math.max(0, anchor.anchorCol);
  const basePriceLow = Math.max(0, anchor.anchorPrice);

  const overallColEnd = baseColStart + tileGridCols * tRep;
  const overallPriceHigh = basePriceLow + tilePriceSpan * pRep;

  const outerBL = worldToScreen(baseColStart * baseUnit, priceToWorldY(basePriceLow));
  const outerTR = worldToScreen(overallColEnd * baseUnit, priceToWorldY(overallPriceHigh));

  const overallLeft = outerBL.x;
  const overallRight = outerTR.x;
  const overallTop = outerTR.y;
  const overallBottom = outerBL.y;
  const overallW = overallRight - overallLeft;
  const overallH = overallBottom - overallTop;

  const q1ClipRight = q1ClipLeft + q1ClipWidth;
  const q1ClipBottom = q1ClipTop + q1ClipHeight;

  if (
    overallW < 10 ||
    overallH < 10 ||
    overallRight < q1ClipLeft - 80 ||
    overallLeft > q1ClipRight + 80 ||
    overallBottom < q1ClipTop - 80 ||
    overallTop > q1ClipBottom + 80
  ) {
    return;
  }

  const singleTileW = overallW / tRep;
  const singleTileH = overallH / pRep;
  const cellW = singleTileW / TOTAL_COLS;
  const cellH = singleTileH / TOTAL_ROWS;

  // High-Contrast 5-Channel Drafting Color Hierarchy (zero purple, crisp contrast on K&E drafting paper):
  const inkColor = "#0F172A";       // Deep Charcoal for cell numbers & neutral text
  const horizFineColor = "#A16207"; // Warm Ochre-Brown for 15° inner horizontal price lines
  const horizColor = "#78350F";     // Deep Espresso Brown for 30° / 90° / 270° horizontal price lines
  const vertColor = "#1D4ED8";      // Vibrant Royal Blue for 30° / 90° / 180° / 270° vertical time lines
  const thirdColor = "#0E7490";     // Deep Cyan-Teal for Rule of Thirds (1/3 & 2/3) on BOTH X (cols 4, 8) and Y (rows 8, 16)
  const diagColor = "#EA580C";      // Vibrant Burnt Orange for ALL 45° Inner X-Cross Angles
  const accentMid = "#DC2626";      // Bright Crimson Red for 180° (1/2) & 360° (□0) center/seam accents
  const outerBoxColor = "#047857";  // Unique Deep Forest Emerald for the 360° Square Outer Box Frame
  const paperBg = "rgba(250, 249, 245, 0.94)";

  const fillAlpha = opacity * 0.08;
  const hairlineAlpha = Math.min(0.84, Math.max(0.48, opacity * 1.45));
  const fineAlpha = Math.min(0.95, Math.max(0.68, opacity * 1.95));
  const heavyAlpha = Math.min(1.0, Math.max(0.84, opacity * 2.25));
  const diagAlpha = Math.min(0.98, Math.max(0.76, opacity * 2.10));
  const textAlpha = Math.min(0.98, Math.max(0.78, opacity * 2.15));

  const yAxisW = Math.max(54, Math.min(82, cellW * 1.65));
  const topHdrH = Math.max(20, Math.min(34, cellH * 1.55));
  const botHdrH = Math.max(46, Math.min(72, cellH * 3.10));

  ctx.save();
  // Clip strictly to Quadrant I plot region (never bleeds into negative X/Y or main rulers)
  ctx.beginPath();
  ctx.rect(q1ClipLeft, q1ClipTop, q1ClipWidth, q1ClipHeight);
  ctx.clip();

  // =========================================================================
  // RENDER EACH IDENTICAL EDGE-TO-EDGE TILE (tx = East Time, ty = North 360° Price Cycle)
  // =========================================================================
  for (let ty = 0; ty < pRep; ty++) {
    const pLo = basePriceLow + ty * tilePriceSpan;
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
        rectW < 4 ||
        rectH < 4 ||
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

      // 2. Color-Coded Pixel-Snapped Continuous Solid Internal Gridlines
      // 2a. Continuous SOLID VERTICAL lines (Vibrant Royal Blue) for internal 30° columns (excluding heavy 3,6,9,12 & thirds 4,8)
      ctx.strokeStyle = vertColor;
      ctx.globalAlpha = fineAlpha;
      ctx.lineWidth = 1.35;
      ctx.setLineDash([]);
      ctx.beginPath();
      for (let c = 1; c < TOTAL_COLS; c++) {
        if (c === 3 || c === 6 || c === 9 || c === 12 || c === 4 || c === 8) continue;
        const x = Math.round(rectLeft + c * cellW) + 0.5;
        ctx.moveTo(x, rectTop);
        ctx.lineTo(x, rectBottom);
      }
      ctx.stroke();

      // 2b. Continuous SOLID HORIZONTAL lines (Deep Espresso Brown) for 30° outer-unit rows (excluding heavy 6,12,18 & thirds 8,16)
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

      // 2c. Continuous SOLID fine HORIZONTAL lines (Warm Ochre-Brown) for every 15° inner-row boundary (odd rows)
      ctx.strokeStyle = horizFineColor;
      ctx.globalAlpha = hairlineAlpha;
      ctx.lineWidth = 0.9;
      ctx.setLineDash([]);
      ctx.beginPath();
      for (let r = 1; r < TOTAL_ROWS; r += 2) {
        const y = Math.round(rectBottom - r * cellH) + 0.5;
        ctx.moveTo(rectLeft, y);
        ctx.lineTo(rectRight, y);
      }
      ctx.stroke();

      // 2d. Rule of Thirds (1/3 & 2/3) — DISTINCT Deep Cyan-Teal on BOTH X-axis (cols 4, 8) and Y-axis (rows 8, 16)
      ctx.strokeStyle = thirdColor;
      ctx.globalAlpha = heavyAlpha;
      ctx.lineWidth = 2.0;
      ctx.setLineDash([]);
      ctx.beginPath();
      // Vertical 1/3 (col 4 = 120°) & 2/3 (col 8 = 240°)
      for (const c of [4, 8]) {
        const x = Math.round(rectLeft + c * cellW) + 0.5;
        ctx.moveTo(x, rectTop);
        ctx.lineTo(x, rectBottom);
      }
      // Horizontal 1/3 (row 8 = 120°) & 2/3 (row 16 = 240°)
      for (const r of [8, 16]) {
        const y = Math.round(rectBottom - r * cellH) + 0.5;
        ctx.moveTo(rectLeft, y);
        ctx.lineTo(rectRight, y);
      }
      ctx.stroke();

      // 3. Heavy Quarter-Cycle Walls (90°, 180°, 270°) + Unique Deep Emerald 360° Outer Square Box
      ctx.setLineDash([]);
      ctx.globalAlpha = heavyAlpha;

      // Heavy internal vertical quarter walls (Royal Blue): Col 3 (90°), Col 6 (180°), Col 9 (270°)
      for (const c of [3, 6, 9]) {
        const x = Math.round(rectLeft + c * cellW) + 0.5;
        ctx.beginPath();
        ctx.strokeStyle = vertColor;
        ctx.lineWidth = 2.0;
        ctx.moveTo(x, rectTop);
        ctx.lineTo(x, rectBottom);
        ctx.stroke();
      }

      // Heavy internal horizontal quarter walls (Brown): Row 6 (1/4), Row 12 (1/2 in Crimson), Row 18 (3/4)
      for (const r of [6, 12, 18]) {
        const y = Math.round(rectBottom - r * cellH) + 0.5;
        ctx.beginPath();
        ctx.strokeStyle = r === 12 ? accentMid : horizColor;
        ctx.lineWidth = r === 12 ? 2.4 : 2.0;
        ctx.moveTo(rectLeft, y);
        ctx.lineTo(rectRight, y);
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

      // 4. EXACT INNER ANGLES (Vibrant Burnt Orange): Crisp 45° X-Cross Diagonals inside EVERY 3-col × 6-row block
      ctx.save();
      ctx.beginPath();
      ctx.rect(rectLeft, rectTop, rectW, rectH);
      ctx.clip();

      ctx.strokeStyle = diagColor;
      ctx.globalAlpha = diagAlpha;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([]);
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
      ctx.restore();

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
  // 6. TOP X-AXIS HEADER BOX (Repeats across all horizontal Time tiles)
  // =========================================================================
  const topBoxTop = Math.max(q1ClipTop + 18, overallTop - topHdrH);
  const topBoxBottom = topBoxTop + topHdrH;
  if (cellW >= 10) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.95, opacity + 0.42);
    ctx.fillStyle = paperBg;
    const visBoxLeft = Math.max(q1ClipLeft, overallLeft);
    const visBoxRight = Math.min(q1ClipRight, overallRight);
    if (visBoxRight > visBoxLeft) {
      ctx.fillRect(visBoxLeft, topBoxTop, visBoxRight - visBoxLeft, topHdrH);
    }

    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 1.0;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(overallLeft, topBoxTop);
    ctx.lineTo(overallRight, topBoxTop);
    ctx.moveTo(overallLeft, topBoxBottom);
    ctx.lineTo(overallRight, topBoxBottom);
    ctx.moveTo(overallLeft, topBoxTop);
    ctx.lineTo(overallLeft, topBoxBottom);
    ctx.moveTo(overallRight, topBoxTop);
    ctx.lineTo(overallRight, topBoxBottom);
    ctx.stroke();

    const hdrFont = Math.max(8, Math.min(11.5, Math.floor(cellW * 0.36)));
    const midY = topBoxTop + topHdrH / 2;

    for (let tx = 0; tx < tRep; tx++) {
      const tileLeft = overallLeft + tx * singleTileW;
      if (tileLeft + singleTileW < q1ClipLeft - 10 || tileLeft > q1ClipRight + 10) continue;

      for (let c = 1; c <= TOTAL_COLS; c++) {
        const x = Math.round(tileLeft + c * cellW) + 0.5;
        if (x < q1ClipLeft - 4 || x > q1ClipRight + 4) continue;
        ctx.beginPath();
        ctx.strokeStyle = c === 12 ? accentMid : c === 4 || c === 8 ? thirdColor : vertColor;
        ctx.lineWidth = c === 4 || c === 8 || c === 12 ? 1.5 : 0.9;
        ctx.moveTo(x, topBoxTop);
        ctx.lineTo(x, topBoxBottom);
        ctx.stroke();
      }

      ctx.font = `bold ${hdrFont}px 'Courier New', Courier, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let c = 0; c < TOTAL_COLS; c++) {
        const cx = tileLeft + (c + 0.5) * cellW;
        if (cx < q1ClipLeft - 10 || cx > q1ClipRight + 10) continue;
        const colLabel = String((c % 12) + 1);
        ctx.save();
        ctx.translate(cx, midY);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = c === 11 ? accentMid : c === 3 || c === 7 ? thirdColor : vertColor;
        ctx.fillText(colLabel, 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // Title banner with compact color legend pinned cleanly above top header box
  const repTag = tRep > 1 || pRep > 1 ? ` • ${tRep}×${pRep}` : "";
  const titleText = `Master 360° Circle Chart ${scaleFactor}×${repTag} | □ Box:Emerald  ━ H:Brown  ┃ V:Blue  ╋ 1/3,2/3:Cyan  ╳ 45°:Orange  ━ 180°:Red`;
  ctx.save();
  ctx.font = "bold 9.5px 'Courier New', Courier, monospace";
  const tw = ctx.measureText(titleText).width + 12;
  const th = 15;
  const titleX = Math.max(
    q1ClipLeft + 8,
    Math.min(q1ClipRight - tw - 8, overallLeft + Math.max(0, (overallW - tw) / 2))
  );
  const titleY = Math.max(q1ClipTop + 2, topBoxTop - th - 2);
  ctx.globalAlpha = Math.min(0.96, opacity + 0.45);
  ctx.fillStyle = "rgba(250, 249, 245, 0.95)";
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 1;
  ctx.fillRect(titleX, titleY, tw, th);
  ctx.strokeRect(titleX, titleY, tw, th);
  ctx.fillStyle = inkColor;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(titleText, titleX + 6, titleY + th / 2 + 0.5);
  ctx.restore();

  // =========================================================================
  // 7. LEFT Y-AXIS MARGIN BOX (Repeats cleanly for every 360° vertical cycle ty = 0..pRep-1)
  // =========================================================================
  if (cellH >= 6) {
    const yAxisLeft = Math.max(q1ClipLeft + 2, overallLeft - yAxisW);
    const yAxisRight = yAxisLeft + yAxisW;

    ctx.save();
    ctx.globalAlpha = Math.min(0.95, opacity + 0.44);
    ctx.fillStyle = paperBg;
    const visTop = Math.max(q1ClipTop, overallTop);
    const visBot = Math.min(q1ClipBottom, overallBottom);
    if (visBot > visTop) {
      ctx.fillRect(yAxisLeft, visTop, yAxisW, visBot - visTop);
    }

    // Outer frame of the full Y-axis strip
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(yAxisLeft, overallTop);
    ctx.lineTo(yAxisRight, overallTop);
    ctx.moveTo(yAxisLeft, overallBottom);
    ctx.lineTo(yAxisRight, overallBottom);
    ctx.moveTo(yAxisLeft, overallTop);
    ctx.lineTo(yAxisLeft, overallBottom);
    ctx.moveTo(yAxisRight, overallTop);
    ctx.lineTo(yAxisRight, overallBottom);
    ctx.stroke();

    const rowFont = Math.max(7, Math.min(10, Math.floor(cellH * 0.68)));
    const outerFont = Math.max(8, Math.min(11, rowFont + 1));

    for (let ty = 0; ty < pRep; ty++) {
      const tileBottom = overallBottom - ty * singleTileH;
      const tileTop = tileBottom - singleTileH;
      if (tileBottom < q1ClipTop - 10 || tileTop > q1ClipBottom + 10) continue;

      // 360° cycle boundary seam on the Y-axis strip
      if (ty > 0) {
        ctx.beginPath();
        ctx.strokeStyle = accentMid;
        ctx.lineWidth = 1.8;
        ctx.moveTo(yAxisLeft, tileBottom);
        ctx.lineTo(yAxisRight, tileBottom);
        ctx.stroke();
      }

      // Light horizontal extensions for every 30° outer-unit boundary (even rows, Brown)
      ctx.strokeStyle = horizColor;
      ctx.lineWidth = 0.85;
      ctx.globalAlpha = fineAlpha;
      ctx.beginPath();
      for (let r = 2; r < TOTAL_ROWS; r += 2) {
        if (r % 6 === 0 || r === 8 || r === 16) continue;
        const y = Math.round(tileBottom - r * cellH) + 0.5;
        if (y < q1ClipTop - 2 || y > q1ClipBottom + 2) continue;
        ctx.moveTo(yAxisLeft, y);
        ctx.lineTo(yAxisRight, y);
      }
      ctx.stroke();

      // Rule of Thirds (1/3 = row 8, 2/3 = row 16) horizontal extensions in Deep Cyan-Teal
      ctx.globalAlpha = Math.min(0.96, opacity + 0.48);
      ctx.strokeStyle = thirdColor;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      for (const r of [8, 16]) {
        const y = Math.round(tileBottom - r * cellH) + 0.5;
        if (y < q1ClipTop - 2 || y > q1ClipBottom + 2) continue;
        ctx.moveTo(yAxisLeft, y);
        ctx.lineTo(yAxisRight, y);
      }
      ctx.stroke();

      // Heavy quarter horizontal extensions (rows 6, 12, 18)
      ctx.globalAlpha = Math.min(0.96, opacity + 0.48);
      for (const r of [6, 12, 18]) {
        const y = Math.round(tileBottom - r * cellH) + 0.5;
        if (y < q1ClipTop - 2 || y > q1ClipBottom + 2) continue;
        ctx.beginPath();
        ctx.strokeStyle = r === 12 ? accentMid : horizColor;
        ctx.lineWidth = r === 12 ? 1.8 : 1.35;
        ctx.moveTo(yAxisLeft, y);
        ctx.lineTo(yAxisRight, y);
        ctx.stroke();
      }

      // Short horizontal mid-pair divider ticks between (1|2), (3|4), ..., (23|24)
      ctx.strokeStyle = horizFineColor;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      for (let r = 1; r < TOTAL_ROWS; r += 2) {
        const y = Math.round(tileBottom - r * cellH) + 0.5;
        if (y < q1ClipTop - 2 || y > q1ClipBottom + 2) continue;
        ctx.moveTo(yAxisRight - yAxisW * 0.40, y);
        ctx.lineTo(yAxisRight, y);
      }
      ctx.stroke();

      // Inner 1..24 numbers + Harmonic Fractions (1/8..7/8)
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
    }
    ctx.restore();
  }

  // =========================================================================
  // 8. BOTTOM X-AXIS FOOTER BOX (Repeats across all horizontal Time tiles)
  // =========================================================================
  if (cellW >= 10) {
    const botBoxTop = Math.min(q1ClipBottom - botHdrH - 2, overallBottom);
    const botBoxBottom = botBoxTop + botHdrH;

    ctx.save();
    ctx.globalAlpha = Math.min(0.95, opacity + 0.44);
    ctx.fillStyle = paperBg;
    const visBoxLeft = Math.max(q1ClipLeft, overallLeft);
    const visBoxRight = Math.min(q1ClipRight, overallRight);
    if (visBoxRight > visBoxLeft) {
      ctx.fillRect(visBoxLeft, botBoxTop, visBoxRight - visBoxLeft, botHdrH);
    }

    ctx.strokeStyle = inkColor;
    ctx.setLineDash([]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(overallLeft, botBoxTop);
    ctx.lineTo(overallRight, botBoxTop);
    ctx.stroke();

    const degFont = Math.max(7.5, Math.min(10.5, Math.floor(cellW * 0.30)));
    const midY = botBoxTop + botHdrH / 2;

    for (let tx = 0; tx < tRep; tx++) {
      const tileLeft = overallLeft + tx * singleTileW;
      if (tileLeft + singleTileW < q1ClipLeft - 10 || tileLeft > q1ClipRight + 10) continue;

      for (let c = 0; c <= TOTAL_COLS; c++) {
        const x = Math.round(tileLeft + c * cellW) + 0.5;
        if (x < q1ClipLeft - 4 || x > q1ClipRight + 4) continue;
        ctx.beginPath();
        ctx.strokeStyle = c === 12 ? accentMid : c === 4 || c === 8 ? thirdColor : vertColor;
        ctx.lineWidth =
          c === 0 || c === 3 || c === 4 || c === 6 || c === 8 || c === 9 || c === 12 || c === TOTAL_COLS
            ? 1.7
            : 1.0;
        ctx.moveTo(x, botBoxTop);
        ctx.lineTo(x, botBoxBottom);
        ctx.stroke();
      }

      ctx.font = `bold ${degFont}px 'Courier New', Courier, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let c = 0; c < TOTAL_COLS; c++) {
        const cx = tileLeft + (c + 0.5) * cellW;
        if (cx < q1ClipLeft - 10 || cx > q1ClipRight + 10) continue;
        const spec = BOTTOM_COL_LABELS[c % 12];
        ctx.save();
        ctx.translate(cx, midY);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = c === 11 ? accentMid : c === 3 || c === 7 ? thirdColor : vertColor;
        ctx.fillText(`${spec.deg} ${spec.frac}`, 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  ctx.restore();
}
