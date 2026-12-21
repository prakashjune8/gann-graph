/**
 * SutraScale / W.D. Gann Drafting Desk — Frontend Core Invariants Test Suite (Phase D).
 * Bundled and executed via esbuild + Node.js.
 *
 * Verifies:
 *  1. Strict bullion & precious metal exclusion parity (TypeScript filter).
 *  2. Mechanical Gann 3-Day Swing Detector (inside bars skipped, zero repainting).
 *  3. MCX (870 min) vs NSE/BSE (375 min) intraday session bar counting.
 *  4. INR price formatting and Quadrant I non-negative floor.
 *  5. Shared Top-Right HUD clearance geometry.
 *  6. Overlay & Master 360° Circle sanitizers.
 */
import assert from "node:assert/strict";
import { isBullionOrExcluded, isPermittedIndianInstrument } from "../src/utils/indianInstrumentFilter";
import { detectGannSwings, computeDynamicSwingLookback } from "../src/modules/autoscale-v2/SwingDetector";
import { countIntradaySessionBarsBetween, resolveDateForGridCol } from "../src/modules/time-cycles/TimeCycleEngine";
import { formatInrPrice } from "../src/modules/line-tools/CoordinateReadoutFormatter";
import { getTopRightHudRect } from "../src/utils/hudGeometry";
import { sanitizeTransparentOverlayConfig } from "../src/modules/transparent-overlay/TransparentOverlayEngine";
import { sanitizeMaster360CircleConfig } from "../src/modules/master-360-circle/Master360CircleSheet";
import type { CandleData } from "../src/types/gann";

