import { CandleData, Point2D } from "../../types/gann";
import { getTimeframeLane, TimeframeLane } from "../../utils/indianInstrumentFilter";
import { resolveAngleDisplayCol } from "../custom-angles";
import {
  CalloutRect,
  MeasurementScaleMode,
  sanitizeMeasurementScaleMode,
  formatInrPrice,
  formatCoordDateTime,
  formatAnchorCoordinate,
  formatTrendlineSpan,
  drawClampedCalloutPill,
} from "./CoordinateReadoutFormatter";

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

export type LineToolType = "TRENDLINE" | "HORIZONTAL" | "VERTICAL" | "RAY" | "EXTENDED";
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
  /** Optional retained measurement mode captured when this line was drawn. */
  measurementMode?: MeasurementScaleMode;
  /** Strict HTF (1M/1W/1D) vs INTRADAY (1m-60m/1H/custom) lane isolation (P0-1). */
  lane?: TimeframeLane;
  sourceTimeframe?: string;
}

export interface PendingLinePreview {
  type: LineToolType;
  startCol: number;
  startPrice: number;
  cursorCol: number;
  cursorPrice: number;
  hasStartPoint: boolean;
}

export function safeNonNeg(val: unknown, fallback = 0): number {
  return typeof val === "number" && Number.isFinite(val) && val >= 0 ? val : fallback;
}

export function inferLineLane(
  line: Pick<IndependentLineDrawing, "lane" | "sourceTimeframe" | "startDate" | "endDate">
): TimeframeLane {
  if (line.lane === "HTF" || line.lane === "INTRADAY") return line.lane;
  if (typeof line.sourceTimeframe === "string" && line.sourceTimeframe.trim()) {
    return getTimeframeLane(line.sourceTimeframe.trim());
  }
  const sDt = (line.startDate || "").trim();
  const eDt = (line.endDate || "").trim();
  if (
    /^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}/.test(sDt) ||
    /^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}/.test(eDt)
  ) {
    return "INTRADAY";
  }
  return "HTF";
}

/**
 * Enforces strict HTF (1M/1W/1D) vs INTRADAY (1m-60m/1H/custom) lane isolation for Line Tools (P0-1).
 */
export function isLineVisibleOnTimeframe(
  line: Pick<IndependentLineDrawing, "lane" | "sourceTimeframe" | "startDate" | "endDate">,
  currentTf: string
): boolean {
  const lineLane = inferLineLane(line);
  const chartLane = getTimeframeLane(currentTf || "1D");
  return lineLane === chartLane;
}

export function isValidLineToolType(val: unknown): val is LineToolType {
  return (
    val === "TRENDLINE" ||
    val === "HORIZONTAL" ||
    val === "VERTICAL" ||
    val === "RAY" ||
    val === "EXTENDED"
  );
}

export function isTwoPointLineTool(type: string): boolean {
  return type === "TRENDLINE" || type === "RAY" || type === "EXTENDED";
}

export function getDefaultLineColor(type: LineToolType | string): string {
  switch (type) {
    case "TRENDLINE":
      return "#0F766E"; // Deep Architectural Teal
    case "RAY":
      return "#7C3AED"; // Drafting Royal Violet
    case "EXTENDED":
      return "#C2410C"; // Architectural Burnt Sienna
    case "HORIZONTAL":
      return "#1D4ED8"; // Blueprint Cobalt Blue
    case "VERTICAL":
      return "#B45309"; // Warm Drafting Ochre-Amber
    default:
      return "#0F766E";
  }
}

export function getLineToolLabel(type: LineToolType | string): string {
  switch (type) {
    case "TRENDLINE":
      return "Standard Trendline";
    case "RAY":
      return "Ray";
    case "EXTENDED":
      return "Extended Line";
    case "HORIZONTAL":
      return "Horizontal Line";
    case "VERTICAL":
      return "Vertical Line";
    default:
      return "Line Drawing";
  }
}

/**
 * Exact Liang–Barsky clipping of a finite segment (TRENDLINE), forward ray (RAY: t >= 0),
 * or bidirectional infinite line (EXTENDED: t in (-inf, +inf)) against the Quadrant I viewport rect.
 * Guarantees strict Quadrant I (+x >= 0, price >= 0) and bottom-ruler exclusion with zero distortion.
 */
