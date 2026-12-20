import { DataDisplayCoordinator } from "../data-display/DataDisplayCoordinator";
import { useGridState } from "../../store/useGridState";
import { clampQ1, normalizeTimeframeKey, parseWallClockMs } from "./SeedEngine";

let pendingInspectTimers: ReturnType<typeof setTimeout>[] = [];

function cancelPendingInspectTimers(): void {
  for (const t of pendingInspectTimers) {
    clearTimeout(t);
  }
  pendingInspectTimers = [];
}

/**
 * Centers the viewport horizontally on the candle matching `seedDate` on 1m,
 * accounting for the 84px left price axis offset and Quadrant I pan clamping.
 */
function centerViewportOnSeedDate(seedDate: string): void {
  const store = useGridState.getState();
  if (normalizeTimeframeKey(store.timePerUnit) !== "1m") return;
  const candles = store.candles;
  if (!candles || candles.length === 0 || !seedDate) return;

  const clean = seedDate.trim();
  const targetMs = parseWallClockMs(clean);

  let match = candles.find(
    (c) => c.timestamp === clean || c.timestamp.startsWith(clean) || clean.startsWith(c.timestamp)
  );
  if (!match && Number.isFinite(targetMs)) {
    let minDiff = Infinity;
    for (const c of candles) {
      const cMs = parseWallClockMs(c.timestamp);
      if (!Number.isFinite(cMs)) continue;
      const diff = Math.abs(cMs - targetMs);
      if (diff < minDiff) {
        minDiff = diff;
        match = c;
      }
    }
  }
  if (!match) return;

  const viewportW = typeof window !== "undefined" ? window.innerWidth : 1440;
  const leftOffset = store.showLeftAxis ? 84 : 0;
  const rightOffset = store.showRightAxis ? 88 : 0;
  const scaledBase = store.baseUnit * store.zoom;
  if (!Number.isFinite(scaledBase) || scaledBase <= 0) return;

  const safeCol = Math.round(clampQ1(match.gridCol));
  const drawableCenterX = leftOffset + Math.max(120, viewportW - leftOffset - rightOffset) * 0.5;
  const targetPanX = Math.round(drawableCenterX - safeCol * scaledBase);
  store.setPanX(targetPanX);
}

/**
 * Inspects a seed on its exact resolved timeframe:
 * - "1D": uses DataDisplayCoordinator.drillDownTo1D (switches to 1D + centers viewport)
 * - "1m": cancels prior pending timers, switches to 1m, and centers viewport cleanly
 */
export function inspectSeedOnTargetTimeframe(
  date: string,
  price: number,
  targetTf: "1D" | "1m"
): void {
  cancelPendingInspectTimers();
  if (targetTf === "1D") {
    DataDisplayCoordinator.drillDownTo1D(date, price, "NONE");
    return;
  }
  DataDisplayCoordinator.setTimeframe("1m");
  centerViewportOnSeedDate(date);
  pendingInspectTimers.push(setTimeout(() => centerViewportOnSeedDate(date), 250));
  pendingInspectTimers.push(setTimeout(() => centerViewportOnSeedDate(date), 900));
}
