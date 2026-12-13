import { CandleData, Point2D } from "../../types/gann";
import { resolveAngleDisplayCol } from "../custom-angles";

/**
 * Independent Line Tools Engine (SutraScale / W.D. Gann Drafting Desk)
 *
 * Implements ONLY the three core independent line drawings anchored to (time, price) in Quadrant I (+x >= 0, price >= 0):
 * 1. TRENDLINE  — Standard finite 2-point segment from (startCol, startPrice) to (endCol, endPrice)
 * 2. HORIZONTAL — Horizontal price line at startPrice (>= 0) spanning Quadrant I
 * 3. VERTICAL   — Vertical time line at startCol (>= 0) spanning Quadrant I
 *
 * Strictly excludes Ray, Extended Line, and Price/Date Coordinate Readouts (implemented separately).
 * Completely independent from manual (time, price) Gann seeds and custom Gann angles.
 */

export type LineToolType = "TRENDLINE" | "HORIZONTAL" | "VERTICAL";
export type ActiveLineDrawTool = "NONE" | LineToolType;

export interface IndependentLineDrawing {
  id: string;
  type: LineToolType;
  startCol: number;      // Grid column (>= 0)
  startPrice: number;    // Price in ₹ (>= 0)
  startDate?: string;    // Optional YYYY-MM-DD for HTF resync
  endCol: number;        // Grid column (>= 0); used by TRENDLINE
  endPrice: number;      // Price in ₹ (>= 0); used by TRENDLINE
  endDate?: string;      // Optional YYYY-MM-DD for HTF resync
  color: string;
  lineWidth: number;
  createdAt: number;
}

export interface PendingLinePreview {
  type: LineToolType;
  startCol: number;
  startPrice: number;
  cursorCol: number;
  cursorPrice: number;
  hasStartPoint: boolean;
}

export function getDefaultLineColor(type: LineToolType): string {
  switch (type) {
    case "TRENDLINE":
      return "#0F766E"; // Deep Architectural Teal
    case "HORIZONTAL":
      return "#1D4ED8"; // Blueprint Cobalt Blue
    case "VERTICAL":
      return "#B45309"; // Warm Drafting Ochre-Amber
  }
}

export function getLineToolLabel(type: LineToolType): string {
  switch (type) {
    case "TRENDLINE":
      return "Standard Trendline";
    case "HORIZONTAL":
      return "Horizontal Line";
    case "VERTICAL":
      return "Vertical Line";
  }
}

/**
 * Distance from point (px, py) to finite segment (x1, y1)-(x2, y2).
 */
function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    return Math.hypot(px - x1, py - y1);
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

export type LineHitPart = "START" | "END" | "BODY";

export interface LineHitResult {
  line: IndependentLineDrawing;
  part: LineHitPart;
}

/**
 * Hit-tests independent line drawings within a comfortable screen-pixel tolerance (default 9px).
 * For Standard Trendlines, prioritizes START/END endpoint handles (within 11px) so the user can
 * effortlessly grab either end to extend, shorten, or re-angle the line, or grab BODY to move it.
 */
export function hitTestIndependentLines(params: {
  screenX: number;
  screenY: number;
  lines: IndependentLineDrawing[];
  candles?: readonly CandleData[];
  currentTimeframe?: string;
  baseUnit: number;
  q1Left: number;
  q1Right: number;
  q1Top: number;
  q1Bottom: number;
  worldToScreen: (wx: number, wy: number) => Point2D;
  priceToWorldY: (price: number) => number;
  tolerancePx?: number;
}): LineHitResult | null {
  const {
    screenX,
    screenY,
    lines,
    candles,
    currentTimeframe = "1D",
    baseUnit,
    q1Left,
    q1Right,
    q1Top,
    q1Bottom,
    worldToScreen,
    priceToWorldY,
    tolerancePx = 9,
  } = params;

  if (!lines || lines.length === 0) return null;
  if (screenX < q1Left || screenX > q1Right || screenY < q1Top || screenY > q1Bottom) {
    return null;
  }

  const resolveCol = (dateStr: string | undefined, fallbackCol: number): number =>
    candles && candles.length > 0 && dateStr
      ? resolveAngleDisplayCol(dateStr, fallbackCol, candles, currentTimeframe)
      : Math.max(0, fallbackCol);

  const handleTolerance = Math.max(11, tolerancePx + 2);

  // Pass 1: Prioritize Trendline START/END endpoint handles so extending/shortening is always easy
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (line.type !== "TRENDLINE") continue;
    const sCol = resolveCol(line.startDate, line.startCol);
    const eCol = resolveCol(line.endDate, line.endCol);
    const p1 = worldToScreen(sCol * baseUnit, priceToWorldY(Math.max(0, line.startPrice)));
    const p2 = worldToScreen(eCol * baseUnit, priceToWorldY(Math.max(0, line.endPrice)));
    const d1 = Math.hypot(screenX - p1.x, screenY - p1.y);
    const d2 = Math.hypot(screenX - p2.x, screenY - p2.y);
    if (d1 <= handleTolerance || d2 <= handleTolerance) {
      return { line, part: d1 <= d2 ? "START" : "END" };
    }
  }

  // Pass 2: Line bodies (Horizontal, Vertical, Trendline segment)
  let bestHit: LineHitResult | null = null;
  let bestDist = tolerancePx;

  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    const sCol = resolveCol(line.startDate, line.startCol);
    const eCol = resolveCol(line.endDate, line.endCol);
    let d = Infinity;

    if (line.type === "HORIZONTAL") {
      const p = worldToScreen(sCol * baseUnit, priceToWorldY(Math.max(0, line.startPrice)));
      if (p.y >= q1Top - tolerancePx && p.y <= q1Bottom + tolerancePx) {
        d = Math.abs(screenY - p.y);
      }
    } else if (line.type === "VERTICAL") {
      const p = worldToScreen(sCol * baseUnit, priceToWorldY(Math.max(0, line.startPrice)));
      if (p.x >= q1Left - tolerancePx && p.x <= q1Right + tolerancePx) {
        d = Math.abs(screenX - p.x);
      }
    } else {
      const p1 = worldToScreen(sCol * baseUnit, priceToWorldY(Math.max(0, line.startPrice)));
      const p2 = worldToScreen(eCol * baseUnit, priceToWorldY(Math.max(0, line.endPrice)));
      d = distToSegment(screenX, screenY, p1.x, p1.y, p2.x, p2.y);
    }

    if (d <= bestDist) {
      bestDist = d;
      bestHit = { line, part: "BODY" };
    }
  }

  return bestHit;
}