function clipParametricLineToRect(
  p1: Point2D,
  p2: Point2D,
  mode: "TRENDLINE" | "RAY" | "EXTENDED",
  left: number,
  right: number,
  top: number,
  bottom: number
): { a: Point2D; b: Point2D } | null {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  if (Math.hypot(dx, dy) < 1e-4) {
    if (p1.x >= left && p1.x <= right && p1.y >= top && p1.y <= bottom) {
      return { a: p1, b: p2 };
    }
    return null;
  }

  let tMin = mode === "EXTENDED" ? -Infinity : 0;
  let tMax = mode === "TRENDLINE" ? 1 : Infinity;

  const clipEdge = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-9) {
      return q >= 0;
    }
    const r = q / p;
    if (p < 0) {
      if (r > tMax) return false;
      if (r > tMin) tMin = r;
    } else {
      if (r < tMin) return false;
      if (r < tMax) tMax = r;
    }
    return true;
  };

  if (
    !clipEdge(-dx, p1.x - left) ||
    !clipEdge(dx, right - p1.x) ||
    !clipEdge(-dy, p1.y - top) ||
    !clipEdge(dy, bottom - p1.y)
  ) {
    return null;
  }

  if (!Number.isFinite(tMin) || !Number.isFinite(tMax) || tMin > tMax) return null;

  return {
    a: { x: p1.x + tMin * dx, y: p1.y + tMin * dy },
    b: { x: p1.x + tMax * dx, y: p1.y + tMax * dy },
  };
}

/**
 * Strictly validates and sanitizes a single raw line drawing object from localStorage,
 * disk JSON, or runtime input so malformed data can never crash startup or corrupt canvas strokes.
 */
export function sanitizeLineDrawing(raw: unknown, fallbackIndex = 0): IndependentLineDrawing | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!isValidLineToolType(r.type)) return null;

  const startCol = safeNonNeg(r.startCol, NaN);
  const startPrice = safeNonNeg(r.startPrice, NaN);
  if (!Number.isFinite(startCol) || !Number.isFinite(startPrice)) return null;

  const endCol = safeNonNeg(r.endCol, startCol);
  const endPrice = safeNonNeg(r.endPrice, startPrice);
  const rawLw = typeof r.lineWidth === "number" && Number.isFinite(r.lineWidth) ? r.lineWidth : 1.75;
  const lineWidth = Math.max(0.5, Math.min(8, rawLw));

  const id =
    typeof r.id === "string" && r.id.trim().length > 0
      ? r.id.trim()
      : `line-${Date.now()}-${fallbackIndex}-${Math.random().toString(36).slice(2, 6)}`;
  const color =
    typeof r.color === "string" && r.color.trim().length > 0
      ? r.color.trim()
      : getDefaultLineColor(r.type);
  const startDate =
    typeof r.startDate === "string" && r.startDate.trim().length > 0 ? r.startDate.trim() : undefined;
  const endDate =
    typeof r.endDate === "string" && r.endDate.trim().length > 0 ? r.endDate.trim() : undefined;
  const createdAt =
    typeof r.createdAt === "number" && Number.isFinite(r.createdAt) ? r.createdAt : Date.now();
  const measurementMode =
    typeof r.measurementMode === "string" &&
    (r.measurementMode === "PRICE" ||
      r.measurementMode === "TIME" ||
      r.measurementMode === "PRICE_TIME")
      ? sanitizeMeasurementScaleMode(r.measurementMode)
      : undefined;
  const sourceTimeframe =
    typeof r.sourceTimeframe === "string" && r.sourceTimeframe.trim().length > 0
      ? r.sourceTimeframe.trim()
      : undefined;
  const lane = inferLineLane({
    lane: r.lane === "HTF" || r.lane === "INTRADAY" ? r.lane : undefined,
    sourceTimeframe,
    startDate,
    endDate,
  });

  return {
    id,
    type: r.type,
    startCol,
    startPrice: Math.round(startPrice * 10000) / 10000,
    startDate,
    endCol,
    endPrice: Math.round(endPrice * 10000) / 10000,
    endDate,
    color,
    lineWidth,
    createdAt,
    lane,
    ...(sourceTimeframe ? { sourceTimeframe } : {}),
    ...(measurementMode ? { measurementMode } : {}),
  };
}

/**
 * Sanitizes an arbitrary persisted array of line drawings, deduplicating IDs and
 * rejecting null/malformed entries cleanly without throwing.
 */
