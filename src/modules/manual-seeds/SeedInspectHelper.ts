import { DataDisplayCoordinator } from "../data-display/DataDisplayCoordinator";
import { useGridState } from "../../store/useGridState";

/**
 * Centers the viewport horizontally on the candle matching `seedDate` (1m or 1D)
 * while respecting Quadrant I pan clamping.
 */
function centerViewportOnSeedDate(seedDate: string): void {
  const store = useGridState.getState();
  const candles = store.candles;
  if (!candles || candles.length === 0 || !seedDate) return;

  const clean = seedDate.trim();
  const targetMs = Date.parse(clean.includes("T") ? clean : clean.replace(" ", "T"));

  let match = candles.find(
    (c) => c.timestamp === clean || c.timestamp.startsWith(clean) || clean.startsWith(c.timestamp)
  );
  if (!match && Number.isFinite(targetMs)) {
    let minDiff = Infinity;
    for (const c of candles) {
      const cMs = Date.parse(c.timestamp.includes("T") ? c.timestamp : c.timestamp.replace(" ", "T"));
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
  const scaledBase = store.baseUnit * store.zoom;
  const targetPanX = Math.round(viewportW * 0.5 - match.gridCol * scaledBase);
  store.setPanX(targetPanX);
}

/**
 * Inspects a seed on its exact resolved timeframe:
 * - "1D": uses DataDisplayCoordinator.drillDownTo1D (switches to 1D + centers viewport)
 * - "1m": switches to 1m AND centers viewport on that exact 1-minute bar
 */
export function inspectSeedOnTargetTimeframe(
  date: string,
  price: number,
  targetTf: "1D" | "1m"
): void {
  if (targetTf === "1D") {
    DataDisplayCoordinator.drillDownTo1D(date, price, "NONE");
    return;
  }
  DataDisplayCoordinator.setTimeframe("1m");
  centerViewportOnSeedDate(date);
  setTimeout(() => centerViewportOnSeedDate(date), 250);
  setTimeout(() => centerViewportOnSeedDate(date), 900);
}