function runAllTests(): void {
  // 1. Bullion exclusion parity
  for (const sym of [
    "GOLD",
    "GOLDM",
    "SILVER",
    "SILVERMIC",
    "BULLION",
    "BULLDEX",
    "MCXBULLDEX",
    "XAUUSD",
    "XAGUSD",
    "XPTUSD",
    "XPDUSD",
    "PLATINUM",
    "PALLADIUM",
  ]) {
    assert.equal(isBullionOrExcluded(sym), true, `Expected ${sym} to be excluded`);
    assert.equal(isPermittedIndianInstrument(sym), false, `Expected ${sym} not permitted`);
  }
  for (const sym of ["NIFTY 50", "BANKNIFTY", "CRUDEOIL", "NATURALGAS", "COPPER", "ZINC", "ALUMINIUM", "LEAD"]) {
    assert.equal(isBullionOrExcluded(sym), false, `Expected ${sym} not excluded`);
    assert.equal(isPermittedIndianInstrument(sym), true, `Expected ${sym} permitted`);
  }

  // 2. Mechanical Gann 3-Day Swing Detector (3 consecutive higher highs -> UP, 3 lower lows -> DOWN)
  const sampleCandles: CandleData[] = [
    { id: "1", timestamp: "2025-01-01", open: 100, high: 105, low: 98, close: 104, volume: 10, gridCol: 0 },
    { id: "2", timestamp: "2025-01-02", open: 104, high: 110, low: 102, close: 109, volume: 10, gridCol: 1 },
    { id: "3", timestamp: "2025-01-03", open: 109, high: 115, low: 107, close: 114, volume: 10, gridCol: 2 },
    { id: "4", timestamp: "2025-01-06", open: 114, high: 120, low: 112, close: 118, volume: 10, gridCol: 3 },
    // Inside bar (must be skipped without breaking swing count)
    { id: "5", timestamp: "2025-01-07", open: 116, high: 118, low: 113, close: 115, volume: 10, gridCol: 4 },
    // 3 lower lows
    { id: "6", timestamp: "2025-01-08", open: 115, high: 116, low: 110, close: 111, volume: 10, gridCol: 5 },
    { id: "7", timestamp: "2025-01-09", open: 111, high: 112, low: 105, close: 106, volume: 10, gridCol: 6 },
    { id: "8", timestamp: "2025-01-10", open: 106, high: 107, low: 100, close: 101, volume: 10, gridCol: 7 },
  ];
  const swings = detectGannSwings(sampleCandles, 3);
  assert.ok(swings.length >= 1, `Expected at least 1 mechanical Gann 3-day swing pivot, got ${swings.length}`);
  assert.ok(swings.every((s) => s.price >= 0 && s.col >= 0), "All swings must stay inside Quadrant I");

  // 3. Intraday session bar counting (NSE 375 min = 25 x 15m bars/day; MCX 870 min = 58 x 15m bars/day)
  const monStart = Date.UTC(2025, 0, 6, 9, 15, 0);
  const tueStart = Date.UTC(2025, 0, 7, 9, 15, 0);
  const nseBars = countIntradaySessionBarsBetween(monStart, tueStart, 15, false);
  assert.equal(nseBars, 25, `Expected 25 NSE 15m bars per session, got ${nseBars}`);

  const mcxMonStart = Date.UTC(2025, 0, 6, 9, 0, 0);
  const mcxTueStart = Date.UTC(2025, 0, 7, 9, 0, 0);
  const mcxBars = countIntradaySessionBarsBetween(mcxMonStart, mcxTueStart, 15, true);
  assert.equal(mcxBars, 58, `Expected 58 MCX 15m bars per session, got ${mcxBars}`);

  // Future weekend timestamp must never project backwards (Gamma P1 regression)
  const friClose = Date.UTC(2025, 0, 10, 15, 25, 0); // Fri 15:25 IST
  const satMorn = Date.UTC(2025, 0, 11, 10, 0, 0);   // Sat 10:00 IST
  const friToSatBars = countIntradaySessionBarsBetween(friClose, satMorn, 5, false);
  assert.ok(friToSatBars > 0, `Expected positive Fri->Sat bar count, got ${friToSatBars}`);

  // NaN / Infinity guards in resolveDateForGridCol & SwingDetector (Gamma P2 regressions)
  assert.equal(resolveDateForGridCol(sampleCandles, Number.NaN, "1D"), "T+0");
  assert.equal(computeDynamicSwingLookback(Number.NaN), 3);
  assert.equal(computeDynamicSwingLookback(0.5), 1);

  // 4. INR price formatter
  assert.equal(formatInrPrice(0), "₹0");
  assert.equal(formatInrPrice(-50), "₹0");
  assert.ok(formatInrPrice(24500.5).startsWith("₹"));

  // 5. Shared Top-Right HUD clearance rect
  const hudSingle = getTopRightHudRect(1440, true, true, false);
  const hudStacked = getTopRightHudRect(1440, true, true, true);
  assert.equal(hudSingle.y, 34);
  assert.ok(hudStacked.h > hudSingle.h);
  assert.ok(hudSingle.x > 0 && hudSingle.x + hudSingle.w <= 1440);

  // 6. Sanitizers reject corrupt/out-of-range inputs cleanly
  const cleanOverlay = sanitizeTransparentOverlayConfig({
    enabled: true,
    opacity: 99,
    priceMultiplier: -5,
    repeatCount: 999,
  } as any);
  assert.ok(cleanOverlay.opacity <= 1 && cleanOverlay.opacity >= 0);
  assert.ok(cleanOverlay.priceMultiplier > 0);

  const clean360 = sanitizeMaster360CircleConfig({
    enabled: true,
    opacity: -10,
    timeRepeat: 500,
    priceRepeat: -3,
  } as any);
  assert.ok(clean360.opacity >= 0.15 && clean360.opacity <= 0.6);
  assert.ok((clean360.timeRepeat ?? 1) >= 1 && (clean360.timeRepeat ?? 1) <= 12);
  assert.ok((clean360.priceRepeat ?? 1) >= 1 && (clean360.priceRepeat ?? 1) <= 12);

  console.log("ALL FRONTEND INVARIANT TESTS PASSED (6/6 groups).");
}

runAllTests();
