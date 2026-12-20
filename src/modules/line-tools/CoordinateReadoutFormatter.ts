import { CandleData } from "../../types/gann";
import { getTimeframeMinutes, parseTimeframeSpec } from "../../utils/indianInstrumentFilter";
import { resolveDateForGridCol } from "../time-cycles";

const MONTH_ABBR = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export type MeasurementScaleMode = "PRICE" | "TIME" | "PRICE_TIME";

export function sanitizeMeasurementScaleMode(val: unknown): MeasurementScaleMode {
  if (val === "PRICE" || val === "TIME" || val === "PRICE_TIME") return val;
  return "PRICE_TIME";
}

export interface CalloutClipBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface CalloutRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Formats a non-negative INR price cleanly for Indian indices, NIFTY 50 options,
 * and MCX base metals & energy futures (strictly >= 0, never NaN/Infinity).
 */
export function formatInrPrice(price: number): string {
  const safe = Number.isFinite(price) && price > 0 ? price : 0;
  const maxFrac = safe > 0 && safe < 1 ? 4 : 2;
  return `₹${safe.toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFrac,
  })}`;
}

/**
 * Formats a signed INR price difference (e.g., "+₹412.5" or "-₹85.2"),
 * snapping sub-5e-5 noise cleanly to "₹0" so "+₹0"/"-₹0" never appear.
 */
export function formatSignedInrDelta(delta: number): string {
  if (!Number.isFinite(delta) || Math.abs(delta) < 5e-5) return "₹0";
  const sign = delta > 0 ? "+" : "-";
  const abs = Math.abs(delta);
  const maxFrac = abs > 0 && abs < 1 ? 4 : 2;
  return `${sign}₹${abs.toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFrac,
  })}`;
}

function parseDateParts(raw: string): {
  yyyy: string;
  mm: string;
  dd: string;
  hh?: string;
  mi?: string;
} | null {
  const ymd = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2}))?/);
  if (ymd) {
    return {
      yyyy: ymd[1],
      mm: String(parseInt(ymd[2], 10)).padStart(2, "0"),
      dd: String(parseInt(ymd[3], 10)).padStart(2, "0"),
      hh: ymd[4] !== undefined ? String(parseInt(ymd[4], 10)).padStart(2, "0") : undefined,
      mi: ymd[5],
    };
  }
  // Indian DD-MM-YYYY / DD/MM/YYYY fallback
  const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[T\s](\d{1,2}):(\d{2}))?/);
  if (dmy) {
    return {
      yyyy: dmy[3],
      mm: String(parseInt(dmy[2], 10)).padStart(2, "0"),
      dd: String(parseInt(dmy[1], 10)).padStart(2, "0"),
      hh: dmy[4] !== undefined ? String(parseInt(dmy[4], 10)).padStart(2, "0") : undefined,
      mi: dmy[5],
    };
  }
  return null;
}

/**
 * Formats a resolved date/timestamp string cleanly according to active timeframe:
 * - HTF (1M, 1W, 1D): "DD MMM YYYY" (e.g. "14 Oct 2024")
 * - Intraday (1m..60m/1H/custom): "DD MMM HH:MM" (e.g. "14 Oct 11:30"),
 *   preserving valid HTF date-only strings instead of overwriting them with wrong intraday dates,
 *   and prefixing "~" on future-extrapolated intraday projections beyond the last bar.
 */
