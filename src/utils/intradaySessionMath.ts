/**
 * Session-exact intraday bar counting (standalone, dependency-free so Gann Angles, Line Tools and
 * Time Cycles can all share it without circular imports).
 *
 * NSE/BSE: 09:15-15:30 IST (375 min/day) Mon-Fri.  MCX: 09:00-23:30 IST (870 min/day) Mon-Fri.
 * All timestamps are timezone-agnostic IST wall-clock milliseconds (Date.UTC of the wall-clock fields).
 * This is the exact inverse of `stepIntradaySessionMs` in TimeCycleEngine.ts.
 */

const MS_PER_DAY = 86_400_000;

export function getIntradaySessionBounds(isMcx: boolean): { startMin: number; endMin: number } {
  return isMcx
    ? { startMin: 9 * 60, endMin: 23 * 60 + 30 }
    : { startMin: 9 * 60 + 15, endMin: 15 * 60 + 30 };
}

function startOfDayMs(ms: number): number {
  const dt = new Date(ms);
  return Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
}

/** Count Mon-Fri days in the half-open interval (dayA, dayB] where both are UTC midnight values and dayB >= dayA. */
function weekdaysAfterThrough(dayA: number, dayB: number): number {
  const totalDays = Math.round((dayB - dayA) / MS_PER_DAY);
  if (totalDays <= 0) return 0;
  const fullWeeks = Math.floor(totalDays / 7);
  let count = fullWeeks * 5;
  const rem = totalDays - fullWeeks * 7;
  let cursor = dayA + fullWeeks * 7 * MS_PER_DAY;
  for (let i = 0; i < rem; i++) {
    cursor += MS_PER_DAY;
    const dow = new Date(cursor).getUTCDay();
    if (dow !== 0 && dow !== 6) count++;
  }
  return count;
}

/**
 * Returns the (possibly fractional) number of `tfMinutes` bars between two IST wall-clock timestamps,
 * counting ONLY exchange session minutes on Mon-Fri. Positive when targetWcMs > baseWcMs.
 */
export function countIntradaySessionBarsBetween(
  baseWcMs: number,
  targetWcMs: number,
  tfMinutes: number,
  isMcx: boolean
): number {
  if (!Number.isFinite(baseWcMs) || !Number.isFinite(targetWcMs)) return 0;
  if (targetWcMs < baseWcMs) {
    return -countIntradaySessionBarsBetween(targetWcMs, baseWcMs, tfMinutes, isMcx);
  }
  const safeTf = Math.max(1, tfMinutes);
  const { startMin, endMin } = getIntradaySessionBounds(isMcx);
  const barsPerDay = Math.max(1, Math.ceil((endMin - startMin) / safeTf));

  const barPosInDay = (ms: number): number => {
    const dt = new Date(ms);
    const curMin = dt.getUTCHours() * 60 + dt.getUTCMinutes() + dt.getUTCSeconds() / 60;
    const raw = (curMin - startMin) / safeTf;
    return Math.max(0, Math.min(barsPerDay, raw));
  };

  const baseDay = startOfDayMs(baseWcMs);
  const targetDay = startOfDayMs(targetWcMs);
  const tradingDays = weekdaysAfterThrough(baseDay, targetDay);
  const baseIdx = Math.min(barsPerDay - 1, Math.floor(barPosInDay(baseWcMs)));
  const targetDow = new Date(targetDay).getUTCDay();
  // Target on a weekend collapses to the session open of the next trading day boundary (no phantom bars)
  const targetIdx = targetDow === 0 || targetDow === 6 ? 0 : barPosInDay(targetWcMs);
  return tradingDays * barsPerDay + (targetIdx - baseIdx);
}
