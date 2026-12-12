import { CandleData, ManualSeedPoint, Point2D } from "../../types/gann";

/**
 * EXPERIMENTAL / ISOLATED MODULE: Master Chart 360 Circle (W.D. Gann Master 360° Square of 12 Chart)
 *
 * Replicates W.D. Gann's Page 401 "Master 360° Circle Chart" (12 columns × 24 inner rows per 360° cycle,
 * extended through column 17 / 6120 as shown on the reference sheet, with 90°×90° quarter blocks,
 * 45° X-cross diagonals, left-side 1..12 / 1..24 / fractional divisions, and bottom 30°..360° degree headers).
 *
 * Strictly attached to Quadrant I (+x >= 0, +y >= 0) and live ₹/sq scale:
 * - 1 column (30°) = 30 time-grid columns
 * - 1 inner row (15°) = 15 price-grid squares (15 × ₹/sq)
 * - Every 3-col × 6-row (90° × 90°) block is an exact 90×90 geometric square on the 1:1 K&E grid,
 *   ensuring true 45° X-cross diagonals.
 *
 * Designed as a completely self-contained module so it can be removed cleanly without affecting
 * any other Transparent Sheet, seed, angle, or persistence logic.
 */

export interface Master360CircleConfig {
  enabled: boolean;
  opacity: number; // 0.15 to 0.60 (default 0.35)
}

export const DEFAULT_MASTER_360_CIRCLE_CONFIG: Master360CircleConfig = {
  enabled: false,
  opacity: 0.35,
};

export function clampMaster360Opacity(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_MASTER_360_CIRCLE_CONFIG.opacity;
  return Math.max(0.15, Math.min(0.60, Math.round(val * 100) / 100));
}