export function formatCoordDateTime(
  dateOrTs: string | undefined,
  col: number,
  candles: readonly CandleData[] | undefined,
  currentTimeframe: string = "1D"
): string {
  const tfMin = getTimeframeMinutes(currentTimeframe) ?? 1440;
  const isIntraday = tfMin < 1440;
  const safeCol = Number.isFinite(col) && col >= 0 ? col : 0;

  let raw = typeof dateOrTs === "string" ? dateOrTs.trim() : "";
  const hasTime = /\d{1,2}:\d{2}/.test(raw);
  const isFutureIntraday =
    isIntraday &&
    candles !== undefined &&
    candles.length > 0 &&
    safeCol > candles[candles.length - 1].gridCol + 0.5;

  if ((!raw || raw.startsWith("T+")) && candles && candles.length > 0) {
    raw = resolveDateForGridCol(candles as CandleData[], Math.round(safeCol), currentTimeframe);
  } else if (isIntraday && raw && !hasTime && candles && candles.length > 0) {
    // Only enrich a date-only HTF anchor with intraday HH:MM if the resolved candle is on the EXACT same calendar day
    const origParts = parseDateParts(raw);
    const resolved = resolveDateForGridCol(candles as CandleData[], Math.round(safeCol), currentTimeframe);
    const resParts = parseDateParts(resolved);
    if (
      origParts &&
      resParts &&
      origParts.yyyy === resParts.yyyy &&
      origParts.mm === resParts.mm &&
      origParts.dd === resParts.dd &&
      resParts.hh !== undefined
    ) {
      raw = resolved;
    }
  }

  if (!raw || raw.startsWith("T+")) {
    return `T+${Math.round(safeCol)}`;
  }

  const parts = parseDateParts(raw);
  if (!parts) {
    return raw.slice(0, isIntraday ? 16 : 10);
  }

  const monthIdx = parseInt(parts.mm, 10) - 1;
  const mon = MONTH_ABBR[monthIdx] || parts.mm;

  if (isIntraday && parts.hh !== undefined && parts.mi !== undefined) {
    const prefix = isFutureIntraday ? "~" : "";
    return `${prefix}${parts.dd} ${mon} ${parts.hh}:${parts.mi}`;
  }

  return `${parts.dd} ${mon} ${parts.yyyy}`;
}

/**
 * Formats an elapsed time/bar span cleanly for Pure Time and Price+Time modes:
 * - Intraday: "12 bars (3h)" or "15 bars (45m)"
 * - Daily (1D natural calendar columns): "18 cal days" (never mislabels calendar days as trading bars)
 * - Weekly (1W): "8 wks"
 * - Monthly (1M): "6 mos"
 */
export function formatElapsedTimeSpan(
  startCol: number,
  endCol: number,
  currentTimeframe: string = "1D"
): string {
  const safeSCol = Number.isFinite(startCol) && startCol >= 0 ? startCol : 0;
  const safeECol = Number.isFinite(endCol) && endCol >= 0 ? endCol : 0;
  const rawSpan = Math.abs(safeECol - safeSCol);
  const rounded = Math.round(rawSpan);
  const spec = parseTimeframeSpec(currentTimeframe || "1D");
  const canonical = spec?.canonical || "1D";
  const tfMin = spec?.minutes ?? 1440;

  if (rounded === 0) {
    return tfMin < 1440 ? "0 bars" : canonical === "1M" ? "0 mos" : canonical === "1W" ? "0 wks" : "0 cal days";
  }

  if (tfMin < 1440) {
    const unitLabel = rounded === 1 ? "bar" : "bars";
    const totalMin = rounded * tfMin;
    if (totalMin >= 60) {
      const hrs = Math.floor(totalMin / 60);
      const rem = totalMin % 60;
      const dur = rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
      return `${rounded} ${unitLabel} (${dur})`;
    }
    return `${rounded} ${unitLabel} (${totalMin}m)`;
  }

  if (canonical === "1M") {
    return rounded === 1 ? "1 mo" : `${rounded} mos`;
  }
  if (canonical === "1W") {
    return rounded === 1 ? "1 wk" : `${rounded} wks`;
  }
  return rounded === 1 ? "1 cal day" : `${rounded} cal days`;
}

/**
 * Formats a single anchor point according to the active Measurement Scale mode:
 * - PRICE: "₹24,512.5"
 * - TIME: "14 Oct 2024" (HTF) / "14 Oct 11:30" (Intraday)
 * - PRICE_TIME: "14 Oct 2024 · ₹24,512.5"
 */