/**
 * Renders all committed independent Line Drawings strictly inside Quadrant I (+x >= 0, price >= 0).
 * Draws clean Standard Trendlines, Horizontal Lines, and Vertical Lines with zero Ray/Extended/Readout clutter.
 */
export function renderIndependentLineDrawings(params: {
  ctx: CanvasRenderingContext2D;
  lines: IndependentLineDrawing[];
  candles?: readonly CandleData[];
  currentTimeframe?: string;
  selectedLineId: string | null;
  hoveredLineId: string | null;
  baseUnit: number;
  q1ClipLeft: number;
  q1ClipTop: number;
  q1ClipWidth: number;
  q1ClipHeight: number;
  worldToScreen: (wx: number, wy: number) => Point2D;
  priceToWorldY: (price: number) => number;
}): void {
  const {
    ctx,
    lines,
    candles,
    currentTimeframe = "1D",
    selectedLineId,
    hoveredLineId,
    baseUnit,
    q1ClipLeft,
    q1ClipTop,
    q1ClipWidth,
    q1ClipHeight,
    worldToScreen,
    priceToWorldY,
  } = params;

  if (!lines || lines.length === 0 || q1ClipWidth <= 0 || q1ClipHeight <= 0) return;

  const resolveCol = (dateStr: string | undefined, fallbackCol: number): number =>
    candles && candles.length > 0 && dateStr
      ? resolveAngleDisplayCol(dateStr, fallbackCol, candles, currentTimeframe)
      : Math.max(0, fallbackCol);

  const q1ClipRight = q1ClipLeft + q1ClipWidth;
  const q1ClipBottom = q1ClipTop + q1ClipHeight;

  ctx.save();
  ctx.beginPath();
  ctx.rect(q1ClipLeft, q1ClipTop, q1ClipWidth, q1ClipHeight);
  ctx.clip();

  for (const line of lines) {
    const isSelected = line.id === selectedLineId;
    const isHovered = line.id === hoveredLineId;
    const strokeColor = line.color || getDefaultLineColor(line.type);
    const width = (line.lineWidth || 1.75) + (isSelected ? 1.1 : isHovered ? 0.6 : 0);
    const sCol = resolveCol(line.startDate, line.startCol);
    const eCol = resolveCol(line.endDate, line.endCol);

    ctx.save();
    ctx.setLineDash([]);
    ctx.lineCap = "round";

    if (line.type === "HORIZONTAL") {
      const p = worldToScreen(sCol * baseUnit, priceToWorldY(Math.max(0, line.startPrice)));
      if (p.y < q1ClipTop - 4 || p.y > q1ClipBottom + 4) {
        ctx.restore();
        continue;
      }
      const ySnap = Math.round(p.y) + 0.5;

      if (isSelected) {
        ctx.strokeStyle = "rgba(29, 78, 216, 0.22)";
        ctx.lineWidth = width + 5;
        ctx.beginPath();
        ctx.moveTo(q1ClipLeft, ySnap);
        ctx.lineTo(q1ClipRight, ySnap);
        ctx.stroke();
      }

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(q1ClipLeft, ySnap);
      ctx.lineTo(q1ClipRight, ySnap);
      ctx.stroke();

      if (isSelected || isHovered) {
        const handleX = Math.max(q1ClipLeft + 14, Math.min(q1ClipRight - 14, p.x));
        ctx.fillStyle = "#FFFFFF";
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(handleX, ySnap, isSelected ? 4.5 : 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (line.type === "VERTICAL") {
      const p = worldToScreen(sCol * baseUnit, priceToWorldY(Math.max(0, line.startPrice)));
      if (p.x < q1ClipLeft - 4 || p.x > q1ClipRight + 4) {
        ctx.restore();
        continue;
      }
      const xSnap = Math.round(p.x) + 0.5;

      if (isSelected) {
        ctx.strokeStyle = "rgba(180, 83, 9, 0.22)";
        ctx.lineWidth = width + 5;
        ctx.beginPath();
        ctx.moveTo(xSnap, q1ClipTop);
        ctx.lineTo(xSnap, q1ClipBottom);
        ctx.stroke();
      }

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(xSnap, q1ClipTop);
      ctx.lineTo(xSnap, q1ClipBottom);
      ctx.stroke();

      if (isSelected || isHovered) {
        const handleY = Math.max(q1ClipTop + 14, Math.min(q1ClipBottom - 14, p.y));
        ctx.fillStyle = "#FFFFFF";
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(xSnap, handleY, isSelected ? 4.5 : 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else {
      // Standard finite 2-point Trendline segment (no Ray, no Extended Line)
      const p1 = worldToScreen(sCol * baseUnit, priceToWorldY(Math.max(0, line.startPrice)));
      const p2 = worldToScreen(eCol * baseUnit, priceToWorldY(Math.max(0, line.endPrice)));

      if (isSelected) {
        ctx.strokeStyle = "rgba(15, 118, 110, 0.22)";
        ctx.lineWidth = width + 5;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      // Subtle anchor dots on segment endpoints
      const dotR = isSelected ? 4.5 : isHovered ? 3.8 : 2.8;
      ctx.fillStyle = isSelected || isHovered ? "#FFFFFF" : strokeColor;
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.5;
      for (const pt of [p1, p2]) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, dotR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  ctx.restore();
}

/**
 * Renders the live dashed preview while a Line Tool is armed inside Quadrant I.
 */
export function renderPendingLinePreview(params: {
  ctx: CanvasRenderingContext2D;
  preview: PendingLinePreview;
  baseUnit: number;
  q1ClipLeft: number;
  q1ClipTop: number;
  q1ClipWidth: number;
  q1ClipHeight: number;
  worldToScreen: (wx: number, wy: number) => Point2D;
  priceToWorldY: (price: number) => number;
}): void {
  const {
    ctx,
    preview,
    baseUnit,
    q1ClipLeft,
    q1ClipTop,
    q1ClipWidth,
    q1ClipHeight,
    worldToScreen,
    priceToWorldY,
  } = params;

  if (q1ClipWidth <= 0 || q1ClipHeight <= 0) return;

  const q1ClipRight = q1ClipLeft + q1ClipWidth;
  const q1ClipBottom = q1ClipTop + q1ClipHeight;
  const color = getDefaultLineColor(preview.type);

  ctx.save();
  ctx.beginPath();
  ctx.rect(q1ClipLeft, q1ClipTop, q1ClipWidth, q1ClipHeight);
  ctx.clip();

  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([6, 4]);
  ctx.globalAlpha = 0.85;

  const pCursor = worldToScreen(
    Math.max(0, preview.cursorCol) * baseUnit,
    priceToWorldY(Math.max(0, preview.cursorPrice))
  );

  if (preview.type === "HORIZONTAL") {
    const ySnap = Math.round(pCursor.y) + 0.5;
    ctx.beginPath();
    ctx.moveTo(q1ClipLeft, ySnap);
    ctx.lineTo(q1ClipRight, ySnap);
    ctx.stroke();
  } else if (preview.type === "VERTICAL") {
    const xSnap = Math.round(pCursor.x) + 0.5;
    ctx.beginPath();
    ctx.moveTo(xSnap, q1ClipTop);
    ctx.lineTo(xSnap, q1ClipBottom);
    ctx.stroke();
  } else if (preview.type === "TRENDLINE") {
    if (preview.hasStartPoint) {
      const pStart = worldToScreen(
        Math.max(0, preview.startCol) * baseUnit,
        priceToWorldY(Math.max(0, preview.startPrice))
      );
      ctx.beginPath();
      ctx.moveTo(pStart.x, pStart.y);
      ctx.lineTo(pCursor.x, pCursor.y);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = "#FFFFFF";
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(pStart.x, pStart.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.setLineDash([]);
      ctx.fillStyle = "#FFFFFF";
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(pCursor.x, pCursor.y, 4.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}
