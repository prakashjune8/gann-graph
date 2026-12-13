import { CandleData } from "../../types/gann";
import { getTimeframeMinutes } from "../../utils/indianInstrumentFilter";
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

/**
 * Formats a non-negative INR price cleanly for Indian indices, NIFTY 50 options,
 * and MCX base metals & energy futures (strictly >= 0, never NaN/Infinity).
 */
export function formatInrPrice(price: number): string {
  const safe = Number.isFinite(price) && price >= 0 ? price : 0;
  const maxFrac = safe > 0 && safe < 1 ? 4 : 2;
  return `₹${safe.toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFrac,
  })}`;
}

/**
 * Formats a signed INR price difference (e.g., "+₹412.5" or "-₹85.2").
 */
export function formatSignedInrDelta(delta: number): string {
  if (!Number.isFinite(delta) || Math.abs(delta) < 1e-6) return "₹0";
  const sign = delta > 0 ? "+" : "-";
  const abs = Math.abs(delta);
  const maxFrac = abs > 0 && abs < 1 ? 4 : 2;
  return `${sign}₹${abs.toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFrac,
  })}`;
}

/**
 * Formats a resolved date/timestamp string cleanly according to active timeframe:
 * - HTF (1M, 1W, 1D): "DD MMM YYYY" (e.g. "14 Oct 2024")
 * - Intraday (1m..60m/1H/custom): "DD MMM HH:MM" (e.g. "14 Oct 11:30")
 * Falls back seamlessly to resolveDateForGridCol (including future-extrapolated columns).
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
  // On intraday charts, if stored date has no HH:MM, resolve from active candles/col
  const hasTime = /\d{1,2}:\d{2}/.test(raw);
  if ((!raw || raw.startsWith("T+") || (isIntraday && !hasTime)) && candles && candles.length > 0) {
    raw = resolveDateForGridCol(candles as CandleData[], Math.round(safeCol), currentTimeframe);
  }

  if (!raw || raw.startsWith("T+")) {
    return `T+${Math.round(safeCol)}`;
  }

  const m = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2}))?/);
  if (!m) {
    return raw.slice(0, isIntraday ? 16 : 10);
  }

  const year = m[1];
  const monthIdx = parseInt(m[2], 10) - 1;
  const day = String(parseInt(m[3], 10)).padStart(2, "0");
  const mon = MONTH_ABBR[monthIdx] || m[2];

  if (isIntraday && m[4] !== undefined && m[5] !== undefined) {
    const hh = String(parseInt(m[4], 10)).padStart(2, "0");
    return `${day} ${mon} ${hh}:${m[5]}`;
  }

  return `${day} ${mon} ${year}`;
}

/**
 * Formats an elapsed time/bar span cleanly for Pure Time and Price+Time modes:
 * - Intraday: "12 bars (3h)" or "15 bars (45m)"
 * - Daily: "18 bars (18d)"
 * - Weekly: "8 bars (8w)"
 * - Monthly: "6 bars (6mo)"
 */
export function formatElapsedTimeSpan(
  startCol: number,
  endCol: number,
  currentTimeframe: string = "1D"
): string {
  const safeSCol = Number.isFinite(startCol) && startCol >= 0 ? startCol : 0;
  const safeECol = Number.isFinite(endCol) && endCol >= 0 ? endCol : 0;
  const barSpan = Math.round(Math.abs(safeECol - safeSCol));
  const unitLabel = barSpan === 1 ? "bar" : "bars";
  const tf = (currentTimeframe || "1D").trim();
  const tfMin = getTimeframeMinutes(tf) ?? 1440;

  if (barSpan === 0) return `0 bars`;
  if (tfMin < 1440) {
    const totalMin = barSpan * tfMin;
    if (totalMin >= 60) {
      const hrs = Math.floor(totalMin / 60);
      const rem = totalMin % 60;
      const dur = rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
      return `${barSpan} ${unitLabel} (${dur})`;
    }
    return `${barSpan} ${unitLabel} (${totalMin}m)`;
  }
  if (tf === "1M" || tf.toUpperCase() === "MONTHLY") {
    return `${barSpan} ${unitLabel} (${barSpan}mo)`;
  }
  if (tf === "1W" || tf.toUpperCase() === "WEEKLY") {
    return `${barSpan} ${unitLabel} (${barSpan}w)`;
  }
  return `${barSpan} ${unitLabel} (${barSpan}d)`;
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
 * - PRICE: "Δ +₹412.5"
 * - TIME: "18 bars (18d)" / "12 bars (3h)"
 * - PRICE_TIME: "+₹412.5 · 18 bars (₹22.9/bar)"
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

  const dPrice = safeEP - safeSP;
  const barSpan = Math.round(Math.abs(safeECol - safeSCol));

  if (mode === "PRICE") {
    return `Δ ${formatSignedInrDelta(dPrice)}`;
  }
  if (mode === "TIME") {
    return formatElapsedTimeSpan(safeSCol, safeECol, currentTimeframe);
  }

  const unitLabel = barSpan === 1 ? "bar" : "bars";
  if (barSpan > 0) {
    const rate = Math.abs(dPrice) / barSpan;
    const rateStr = formatInrPrice(rate);
    return `${formatSignedInrDelta(dPrice)} · ${barSpan} ${unitLabel} (${rateStr}/bar)`;
  }
  return `${formatSignedInrDelta(dPrice)} · 0 bars`;
}

/**
 * Draws a compact, parchment-backed coordinate callout pill clamped strictly inside Quadrant I
 * and kept clear of top-left / top-right HUD boxes and axis rulers.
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
}): { x: number; y: number; w: number; h: number } | null {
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

  // Keep clear of top-left X/Y scale box (~210px wide, 68px tall) and top-right 1/8" corner readout (~156px wide, 54px tall)
  const topSafeMargin = 6;
  const margin = 5;
  x = Math.max(bounds.left + margin, Math.min(bounds.right - w - margin, Math.round(x)));
  y = Math.max(bounds.top + topSafeMargin, Math.min(bounds.bottom - h - margin, Math.round(y)));

  // If pill lands in top-left scale box zone or top-right 1/8" readout zone, nudge downward cleanly
  const inTopLeftHud = x < bounds.left + 215 && y < bounds.top + 66;
  const inTopRightHud = x + w > bounds.right - 160 && y < bounds.top + 56;
  if (inTopLeftHud) {
    y = Math.min(bounds.bottom - h - margin, bounds.top + 70);
  } else if (inTopRightHud) {
    y = Math.min(bounds.bottom - h - margin, bounds.top + 60);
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