export function formatAnchorCoordinate(
  dateOrTs: string | undefined,
  col: number,
  price: number,
  candles: readonly CandleData[] | undefined,
  currentTimeframe: string = "1D",
  mode: MeasurementScaleMode = "PRICE_TIME"
): string {
  if (mode === "PRICE") {
    return formatInrPrice(price);
  }
  const dt = formatCoordDateTime(dateOrTs, col, candles, currentTimeframe);
  if (mode === "TIME") {
    return dt;
  }
  return `${dt} · ${formatInrPrice(price)}`;
}

/**
 * Formats a compact 2-point span readout according to the active Measurement Scale mode:
 * - Chronologically normalizes endpoints (left -> right) so right-to-left drawing never inverts Δ₹ sign.
 * - Uses continuous rawSpan (>= 1e-4) for exact signed slope (₹/day, ₹/wk, ₹/mo, or ₹/bar).
 */
export function formatTrendlineSpan(
  startCol: number,
  startPrice: number,
  endCol: number,
  endPrice: number,
  currentTimeframe: string = "1D",
  mode: MeasurementScaleMode = "PRICE_TIME"
): string {
  const safeSCol = Number.isFinite(startCol) && startCol >= 0 ? startCol : 0;
  const safeECol = Number.isFinite(endCol) && endCol >= 0 ? endCol : 0;
  const safeSP = Number.isFinite(startPrice) && startPrice >= 0 ? startPrice : 0;
  const safeEP = Number.isFinite(endPrice) && endPrice >= 0 ? endPrice : 0;

  // Normalize left-to-right so bullish/bearish price delta and slope always match chart direction
  const leftToRight = safeECol >= safeSCol;
  const dPrice = leftToRight ? safeEP - safeSP : safeSP - safeEP;
  const rawSpan = Math.abs(safeECol - safeSCol);

  if (mode === "PRICE") {
    return `Δ ${formatSignedInrDelta(dPrice)}`;
  }
  if (mode === "TIME") {
    return formatElapsedTimeSpan(safeSCol, safeECol, currentTimeframe);
  }

  const spec = parseTimeframeSpec(currentTimeframe || "1D");
  const canonical = spec?.canonical || "1D";
  const tfMin = spec?.minutes ?? 1440;
  const timePart = formatElapsedTimeSpan(safeSCol, safeECol, currentTimeframe);
  const rateUnit =
    tfMin < 1440 ? "bar" : canonical === "1M" ? "mo" : canonical === "1W" ? "wk" : "day";

  if (rawSpan >= 0.5) {
    const signedRate = formatSignedInrDelta(dPrice / rawSpan);
    return `${formatSignedInrDelta(dPrice)} · ${timePart} (${signedRate}/${rateUnit})`;
  }
  return `${formatSignedInrDelta(dPrice)} · ${timePart}`;
}

function rectsOverlap(a: CalloutRect, b: CalloutRect, pad = 2): boolean {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  );
}

/**
 * Draws a compact, parchment-backed coordinate callout pill clamped strictly inside Quadrant I,
 * kept clear of the full top toolbar (46px), the 312px top-right BaseUnitCornerReadout card
 * (and stacked overlay card when active), and any previously placed pills in occupiedRects.
 */
