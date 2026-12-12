import { CandleData, ManualSeedPoint, Point2D } from "../../types/gann";

/**
 * EXPERIMENTAL / ISOLATED MODULE: Master Chart 360 Circle (W.D. Gann Master 360° Square of 12 Chart)
 *
 * Exact visual and mathematical replica of W.D. Gann's Page 401 "Master 360° Circle Chart":
 * - 18 columns total (12 columns for Cycle 1: 1..12 / 30°..360°, 5 populated columns for Cycle 2: 1..5 / 30°..150°,
 *   plus the 18th completion column so the 6th 3-column block closes cleanly on the right border).
 * - 24 inner rows (1..24, 15° each = 360°), paired into 12 outer units (1..12, 30° each) with horizontal pair-divider ticks.
 * - Exact cell values: value(col, row) = (col - 1) * 360 + row * 15 (15 to 6120).
 * - Exact inner geometry:
 *   - Heavy horizontal quarter-cycle lines at rows 0, 6 (1/4), 12 (1/2), 18 (3/4), 24 (360°).
 *   - Heavy vertical quarter-cycle lines at cols 0, 3 (90°), 6 (180°), 9 (270°), 12 (360°), 18 (right border).
 *     (Col 15 remains a light internal divider inside the open Cycle-2 band, matching the reference sheet.)
 *   - Crisp 45° X-cross diagonals inside EVERY 3-column × 6-row (90° × 90°) block (all 6 × 4 = 24 blocks),
 *     forming continuous 45° Grand Diagonals and diamond lattices across the entire chart.
 * - Exact X-axis & Y-axis labeling:
 *   - Left Y-axis boxed margin: outer 1..12, harmonic fractions (1/8, 1/6, 1/4, 1/3, 1/2, 5/8, 2/3, 3/4, 7/8),
 *     short horizontal pair dividers, and inner 1..24.
 *   - Top X-axis boxed header: vertical column numbers 1..12, 1..5 + "Master 360° Circle Chart [TEST]" title.
 *   - Bottom X-axis boxed footer: vertical (90° CCW) degree & fraction labels (30° 1/12 .. 360° □0, repeating 30°..150°)
 *     with crisp vertical column divider walls.
 *
 * Strictly attached to Quadrant I (+x >= 0, +y >= 0) and live ₹/sq scale:
 * - At 1× scale: 1 column = 6 grid columns, 1 inner row = 3 grid rows (3 × ₹/sq) ->
 *   Every 3-col × 6-row (90°×90°) block is an exact 18×18 square on the 1:1 K&E grid (true 45° diagonals).
 * - Optional scale multiplier (1×, 2×, 4×, 5×) scales both X and Y isotropically (at 5×, 12 cols × 24 rows = 360×360).
 *
 * Completely self-contained for easy removal.
 */

export type Master360ScaleFactor = 1 | 2 | 4 | 5;

export interface Master360CircleConfig {
  enabled: boolean;
  opacity: number; // 0.15 to 0.60 (default 0.40)
  scaleFactor?: Master360ScaleFactor; // 1 (default 72×72), 2 (144×144), 4 (288×288), 5 (360×360)
}