export function sanitizeLineDrawingsList(rawList: unknown): IndependentLineDrawing[] {
  if (!Array.isArray(rawList)) return [];
  const seenIds = new Set<string>();
  const out: IndependentLineDrawing[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const clean = sanitizeLineDrawing(rawList[i], i);
    if (!clean) continue;
    let id = clean.id;
    if (seenIds.has(id)) {
      id = `${id}-${i}`;
    }
    seenIds.add(id);
    out.push(id === clean.id ? clean : { ...clean, id });
  }
  return out;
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
      ? safeNonNeg(resolveAngleDisplayCol(dateStr, safeNonNeg(fallbackCol), candles, currentTimeframe))
      : safeNonNeg(fallbackCol);

  const handleTolerance = Math.max(11, tolerancePx + 2);

  // Pass 1: Prioritize 2-point (TRENDLINE / RAY / EXTENDED) START/END endpoint handles (nearest visible endpoint within Q1 clip rect)
  let bestHandleHit: LineHitResult | null = null;
  let bestHandleDist = handleTolerance + 1e-6;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!isLineVisibleOnTimeframe(line, currentTimeframe)) continue;
    if (!isTwoPointLineTool(line.type)) continue;
    const sCol = resolveCol(line.startDate, line.startCol);
    const eCol = resolveCol(line.endDate, line.endCol);
    const p1 = worldToScreen(sCol * baseUnit, priceToWorldY(safeNonNeg(line.startPrice)));
    const p2 = worldToScreen(eCol * baseUnit, priceToWorldY(safeNonNeg(line.endPrice)));
    const p1Vis = p1.x >= q1Left - 2 && p1.x <= q1Right + 2 && p1.y >= q1Top - 2 && p1.y <= q1Bottom + 2;
    const p2Vis = p2.x >= q1Left - 2 && p2.x <= q1Right + 2 && p2.y >= q1Top - 2 && p2.y <= q1Bottom + 2;
    if (p1Vis) {
      const d1 = Math.hypot(screenX - p1.x, screenY - p1.y);
      if (d1 < bestHandleDist) {
        bestHandleDist = d1;
        bestHandleHit = { line, part: "START" };
      }
    }
    if (p2Vis) {
      const d2 = Math.hypot(screenX - p2.x, screenY - p2.y);
      if (d2 < bestHandleDist) {
        bestHandleDist = d2;
        bestHandleHit = { line, part: "END" };
      }
    }
  }
  if (bestHandleHit) return bestHandleHit;

  // Pass 2: Line bodies (Horizontal, Vertical, Trendline segment)
  let bestHit: LineHitResult | null = null;
  let bestDist = tolerancePx + 1e-6;

  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!isLineVisibleOnTimeframe(line, currentTimeframe)) continue;
    const sCol = resolveCol(line.startDate, line.startCol);
    const eCol = resolveCol(line.endDate, line.endCol);
    let d = Infinity;

    if (line.type === "HORIZONTAL") {
      const p = worldToScreen(sCol * baseUnit, priceToWorldY(safeNonNeg(line.startPrice)));
      if (p.y >= q1Top - tolerancePx && p.y <= q1Bottom + tolerancePx) {
        d = Math.abs(screenY - p.y);
      }
    } else if (line.type === "VERTICAL") {
      const p = worldToScreen(sCol * baseUnit, priceToWorldY(safeNonNeg(line.startPrice)));
      if (p.x >= q1Left - tolerancePx && p.x <= q1Right + tolerancePx) {
        d = Math.abs(screenX - p.x);
      }
    } else {
      const p1 = worldToScreen(sCol * baseUnit, priceToWorldY(safeNonNeg(line.startPrice)));
      const p2 = worldToScreen(eCol * baseUnit, priceToWorldY(safeNonNeg(line.endPrice)));
      const mode: "TRENDLINE" | "RAY" | "EXTENDED" =
        line.type === "RAY" ? "RAY" : line.type === "EXTENDED" ? "EXTENDED" : "TRENDLINE";
      const clipped = clipParametricLineToRect(p1, p2, mode, q1Left, q1Right, q1Top, q1Bottom);
      if (clipped) {
        d = distToSegment(screenX, screenY, clipped.a.x, clipped.a.y, clipped.b.x, clipped.b.y);
      }
    }

    if (d < bestDist) {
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
  measurementScaleMode?: MeasurementScaleMode;
  hasOverlayHud?: boolean;
  overlayHudCount?: number;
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
    measurementScaleMode = "PRICE_TIME",
    hasOverlayHud = false,
    overlayHudCount,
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
      ? safeNonNeg(resolveAngleDisplayCol(dateStr, safeNonNeg(fallbackCol), candles, currentTimeframe))
      : safeNonNeg(fallbackCol);

  const q1ClipRight = q1ClipLeft + q1ClipWidth;
  const q1ClipBottom = q1ClipTop + q1ClipHeight;
  const occupiedRects: CalloutRect[] = [];

  ctx.save();
  ctx.beginPath();
  ctx.rect(q1ClipLeft, q1ClipTop, q1ClipWidth, q1ClipHeight);
  ctx.clip();

  for (const line of lines) {
    if (!isLineVisibleOnTimeframe(line, currentTimeframe)) continue;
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
      const p = worldToScreen(sCol * baseUnit, priceToWorldY(safeNonNeg(line.startPrice)));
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

      const handleX = Math.max(q1ClipLeft + 14, Math.min(q1ClipRight - 14, p.x));
      if (isSelected || isHovered) {
        ctx.fillStyle = "#FFFFFF";
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(handleX, ySnap, isSelected ? 4.5 : 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Retain compact Price (₹) callout pill on all visible Horizontal Lines
      drawClampedCalloutPill({
        ctx,
        text: `─ ${formatInrPrice(line.startPrice)}`,
        anchorX: handleX,
        anchorY: ySnap,
        color: strokeColor,
        bounds: { left: q1ClipLeft, right: q1ClipRight, top: q1ClipTop, bottom: q1ClipBottom },
        offsetY: -15,
        bgAlpha: isSelected || isHovered ? 0.94 : 0.86,
        hasOverlayHud,
        overlayHudCount,
        occupiedRects,
      });
    } else if (line.type === "VERTICAL") {
      const p = worldToScreen(sCol * baseUnit, priceToWorldY(safeNonNeg(line.startPrice)));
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

      const handleY = Math.max(q1ClipTop + 14, Math.min(q1ClipBottom - 14, p.y));
      if (isSelected || isHovered) {
        ctx.fillStyle = "#FFFFFF";
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(xSnap, handleY, isSelected ? 4.5 : 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Retain compact Date/Time callout pill on all visible Vertical Lines
      const dtLabel = formatCoordDateTime(line.startDate, sCol, candles, currentTimeframe);
      drawClampedCalloutPill({
        ctx,
        text: `│ ${dtLabel}`,
        anchorX: xSnap,
        anchorY: handleY,
        color: strokeColor,
        bounds: { left: q1ClipLeft, right: q1ClipRight, top: q1ClipTop, bottom: q1ClipBottom },
        offsetY: -16,
        bgAlpha: isSelected || isHovered ? 0.94 : 0.86,
        hasOverlayHud,
        overlayHudCount,
        occupiedRects,
      });
    } else {
      // 2-Point Line Drawing: TRENDLINE (finite), RAY (A -> B forward), or EXTENDED (bidirectional)
      const p1 = worldToScreen(sCol * baseUnit, priceToWorldY(safeNonNeg(line.startPrice)));
      const p2 = worldToScreen(eCol * baseUnit, priceToWorldY(safeNonNeg(line.endPrice)));
      const mode: "TRENDLINE" | "RAY" | "EXTENDED" =
        line.type === "RAY" ? "RAY" : line.type === "EXTENDED" ? "EXTENDED" : "TRENDLINE";
      const clipped = clipParametricLineToRect(
        p1,
        p2,
        mode,
        q1ClipLeft - 4,
        q1ClipRight + 4,
        q1ClipTop - 4,
        q1ClipBottom + 4
      );
      if (!clipped) {
        ctx.restore();
        continue;
      }

      if (isSelected) {
        ctx.strokeStyle =
          mode === "RAY"
            ? "rgba(124, 58, 237, 0.22)"
            : mode === "EXTENDED"
            ? "rgba(194, 65, 12, 0.22)"
            : "rgba(15, 118, 110, 0.22)";
        ctx.lineWidth = width + 5;
        ctx.beginPath();
        ctx.moveTo(clipped.a.x, clipped.a.y);
        ctx.lineTo(clipped.b.x, clipped.b.y);
        ctx.stroke();
      }

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(clipped.a.x, clipped.a.y);
      ctx.lineTo(clipped.b.x, clipped.b.y);
      ctx.stroke();

      // Subtle anchor dots on segment anchors A & B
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

      // Retain measurement readouts on all committed Trendlines (even when a 2nd consecutive line is drawn)
      // and retain compact span pill on unselected Ray/Extended lines; each line keeps its own captured measurementMode.
      const lineMode = line.measurementMode ?? measurementScaleMode;
      const showAnchorPills = mode === "TRENDLINE" || isSelected || isHovered;
      const pillAlpha = isSelected || isHovered ? 0.94 : 0.86;
      const bounds = { left: q1ClipLeft, right: q1ClipRight, top: q1ClipTop, bottom: q1ClipBottom };
      const inView = (pt: Point2D) =>
        pt.x >= bounds.left - 8 &&
        pt.x <= bounds.right + 8 &&
        pt.y >= bounds.top - 8 &&
        pt.y <= bounds.bottom + 8;
      const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const p1Above = p1.y <= p2.y;

      if (showAnchorPills) {
        const startText = formatAnchorCoordinate(
          line.startDate,
          sCol,
          line.startPrice,
          candles,
          currentTimeframe,
          lineMode
        );
        const endText = formatAnchorCoordinate(
          line.endDate,
          eCol,
          line.endPrice,
          candles,
          currentTimeframe,
          lineMode
        );

        if (inView(p1)) {
          drawClampedCalloutPill({
            ctx,
            text: startText,
            anchorX: p1.x,
            anchorY: p1.y,
            color: strokeColor,
            bounds,
            offsetY: p1Above ? -16 : 16,
            bgAlpha: pillAlpha,
            hasOverlayHud,
            overlayHudCount,
            occupiedRects,
          });
        }

        if (inView(p2)) {
          drawClampedCalloutPill({
            ctx,
            text: endText,
            anchorX: p2.x,
            anchorY: p2.y,
            color: strokeColor,
            bounds,
            offsetY: p1Above ? 16 : -16,
            bgAlpha: pillAlpha,
            hasOverlayHud,
            overlayHudCount,
            occupiedRects,
          });
        }
      }

      const midPt = { x: (clipped.a.x + clipped.b.x) / 2, y: (clipped.a.y + clipped.b.y) / 2 };
      if (segLen >= 72 || (!inView(p1) && !inView(p2))) {
        const spanText = formatTrendlineSpan(
          sCol,
          line.startPrice,
          eCol,
          line.endPrice,
          currentTimeframe,
          lineMode
        );
        drawClampedCalloutPill({
          ctx,
          text: spanText,
          anchorX: inView(p1) && inView(p2) ? (p1.x + p2.x) / 2 : midPt.x,
          anchorY: inView(p1) && inView(p2) ? (p1.y + p2.y) / 2 : midPt.y,
          color: strokeColor,
          bounds,
          offsetY: -15,
          bgAlpha: isSelected || isHovered ? 0.94 : 0.88,
          hasOverlayHud,
          overlayHudCount,
          occupiedRects,
        });
      }
    }

    ctx.restore();
  }

  ctx.restore();
}

/**
 * Renders the live dashed preview and live Price (₹) / Date-Time coordinate pills
 * while a Line Tool is armed inside Quadrant I.
 */
export function renderPendingLinePreview(params: {
  ctx: CanvasRenderingContext2D;
  preview: PendingLinePreview;
  candles?: readonly CandleData[];
  currentTimeframe?: string;
  measurementScaleMode?: MeasurementScaleMode;
  hasOverlayHud?: boolean;
  overlayHudCount?: number;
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
    candles,
    currentTimeframe = "1D",
    measurementScaleMode = "PRICE_TIME",
    hasOverlayHud = false,
    overlayHudCount,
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
  const bounds = { left: q1ClipLeft, right: q1ClipRight, top: q1ClipTop, bottom: q1ClipBottom };
  const occupiedRects: CalloutRect[] = [];
  const color = getDefaultLineColor(preview.type);

  ctx.save();
  ctx.beginPath();
  ctx.rect(q1ClipLeft, q1ClipTop, q1ClipWidth, q1ClipHeight);
  ctx.clip();

  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([6, 4]);
  ctx.globalAlpha = 0.85;

  const safeCursorCol = safeNonNeg(preview.cursorCol);
  const safeCursorPrice = safeNonNeg(preview.cursorPrice);
  const pCursor = worldToScreen(
    safeCursorCol * baseUnit,
    priceToWorldY(safeCursorPrice)
  );

  if (preview.type === "HORIZONTAL") {
    const ySnap = Math.round(pCursor.y) + 0.5;
    ctx.beginPath();
    ctx.moveTo(q1ClipLeft, ySnap);
    ctx.lineTo(q1ClipRight, ySnap);
    ctx.stroke();

    ctx.globalAlpha = 1;
    drawClampedCalloutPill({
      ctx,
      text: `─ ${formatInrPrice(safeCursorPrice)}`,
      anchorX: pCursor.x,
      anchorY: ySnap,
      color,
      bounds,
      offsetY: -16,
      hasOverlayHud,
      overlayHudCount,
      occupiedRects,
    });
  } else if (preview.type === "VERTICAL") {
    const xSnap = Math.round(pCursor.x) + 0.5;
    ctx.beginPath();
    ctx.moveTo(xSnap, q1ClipTop);
    ctx.lineTo(xSnap, q1ClipBottom);
    ctx.stroke();

    ctx.globalAlpha = 1;
    const dtLabel = formatCoordDateTime(undefined, safeCursorCol, candles, currentTimeframe);
    drawClampedCalloutPill({
      ctx,
      text: `│ ${dtLabel}`,
      anchorX: xSnap,
      anchorY: pCursor.y,
      color,
      bounds,
      offsetY: -16,
      hasOverlayHud,
      overlayHudCount,
      occupiedRects,
    });
  } else if (isTwoPointLineTool(preview.type)) {
    const mode: "TRENDLINE" | "RAY" | "EXTENDED" =
      preview.type === "RAY" ? "RAY" : preview.type === "EXTENDED" ? "EXTENDED" : "TRENDLINE";
    if (preview.hasStartPoint) {
      const safeStartCol = safeNonNeg(preview.startCol);
      const safeStartPrice = safeNonNeg(preview.startPrice);
      const pStart = worldToScreen(
        safeStartCol * baseUnit,
        priceToWorldY(safeStartPrice)
      );
      const clipped = clipParametricLineToRect(
        pStart,
        pCursor,
        mode,
        q1ClipLeft - 4,
        q1ClipRight + 4,
        q1ClipTop - 4,
        q1ClipBottom + 4
      );
      if (clipped) {
        ctx.beginPath();
        ctx.moveTo(clipped.a.x, clipped.a.y);
        ctx.lineTo(clipped.b.x, clipped.b.y);
        ctx.stroke();
      }

      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#FFFFFF";
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      for (const pt of [pStart, pCursor]) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt === pStart ? 4.5 : 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      const startText = formatAnchorCoordinate(
        undefined,
        safeStartCol,
        safeStartPrice,
        candles,
        currentTimeframe,
        measurementScaleMode
      );
      const endText = formatAnchorCoordinate(
        undefined,
        safeCursorCol,
        safeCursorPrice,
        candles,
        currentTimeframe,
        measurementScaleMode
      );
      const p1Above = pStart.y <= pCursor.y;
      const segLen = Math.hypot(pCursor.x - pStart.x, pCursor.y - pStart.y);

      drawClampedCalloutPill({
        ctx,
        text: startText,
        anchorX: pStart.x,
        anchorY: pStart.y,
        color,
        bounds,
        offsetY: p1Above ? -16 : 16,
        hasOverlayHud,
        overlayHudCount,
        occupiedRects,
      });

      drawClampedCalloutPill({
        ctx,
        text: endText,
        anchorX: pCursor.x,
        anchorY: pCursor.y,
        color,
        bounds,
        offsetY: p1Above ? 16 : -16,
        hasOverlayHud,
        overlayHudCount,
        occupiedRects,
      });

      if (segLen >= 72) {
        drawClampedCalloutPill({
          ctx,
          text: formatTrendlineSpan(
            safeStartCol,
            safeStartPrice,
            safeCursorCol,
            safeCursorPrice,
            currentTimeframe,
            measurementScaleMode
          ),
          anchorX: (pStart.x + pCursor.x) / 2,
          anchorY: (pStart.y + pCursor.y) / 2,
          color,
          bounds,
          offsetY: -15,
          bgAlpha: 0.92,
          hasOverlayHud,
          overlayHudCount,
          occupiedRects,
        });
      }
    } else {
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#FFFFFF";
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(pCursor.x, pCursor.y, 4.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const anchorText = formatAnchorCoordinate(
        undefined,
        safeCursorCol,
        safeCursorPrice,
        candles,
        currentTimeframe,
        measurementScaleMode
      );
      drawClampedCalloutPill({
        ctx,
        text: `Anchor: ${anchorText}`,
        anchorX: pCursor.x,
        anchorY: pCursor.y,
        color,
        bounds,
        offsetY: -16,
        hasOverlayHud,
        overlayHudCount,
        occupiedRects,
      });
    }
  }

  ctx.restore();
}