// Reference chart geometry constants (exact match to W.D. Gann Master 360° Circle Chart, Page 401)
const TOTAL_COLS = 17; // 12 columns (Cycle 1: 30°..360°) + 5 columns (Cycle 2: 30°..150°)
const TOTAL_ROWS = 24; // 24 inner rows (1..24, 15° each = 360°; paired into 12 outer units of 30°)
const GRID_COLS_PER_CHART_COL = 30; // 30° = 30 grid columns
const GRID_ROWS_PER_CHART_ROW = 15; // 15° = 15 grid rows (× ₹/sq)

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
 * Renders the experimental "Master Chart 360 Circle" transparent overlay strictly inside Quadrant I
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

  const colStart = Math.max(0, anchor.anchorCol);
  const colEnd = colStart + TOTAL_COLS * GRID_COLS_PER_CHART_COL;
  const priceLow = Math.max(0, anchor.anchorPrice);
  const priceHigh = priceLow + TOTAL_ROWS * GRID_ROWS_PER_CHART_ROW * safePpu;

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
    rectW < 8 ||
    rectH < 8 ||
    rectRight < q1ClipLeft - 60 ||
    rectLeft > q1ClipRight + 60 ||
    rectBottom < q1ClipTop - 60 ||
    rectTop > q1ClipBottom + 60
  ) {
    return;
  }

  const cellW = rectW / TOTAL_COLS;
  const cellH = rectH / TOTAL_ROWS;

  // Distinct deep indigo-slate ink so this experimental sheet is visually unmistakable from teal/blue sheets
  const inkColor = "#312E81"; // Deep Indigo ink
  const diagColor = "#4338CA"; // Crisp Indigo-Violet diagonal X-crosses
  const midColor = "#B91C1C"; // Classic Gann 180° / 1/2 midpoint accent
  const fillAlpha = opacity * 0.12;
  const fineAlpha = Math.min(0.70, opacity * 1.05);
  const heavyAlpha = Math.min(0.92, opacity * 1.85);
  const diagAlpha = Math.min(0.85, opacity * 1.50);
  const textAlpha = Math.min(0.95, opacity * 1.95);

  ctx.save();
  // Clip strictly to Quadrant I plot region (never bleeds into negative X/Y or rulers)
  ctx.beginPath();
  ctx.rect(q1ClipLeft, q1ClipTop, q1ClipWidth, q1ClipHeight);
  ctx.clip();

  // 1. Subtle translucent vellum tint inside the 17×24 Master Chart body
  ctx.globalAlpha = fillAlpha;
  ctx.fillStyle = inkColor;
  ctx.fillRect(rectLeft, rectTop, rectW, rectH);

  // 2. Fine internal gridlines (all 17 columns & all 24 rows)
  ctx.strokeStyle = inkColor;
  ctx.globalAlpha = fineAlpha;
  ctx.lineWidth = 0.7;
  ctx.setLineDash([]);
  ctx.beginPath();
  for (let c = 1; c < TOTAL_COLS; c++) {
    if (c % 3 === 0) continue; // Heavy quarter lines drawn separately
    const x = rectLeft + c * cellW;
    ctx.moveTo(x, rectTop);
    ctx.lineTo(x, rectBottom);
  }
  for (let r = 1; r < TOTAL_ROWS; r++) {
    if (r % 6 === 0) continue; // Heavy quarter lines drawn separately
    const y = rectBottom - r * cellH;
    ctx.moveTo(rectLeft, y);
    ctx.lineTo(rectRight, y);
  }
  ctx.stroke();

  // 3. Heavy Quarter-Cycle Lines (every 3 cols = 90° and every 6 rows = 90° / 1/4) + Outer Frame
  ctx.beginPath();
  ctx.strokeStyle = inkColor;
  ctx.globalAlpha = heavyAlpha;
  ctx.lineWidth = 1.65;
  ctx.strokeRect(rectLeft, rectTop, rectW, rectH);

  for (let c = 3; c < TOTAL_COLS; c += 3) {
    const x = rectLeft + c * cellW;
    ctx.beginPath();
    ctx.strokeStyle = c === 12 ? midColor : inkColor;
    ctx.lineWidth = c === 12 ? 2.0 : 1.5;
    ctx.moveTo(x, rectTop);
    ctx.lineTo(x, rectBottom);
    ctx.stroke();
  }

  for (let r = 6; r < TOTAL_ROWS; r += 6) {
    const y = rectBottom - r * cellH;
    ctx.beginPath();
    ctx.strokeStyle = r === 12 ? midColor : inkColor;
    ctx.lineWidth = r === 12 ? 1.85 : 1.5;
    ctx.moveTo(rectLeft, y);
    ctx.lineTo(rectRight, y);
    ctx.stroke();
  }

  // 4. Diagonal X-Crosses inside every 3-column × 6-row (90° × 90°) sub-square
  // Clipped cleanly to the chart outer box so the final partial block (cols 15..17) truncates accurately
  ctx.save();
  ctx.beginPath();
  ctx.rect(rectLeft, rectTop, rectW, rectH);
  ctx.clip();

  ctx.strokeStyle = diagColor;
  ctx.globalAlpha = diagAlpha;
  ctx.lineWidth = 1.15;
  ctx.setLineDash([]);
  ctx.beginPath();
  for (let c0 = 0; c0 < TOTAL_COLS; c0 += 3) {
    const x0 = rectLeft + c0 * cellW;
    const x1 = rectLeft + (c0 + 3) * cellW;
    for (let r0 = 0; r0 < TOTAL_ROWS; r0 += 6) {
      const yBottom = rectBottom - r0 * cellH;
      const yTop = rectBottom - (r0 + 6) * cellH;
      // Up-right 45° diagonal
      ctx.moveTo(x0, yBottom);
      ctx.lineTo(x1, yTop);
      // Down-right 45° anti-diagonal
      ctx.moveTo(x0, yTop);
      ctx.lineTo(x1, yBottom);
    }
  }
  ctx.stroke();
  ctx.restore();

  // 5. Inner Cell Numbers (15..6120) — rendered crisply when cells have legible screen size
  if (cellW >= 20 && cellH >= 9) {
    const fontSize = Math.max(7, Math.min(11, Math.floor(Math.min(cellW * 0.28, cellH * 0.68))));
    ctx.font = `bold ${fontSize}px 'Courier New', Courier, monospace`;
    ctx.fillStyle = inkColor;
    ctx.globalAlpha = textAlpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Cull strictly to visible columns and rows for 60 FPS performance
    const firstVisCol = Math.max(0, Math.floor((q1ClipLeft - rectLeft) / cellW));
    const lastVisCol = Math.min(TOTAL_COLS - 1, Math.ceil((q1ClipRight - rectLeft) / cellW));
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

  // 6. Top Column Numbers (1..12, 1..5) + Title Banner ("Master 360° Circle Chart [TEST]")
  if (cellW >= 12) {
    const hdrFont = Math.max(8, Math.min(11, Math.floor(cellW * 0.34)));
    ctx.font = `bold ${hdrFont}px 'Courier New', Courier, monospace`;
    ctx.fillStyle = inkColor;
    ctx.globalAlpha = textAlpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";

    for (let c = 0; c < TOTAL_COLS; c++) {
      const cx = rectLeft + (c + 0.5) * cellW;
      if (cx < q1ClipLeft - 12 || cx > q1ClipRight + 12) continue;
      const colLabel = String((c % 12) + 1);
      ctx.fillText(colLabel, cx, rectTop - 4);
    }
  }

  // Compact title pill pinned just above the top edge (clamped inside visible Q1 top)
  const titleText = `MASTER 360° CIRCLE CHART [TEST] • ${anchor.anchorLabel} • ₹${safePpu}/sq`;
  ctx.save();
  ctx.font = "bold 9px 'Courier New', Courier, monospace";
  const tw = ctx.measureText(titleText).width + 12;
  const th = 15;
  const titleX = Math.max(q1ClipLeft + 8, Math.min(q1ClipRight - tw - 8, rectLeft));
  const titleY = Math.max(q1ClipTop + 4, rectTop - 32);
  ctx.globalAlpha = Math.min(0.95, opacity + 0.35);
  ctx.fillStyle = "rgba(250, 249, 245, 0.94)";
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 1;
  ctx.fillRect(titleX, titleY, tw, th);
  ctx.strokeRect(titleX, titleY, tw, th);
  ctx.fillStyle = inkColor;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(titleText, titleX + 6, titleY + th / 2 + 0.5);
  ctx.restore();

  // 7. Left Margin Labels: Inner Rows (1..24), Outer Units (1..12), and Harmonic Fractions (1/8..7/8)
  if (cellH >= 8 && rectLeft >= q1ClipLeft + 18) {
    const rowFont = Math.max(7.5, Math.min(10, Math.floor(cellH * 0.65)));
    ctx.fillStyle = inkColor;
    ctx.globalAlpha = textAlpha;

    for (let r = 0; r < TOTAL_ROWS; r++) {
      const rowNum = r + 1;
      const cy = rectBottom - (r + 0.5) * cellH;
      if (cy < q1ClipTop - 8 || cy > q1ClipBottom + 8) continue;

      // Inner row number (1..24)
      ctx.font = `bold ${rowFont}px 'Courier New', Courier, monospace`;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(String(rowNum), rectLeft - 5, cy);

      // Harmonic fraction (1/8, 1/6, 1/4, 1/3, 1/2, 5/8, 2/3, 3/4, 7/8)
      const frac = ROW_FRACTIONS[rowNum];
      if (frac && rectLeft >= q1ClipLeft + 44) {
        ctx.fillStyle = rowNum === 12 ? midColor : "#4338CA";
        ctx.fillText(frac, rectLeft - 22, cy);
        ctx.fillStyle = inkColor;
      }
    }

    // Outer 1..12 double-row labels
    if (rectLeft >= q1ClipLeft + 62) {
      ctx.font = `bold ${Math.max(8.5, Math.min(11, rowFont + 1))}px 'Courier New', Courier, monospace`;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (let pair = 0; pair < 12; pair++) {
        const pairCy = rectBottom - (pair * 2 + 1) * cellH;
        if (pairCy < q1ClipTop - 8 || pairCy > q1ClipBottom + 8) continue;
        ctx.fillText(String(pair + 1), rectLeft - 44, pairCy);
      }
    }
  }

  // 8. Bottom Column Degree & Fraction Labels (30° 1/12 .. 360° □0, repeating 30°..150°)
  if (cellW >= 14 && rectBottom <= q1ClipBottom - 18) {
    const degFont = Math.max(7.5, Math.min(10, Math.floor(cellW * 0.26)));
    ctx.font = `bold ${degFont}px 'Courier New', Courier, monospace`;
    ctx.fillStyle = inkColor;
    ctx.globalAlpha = textAlpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";

    for (let c = 0; c < TOTAL_COLS; c++) {
      const cx = rectLeft + (c + 0.5) * cellW;
      if (cx < q1ClipLeft - 14 || cx > q1ClipRight + 14) continue;
      const spec = BOTTOM_COL_LABELS[c % 12];
      ctx.fillStyle = c === 11 ? midColor : inkColor;
      ctx.fillText(spec.deg, cx, rectBottom + 4);
      ctx.fillText(spec.frac, cx, rectBottom + 4 + degFont + 2);
    }
  }

  ctx.restore();
}