export const DEFAULT_MASTER_360_CIRCLE_CONFIG: Master360CircleConfig = {
  enabled: false,
  opacity: 0.40,
  scaleFactor: 1,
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

// Reference chart grid structure (exact match to W.D. Gann Master 360° Circle Chart, Page 401)
const TOTAL_COLS = 18; // 12 (Cycle 1) + 5 (Cycle 2 populated) + 1 (Cycle 2 blank completion col)
const POPULATED_COLS = 17; // Columns 1..17 carry numbers 15..6120; Column 18 is blank like the reference
const TOTAL_ROWS = 24; // 24 inner rows (1..24, bottom to top)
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
}): { anchorCol: number; anchorPrice: number; anchorLabel: string } | null {
  const { lowestSeed, highestSeed, candles } = params;

  if (lowestSeed) {
    return {
      anchorCol: Math.max(0, lowestSeed.gridCol),
      anchorPrice: Math.max(0, lowestSeed.price),
      anchorLabel: `Low Seed (${lowestSeed.date})`,
    };
  }

  if (highestSeed) {
    return {
      anchorCol: Math.max(0, highestSeed.gridCol),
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
 * (+x >= 0, +y >= 0), scaled 1:1 with the active ₹/sq and 1/8-inch K&E baseUnit.
 */
export function renderMaster360CircleSheet(params: {
  ctx: CanvasRenderingContext2D;
  config: Master360CircleConfig;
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

  const anchor = resolveMaster360Anchor({ lowestSeed, highestSeed, candles });
  if (!anchor) return;

  const safePpu = Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25.0;
  const opacity = clampMaster360Opacity(config.opacity);
  const scaleFactor = clampMaster360ScaleFactor(config.scaleFactor);

  const gridColsPerChartCol = BASE_GRID_COLS_PER_CHART_COL * scaleFactor;
  const gridRowsPerChartRow = BASE_GRID_ROWS_PER_CHART_ROW * scaleFactor;

  const colStart = Math.max(0, anchor.anchorCol);
  const colEnd = colStart + TOTAL_COLS * gridColsPerChartCol;
  const priceLow = Math.max(0, anchor.anchorPrice);
  const priceHigh = priceLow + TOTAL_ROWS * gridRowsPerChartRow * safePpu;

  const pBL = worldToScreen(colStart * baseUnit, priceToWorldY(priceLow));
  const pTR = worldToScreen(colEnd * baseUnit, priceToWorldY(priceHigh));

  const rectLeft = pBL.x;
  const rectRight = pTR.x;
  const rectTop = pTR.y;
  const rectBottom = pBL.y;
  const rectW = rectRight - rectLeft;
  const rectH = rectBottom - rectTop;

  const q1ClipRight = q1ClipLeft + q1ClipWidth;
  const q1ClipBottom = q1ClipTop + q1ClipHeight;

  if (
    rectW < 10 ||
    rectH < 10 ||
    rectRight < q1ClipLeft - 80 ||
    rectLeft > q1ClipRight + 80 ||
    rectBottom < q1ClipTop - 80 ||
    rectTop > q1ClipBottom + 80
  ) {
    return;
  }

  const cellW = rectW / TOTAL_COLS;
  const cellH = rectH / TOTAL_ROWS;

  // Classic crisp charcoal-indigo drafting ink for authentic Gann transparency contrast
  const inkColor = "#1E1B4B";       // Deep Indigo-Charcoal for grid, borders & numbers
  const diagColor = "#312E81";      // Crisp Indigo for 45° X-cross inner angles
  const accentMid = "#991B1B";      // Subtle crimson for 1/2 (180°) & 360° □0 major axes
  const paperBg = "rgba(250, 249, 245, 0.90)";

  const fillAlpha = opacity * 0.10;
  const hairlineAlpha = Math.min(0.62, opacity * 0.95);
  const fineAlpha = Math.min(0.84, opacity * 1.45);
  const heavyAlpha = Math.min(0.96, opacity * 2.00);
  const diagAlpha = Math.min(0.94, opacity * 1.85);
  const textAlpha = Math.min(0.96, opacity * 2.05);

  // Axis margin box dimensions (proportional to cell size, bounded for crisp legibility)
  const yAxisW = Math.max(54, Math.min(82, cellW * 1.65));
  const topHdrH = Math.max(20, Math.min(34, cellH * 1.55));
  const botHdrH = Math.max(46, Math.min(72, cellH * 3.10));

  ctx.save();
  // Clip strictly to Quadrant I plot region (never bleeds into negative X/Y or main rulers)
  ctx.beginPath();
  ctx.rect(q1ClipLeft, q1ClipTop, q1ClipWidth, q1ClipHeight);
  ctx.clip();

  // 1. Subtle translucent vellum tint inside the 18×24 Master Chart body
  ctx.globalAlpha = fillAlpha;
  ctx.fillStyle = inkColor;
  ctx.fillRect(rectLeft, rectTop, rectW, rectH);

  // 2. Crisp Continuous Solid Internal Gridlines (matching the ruled 30°×30° squares & 15° rows on the reference)
  // 2a. Continuous SOLID vertical lines for every internal 30° column (cols 1..17 except heavy walls 3, 6, 9, 12)
  ctx.strokeStyle = inkColor;
  ctx.globalAlpha = fineAlpha;
  ctx.lineWidth = 0.95;
  ctx.setLineDash([]);
  ctx.beginPath();
  for (let c = 1; c < TOTAL_COLS; c++) {
    // Heavy vertical walls at 3, 6, 9, 12; col 15 stays a clean continuous line inside the Cycle-2 band
    if (c === 3 || c === 6 || c === 9 || c === 12) continue;
    const x = rectLeft + c * cellW;
    ctx.moveTo(x, rectTop);
    ctx.lineTo(x, rectBottom);
  }
  ctx.stroke();

  // 2b. Continuous SOLID horizontal lines for every 30° outer-unit boundary (even rows: 2, 4, 8, 10, 14, 16, 20, 22)
  // Together with the vertical column lines, these form the exact 3×3 square lattice inside each 90°×90° block,
  // intersecting the 45° X-cross diagonals cleanly at every (c, 2k) corner.
  ctx.beginPath();
  for (let r = 2; r < TOTAL_ROWS; r += 2) {
    if (r % 6 === 0) continue; // Heavy quarter lines drawn separately
    const y = rectBottom - r * cellH;
    ctx.moveTo(rectLeft, y);
    ctx.lineTo(rectRight, y);
  }
  ctx.stroke();

  // 2c. Continuous SOLID fine horizontal lines for every 15° inner-row boundary (odd rows: 1, 3, 5, ..., 23)
  ctx.globalAlpha = hairlineAlpha;
  ctx.lineWidth = 0.55;
  ctx.setLineDash([]);
  ctx.beginPath();
  for (let r = 1; r < TOTAL_ROWS; r += 2) {
    const y = rectBottom - r * cellH;
    ctx.moveTo(rectLeft, y);
    ctx.lineTo(rectRight, y);
  }
  ctx.stroke();

  // 3. Heavy Quarter-Cycle Borders & Outer Frame (90°, 180°, 270°, 360°)
  ctx.setLineDash([]);
  ctx.strokeStyle = inkColor;
  ctx.globalAlpha = heavyAlpha;
  ctx.lineWidth = 1.8;
  ctx.strokeRect(rectLeft, rectTop, rectW, rectH);

  // Heavy vertical quarter walls: Col 3 (90°), Col 6 (180°), Col 9 (270°), Col 12 (360° □0)
  for (const c of [3, 6, 9, 12]) {
    const x = rectLeft + c * cellW;
    ctx.beginPath();
    ctx.strokeStyle = c === 12 ? accentMid : inkColor;
    ctx.lineWidth = c === 12 ? 2.1 : 1.6;
    ctx.moveTo(x, rectTop);
    ctx.lineTo(x, rectBottom);
    ctx.stroke();
  }

  // Heavy horizontal quarter walls: Row 6 (1/4), Row 12 (1/2), Row 18 (3/4)
  for (const r of [6, 12, 18]) {
    const y = rectBottom - r * cellH;
    ctx.beginPath();
    ctx.strokeStyle = r === 12 ? accentMid : inkColor;
    ctx.lineWidth = r === 12 ? 1.95 : 1.6;
    ctx.moveTo(rectLeft, y);
    ctx.lineTo(rectRight, y);
    ctx.stroke();
  }

  // 4. EXACT INNER ANGLES: Crisp 45° X-Cross Diagonals inside EVERY 3-col × 6-row (90° × 90°) block
  // Covers all 6 horizontal blocks (0..3, 3..6, 6..9, 9..12, 12..15, 15..18) × 4 vertical blocks (0..6, 6..12, 12..18, 18..24)
  ctx.save();
  ctx.beginPath();
  ctx.rect(rectLeft, rectTop, rectW, rectH);
  ctx.clip();

  ctx.strokeStyle = diagColor;
  ctx.globalAlpha = diagAlpha;
  ctx.lineWidth = 1.25;
  ctx.setLineDash([]);
  ctx.beginPath();
  for (let c0 = 0; c0 < TOTAL_COLS; c0 += 3) {
    const x0 = rectLeft + c0 * cellW;
    const x1 = rectLeft + (c0 + 3) * cellW;
    for (let r0 = 0; r0 < TOTAL_ROWS; r0 += 6) {
      const yBottom = rectBottom - r0 * cellH;
      const yTop = rectBottom - (r0 + 6) * cellH;
      // Up-right 45° angle
      ctx.moveTo(x0, yBottom);
      ctx.lineTo(x1, yTop);
      // Down-right 45° angle
      ctx.moveTo(x0, yTop);
      ctx.lineTo(x1, yBottom);
    }
  }
  ctx.stroke();
  ctx.restore();

  // 5. Exact Cell Numbers (15..6120 across Columns 1..17, Rows 1..24)
  if (cellW >= 15 && cellH >= 7.5) {
    const fontSize = Math.max(6.5, Math.min(11, Math.floor(Math.min(cellW * 0.27, cellH * 0.68))));
    ctx.font = `bold ${fontSize}px 'Courier New', Courier, monospace`;
    ctx.fillStyle = inkColor;
    ctx.globalAlpha = textAlpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const firstVisCol = Math.max(0, Math.floor((q1ClipLeft - rectLeft) / cellW));
    const lastVisCol = Math.min(POPULATED_COLS - 1, Math.ceil((q1ClipRight - rectLeft) / cellW));
    const firstVisRow = Math.max(0, Math.floor((rectBottom - q1ClipBottom) / cellH));
    const lastVisRow = Math.min(TOTAL_ROWS - 1, Math.ceil((rectBottom - q1ClipTop) / cellH));

    for (let c = firstVisCol; c <= lastVisCol; c++) {
      const cx = rectLeft + (c + 0.5) * cellW;
      for (let r = firstVisRow; r <= lastVisRow; r++) {
        const cy = rectBottom - (r + 0.5) * cellH;
        const val = getMaster360CellValue(c + 1, r + 1);
        ctx.fillText(String(val), cx, cy);
      }
    }
  }

  // 6. TOP X-AXIS HEADER BOX (Column numbers 1..12, 1..5 rotated vertically + Title)
  const topBoxTop = Math.max(q1ClipTop + 18, rectTop - topHdrH);
  const topBoxBottom = topBoxTop + topHdrH;
  if (cellW >= 10) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.95, opacity + 0.42);
    ctx.fillStyle = paperBg;
    const visBoxLeft = Math.max(q1ClipLeft, rectLeft);
    const visBoxRight = Math.min(q1ClipRight, rectRight);
    if (visBoxRight > visBoxLeft) {
      ctx.fillRect(visBoxLeft, topBoxTop, visBoxRight - visBoxLeft, topHdrH);
    }

    // Header box border and column divider lines
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 1.0;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(rectLeft, topBoxTop);
    ctx.lineTo(rectRight, topBoxTop);
    ctx.moveTo(rectLeft, topBoxBottom);
    ctx.lineTo(rectRight, topBoxBottom);
    ctx.moveTo(rectLeft, topBoxTop);
    ctx.lineTo(rectLeft, topBoxBottom);
    ctx.moveTo(rectRight, topBoxTop);
    ctx.lineTo(rectRight, topBoxBottom);
    ctx.stroke();

    // Continuous solid vertical column walls inside top header
    ctx.lineWidth = 0.75;
    ctx.setLineDash([]);
    ctx.beginPath();
    for (let c = 1; c < TOTAL_COLS; c++) {
      const x = rectLeft + c * cellW;
      if (x < q1ClipLeft - 4 || x > q1ClipRight + 4) continue;
      ctx.moveTo(x, topBoxTop);
      ctx.lineTo(x, topBoxBottom);
    }
    ctx.stroke();

    // Vertical (90° CCW) column numbers 1..12, 1..5 matching the exact reference orientation
    const hdrFont = Math.max(8, Math.min(11.5, Math.floor(cellW * 0.36)));
    ctx.font = `bold ${hdrFont}px 'Courier New', Courier, monospace`;
    ctx.fillStyle = inkColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const midY = topBoxTop + topHdrH / 2;

    for (let c = 0; c < POPULATED_COLS; c++) {
      const cx = rectLeft + (c + 0.5) * cellW;
      if (cx < q1ClipLeft - 10 || cx > q1ClipRight + 10) continue;
      const colLabel = String((c % 12) + 1);
      ctx.save();
      ctx.translate(cx, midY);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(colLabel, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  // Title banner ("Master 360° Circle Chart [TEST]") pinned right above top header box
  const titleText = `Master 360° Circle Chart [TEST] • ${scaleFactor}× (${anchor.anchorLabel} • ₹${safePpu}/sq)`;
  ctx.save();
  ctx.font = "bold 9.5px 'Courier New', Courier, monospace";
  const tw = ctx.measureText(titleText).width + 12;
  const th = 15;
  const titleX = Math.max(q1ClipLeft + 8, Math.min(q1ClipRight - tw - 8, rectLeft + Math.max(0, (rectW - tw) / 2)));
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

  // 7. LEFT Y-AXIS MARGIN BOX (Outer 1..12 | Harmonic Fractions 1/8..7/8 | Pair Dividers | Inner 1..24)
  // Pinned inside Quadrant I left edge so Y-axis labels remain visible even when anchored near col 0
  if (cellH >= 6) {
    const yAxisLeft = Math.max(q1ClipLeft + 2, rectLeft - yAxisW);
    const yAxisRight = yAxisLeft + yAxisW;

    ctx.save();
    ctx.globalAlpha = Math.min(0.95, opacity + 0.44);
    ctx.fillStyle = paperBg;
    const visTop = Math.max(q1ClipTop, rectTop);
    const visBot = Math.min(q1ClipBottom, rectBottom);
    if (visBot > visTop) {
      ctx.fillRect(yAxisLeft, visTop, yAxisW, visBot - visTop);
    }

    // Outer frame of the Y-axis column box (top, bottom, left, right borders)
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(yAxisLeft, rectTop);
    ctx.lineTo(yAxisRight, rectTop);
    ctx.moveTo(yAxisLeft, rectBottom);
    ctx.lineTo(yAxisRight, rectBottom);
    ctx.moveTo(yAxisLeft, rectTop);
    ctx.lineTo(yAxisLeft, rectBottom);
    ctx.moveTo(yAxisRight, rectTop);
    ctx.lineTo(yAxisRight, rectBottom);
    ctx.stroke();

    // Continuous light horizontal extensions for every 30° outer-unit boundary (even rows: 2, 4, 8, 10, ...)
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 0.6;
    ctx.globalAlpha = fineAlpha;
    ctx.beginPath();
    for (let r = 2; r < TOTAL_ROWS; r += 2) {
      if (r % 6 === 0) continue;
      const y = rectBottom - r * cellH;
      if (y < q1ClipTop - 2 || y > q1ClipBottom + 2) continue;
      ctx.moveTo(yAxisLeft, y);
      ctx.lineTo(yAxisRight, y);
    }
    ctx.stroke();

    // Heavy quarter horizontal extensions into Y-axis box (rows 6, 12, 18)
    ctx.globalAlpha = Math.min(0.95, opacity + 0.44);
    for (const r of [6, 12, 18]) {
      const y = rectBottom - r * cellH;
      if (y < q1ClipTop - 2 || y > q1ClipBottom + 2) continue;
      ctx.beginPath();
      ctx.strokeStyle = r === 12 ? accentMid : inkColor;
      ctx.lineWidth = r === 12 ? 1.5 : 1.15;
      ctx.moveTo(yAxisLeft, y);
      ctx.lineTo(yAxisRight, y);
      ctx.stroke();
    }

    // Short horizontal mid-pair divider ticks between (1|2), (3|4), ..., (23|24) — exact match to reference!
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    for (let r = 1; r < TOTAL_ROWS; r += 2) {
      const y = rectBottom - r * cellH;
      if (y < q1ClipTop - 2 || y > q1ClipBottom + 2) continue;
      ctx.moveTo(yAxisRight - yAxisW * 0.40, y);
      ctx.lineTo(yAxisRight, y);
    }
    ctx.stroke();

    const rowFont = Math.max(7, Math.min(10, Math.floor(cellH * 0.68)));
    const outerFont = Math.max(8, Math.min(11, rowFont + 1));

    // Inner 1..24 numbers + Harmonic Fractions (1/8..7/8)
    for (let r = 0; r < TOTAL_ROWS; r++) {
      const rowNum = r + 1;
      const cy = rectBottom - (r + 0.5) * cellH;
      if (cy < q1ClipTop - 6 || cy > q1ClipBottom + 6) continue;

      // Inner row number (1..24) right-aligned against inner border
      ctx.font = `bold ${rowFont}px 'Courier New', Courier, monospace`;
      ctx.fillStyle = inkColor;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(String(rowNum), yAxisRight - 4, cy);

      // Harmonic fraction (1/8, 1/6, 1/4, 1/3, 1/2, 5/8, 2/3, 3/4, 7/8) in middle lane
      const frac = ROW_FRACTIONS[rowNum];
      if (frac) {
        ctx.fillStyle = rowNum === 12 ? accentMid : diagColor;
        ctx.textAlign = "center";
        ctx.fillText(frac, yAxisLeft + yAxisW * 0.44, cy);
      }
    }

    // Outer 1..12 pair numbers in far-left lane
    ctx.font = `bold ${outerFont}px 'Courier New', Courier, monospace`;
    ctx.fillStyle = inkColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let pair = 0; pair < 12; pair++) {
      const pairCy = rectBottom - (pair * 2 + 1) * cellH;
      if (pairCy < q1ClipTop - 8 || pairCy > q1ClipBottom + 8) continue;
      ctx.fillText(String(pair + 1), yAxisLeft + yAxisW * 0.16, pairCy);
    }
    ctx.restore();
  }

  // 8. BOTTOM X-AXIS FOOTER BOX (Vertical 90° CCW labels: "30° 1/12" .. "360° □0", repeating "30° 1/12" .. "150° 5/12")
  // Pinned cleanly inside Quadrant I bottom edge if rectBottom sits near the bottom ruler
  if (cellW >= 10) {
    const botBoxTop = Math.min(q1ClipBottom - botHdrH - 2, rectBottom);
    const botBoxBottom = botBoxTop + botHdrH;

    ctx.save();
    ctx.globalAlpha = Math.min(0.95, opacity + 0.44);
    ctx.fillStyle = paperBg;
    const visBoxLeft = Math.max(q1ClipLeft, rectLeft);
    const visBoxRight = Math.min(q1ClipRight, rectRight);
    if (visBoxRight > visBoxLeft) {
      ctx.fillRect(visBoxLeft, botBoxTop, visBoxRight - visBoxLeft, botHdrH);
    }

    // Top border of bottom footer box + crisp solid vertical column walls between EVERY column (matching reference!)
    ctx.strokeStyle = inkColor;
    ctx.setLineDash([]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(rectLeft, botBoxTop);
    ctx.lineTo(rectRight, botBoxTop);
    ctx.stroke();

    for (let c = 0; c <= TOTAL_COLS; c++) {
      const x = rectLeft + c * cellW;
      if (x < q1ClipLeft - 4 || x > q1ClipRight + 4) continue;
      ctx.beginPath();
      ctx.strokeStyle = c === 12 ? accentMid : inkColor;
      ctx.lineWidth = c === 0 || c === 3 || c === 6 || c === 9 || c === 12 || c === TOTAL_COLS ? 1.5 : 0.9;
      ctx.moveTo(x, botBoxTop);
      ctx.lineTo(x, botBoxBottom);
      ctx.stroke();
    }

    // Vertical 90° CCW labels centered in each column footer cell (reading bottom-to-top just like reference)
    const degFont = Math.max(7.5, Math.min(10.5, Math.floor(cellW * 0.30)));
    ctx.font = `bold ${degFont}px 'Courier New', Courier, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const midY = botBoxTop + botHdrH / 2;

    for (let c = 0; c < POPULATED_COLS; c++) {
      const cx = rectLeft + (c + 0.5) * cellW;
      if (cx < q1ClipLeft - 10 || cx > q1ClipRight + 10) continue;
      const spec = BOTTOM_COL_LABELS[c % 12];
      ctx.save();
      ctx.translate(cx, midY);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = c === 11 ? accentMid : inkColor;
      ctx.fillText(`${spec.deg} ${spec.frac}`, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  ctx.restore();
}