export function drawClampedCalloutPill(params: {
  ctx: CanvasRenderingContext2D;
  text: string;
  anchorX: number;
  anchorY: number;
  color: string;
  bounds: CalloutClipBounds;
  offsetX?: number;
  offsetY?: number;
  align?: "center" | "left" | "right";
  bgAlpha?: number;
  hasOverlayHud?: boolean;
  overlayHudCount?: number;
  occupiedRects?: CalloutRect[];
}): CalloutRect | null {
  const {
    ctx,
    text,
    anchorX,
    anchorY,
    color,
    bounds,
    offsetX = 0,
    offsetY = -16,
    align = "center",
    bgAlpha = 0.95,
    hasOverlayHud = false,
    overlayHudCount,
    occupiedRects,
  } = params;

  if (!text || bounds.right - bounds.left < 40 || bounds.bottom - bounds.top < 24) {
    return null;
  }

  ctx.save();
  ctx.setLineDash([]);
  ctx.font = "bold 9px 'Courier New', Courier, monospace";
  const textW = ctx.measureText(text).width;
  const padX = 6;
  const w = Math.ceil(textW + padX * 2);
  const h = 16;

  let x = anchorX + offsetX;
  if (align === "center") x -= w / 2;
  else if (align === "right") x -= w;

  let y = anchorY + offsetY - h / 2;

  const margin = 5;
  // Full-width top toolbar band clearance (toolbar sits at top: 34px, height: 34px -> ~44px into Q1)
  const toolbarClearBottom = bounds.top + 46;
  // Top-right BaseUnitCornerReadout is 312px wide (+20px margin = 332px).
  // Account for 0, 1, or 2+ stacked overlay HUD cards and narrow-viewport toolbar collision pushdown (P1-2).
  const effectiveOverlayCount =
    typeof overlayHudCount === "number" && Number.isFinite(overlayHudCount)
      ? Math.max(0, Math.floor(overlayHudCount))
      : hasOverlayHud
      ? 1
      : 0;
  const isNarrowViewport = bounds.right - bounds.left < 1180;
  const hudClearancePx =
    effectiveOverlayCount >= 2
      ? isNarrowViewport
        ? 164
        : 124
      : effectiveOverlayCount === 1
      ? isNarrowViewport
        ? 124
        : 88
      : isNarrowViewport
      ? 88
      : 48;
  const rightHudLeft = bounds.right - 332;
  const rightHudBottom = bounds.top + hudClearancePx;

  x = Math.max(bounds.left + margin, Math.min(bounds.right - w - margin, Math.round(x)));
  y = Math.max(toolbarClearBottom, Math.min(bounds.bottom - h - margin, Math.round(y)));

  if (x + w > rightHudLeft && y < rightHudBottom) {
    y = Math.min(bounds.bottom - h - margin, rightHudBottom + 4);
  }

  // Avoid overlapping previously placed callout pills in the same render pass (P1-1: always push first pill)
  if (occupiedRects) {
    if (occupiedRects.length > 0) {
      const candidate: CalloutRect = { x, y, w, h };
      const step = h + 4;
      const hStep = w + 6;
      const collidesAt = (c: CalloutRect) => occupiedRects.some((r) => rectsOverlap(c, r));
      const minY = x + w > rightHudLeft ? rightHudBottom + 4 : toolbarClearBottom;
      const maxY = bounds.bottom - h - margin;
      let placed = !collidesAt(candidate);
      for (let attempt = 0; attempt < 10 && !placed; attempt++) {
        const dir = attempt % 2 === 0 ? 1 : -1;
        const mult = Math.floor(attempt / 2) + 1;
        const nextY = y + dir * mult * step;
        if (nextY >= minY && nextY <= maxY) {
          const trial: CalloutRect = { x, y: nextY, w, h };
          if (!collidesAt(trial)) {
            candidate.y = nextY;
            placed = true;
          }
        }
      }
      // Horizontal fallback when all vertical slots are exhausted or out of bounds
      if (!placed) {
        for (const sx of [hStep, -hStep, hStep * 2, -hStep * 2]) {
          const nx = x + sx;
          if (nx < bounds.left + margin || nx + w > bounds.right - margin) continue;
          if (nx + w > rightHudLeft && y < rightHudBottom) continue;
          const trial: CalloutRect = { x: nx, y, w, h };
          if (!collidesAt(trial)) {
            candidate.x = nx;
            placed = true;
            break;
          }
        }
      }
      x = candidate.x;
      y = candidate.y;
    }
    occupiedRects.push({ x, y, w, h });
  }

  ctx.fillStyle = `rgba(250, 249, 245, ${bgAlpha})`;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, 3.5);
  else ctx.rect(x, y, w, h);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
  ctx.restore();

  return { x, y, w, h };
}
