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
import { computeMechanicalTrend1D } from "../src/modules/autoscale-v2/MechanicalTrendEngine";
import { computeMechanicalTrend2D } from "../src/modules/autoscale-v2/TwoDayMechanicalTrendEngine";
import { computeMechanicalTrend3D } from "../src/modules/autoscale-v2/ThreeDayMechanicalTrendEngine";
import {
  computeSwingBalanceLegs,
  sliceVisibleSwingBalanceLegs,
  clearSwingBalanceCache,
  sanitizeSwingBalanceDisplayMode,
} from "../src/modules/autoscale-v2/SwingBalanceEngine";
import { countIntradaySessionBarsBetween, resolveDateForGridCol } from "../src/modules/time-cycles/TimeCycleEngine";
import { formatInrPrice } from "../src/modules/line-tools/CoordinateReadoutFormatter";
import { getTopRightHudRect } from "../src/utils/hudGeometry";
import { sanitizeTransparentOverlayConfig } from "../src/modules/transparent-overlay/TransparentOverlayEngine";
import { sanitizeMaster360CircleConfig } from "../src/modules/master-360-circle/Master360CircleSheet";
import {
  computeHarmonicResistanceLevels,
  computeHarmonicResistanceStep,
  sanitizeHarmonicResistanceConfig,
  DEFAULT_HARMONIC_RESISTANCE_CONFIG,
} from "../src/modules/autoscale-v2/HarmonicBaseResistanceEngine";
import { MenuBarUISupport } from "../src/modules/menu-bar/MenuBarUISupport";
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

  // 7. W.D. Gann 1-Day Mechanical Trend Line invariants
  const trendCandles: CandleData[] = [
    // Bar 0 & 1: UP leg tracking highs (105 -> 112)
    { id: "t0", timestamp: "2025-02-03", open: 100, high: 105, low: 98, close: 104, volume: 10, gridCol: 0 },
    { id: "t1", timestamp: "2025-02-04", open: 104, high: 112, low: 101, close: 110, volume: 10, gridCol: 1 },
    // Bar 2: Inside bar (high 110 <= 112, low 103 >= 101) -> MUST hold flat at 112 without flipping leg
    { id: "t2", timestamp: "2025-02-05", open: 108, high: 110, low: 103, close: 105, volume: 10, gridCol: 2 },
    // Bar 3: 1-Bar Reversal Flip DOWN (low 99 < refLow 101) -> drops to 99
    { id: "t3", timestamp: "2025-02-06", open: 105, high: 107, low: 99, close: 100, volume: 10, gridCol: 3 },
    // Bar 4: DOWN continuation (low 94) -> tracks 94
    { id: "t4", timestamp: "2025-02-07", open: 100, high: 102, low: 94, close: 95, volume: 10, gridCol: 4 },
    // Bar 5: Outside green bar (high 108 > 102 AND low 90 < 94, close 107 > open 92) -> same-day two-point switch: (5, 90) -> (5, 108)
    { id: "t5", timestamp: "2025-02-10", open: 92, high: 108, low: 90, close: 107, volume: 10, gridCol: 5 },
    // Bar 6: Invalid / zero / NaN OHLC bar -> MUST be rejected cleanly
    { id: "t6", timestamp: "2025-02-11", open: 0, high: Number.NaN, low: -5, close: 0, volume: 0, gridCol: 6 },
    // Bar 7: Negative gridCol -> MUST be rejected cleanly
    { id: "t7", timestamp: "2025-02-12", open: 100, high: 110, low: 95, close: 105, volume: 10, gridCol: -1 },
  ];
  const trendRes = computeMechanicalTrend1D(trendCandles);
  // 6 valid bars + 1 extra switchover vertex on outside bar 5 = 7 vertices
  assert.equal(trendRes.vertices.length, 7, "Invalid OHLC & negative gridCol bars must be filtered out");
  assert.equal(trendRes.vertices[0].leg, "UP");
  assert.equal(trendRes.vertices[0].price, 105);
  assert.equal(trendRes.vertices[1].leg, "UP");
  assert.equal(trendRes.vertices[1].price, 112);
  // Inside bar flat hold
  assert.equal(trendRes.vertices[2].isInsideFlat, true);
  assert.equal(trendRes.vertices[2].leg, "UP");
  assert.equal(trendRes.vertices[2].price, 112);
  assert.equal(trendRes.vertices[2].isReversalFlip, false);
  // 1-bar reversal DOWN
  assert.equal(trendRes.vertices[3].leg, "DOWN");
  assert.equal(trendRes.vertices[3].anchorType, "LOW");
  assert.equal(trendRes.vertices[3].price, 99);
  assert.equal(trendRes.vertices[3].isReversalFlip, true);
  // DOWN continuation
  assert.equal(trendRes.vertices[4].leg, "DOWN");
  assert.equal(trendRes.vertices[4].price, 94);
  // Outside green bar two-point same-day switchover: (5, 90) [DOWN/LOW] -> (5, 108) [UP/HIGH]
  assert.equal(trendRes.vertices[5].gridCol, 5);
  assert.equal(trendRes.vertices[5].leg, "DOWN");
  assert.equal(trendRes.vertices[5].anchorType, "LOW");
  assert.equal(trendRes.vertices[5].price, 90);
  assert.equal(trendRes.vertices[5].isIntraBarSwitchover, true);
  assert.equal(trendRes.vertices[6].gridCol, 5);
  assert.equal(trendRes.vertices[6].leg, "UP");
  assert.equal(trendRes.vertices[6].anchorType, "HIGH");
  assert.equal(trendRes.vertices[6].price, 108);
  assert.equal(trendRes.vertices[6].isReversalFlip, true);
  assert.equal(trendRes.vertices[6].isIntraBarSwitchover, true);
  assert.ok(trendRes.vertices.every((v) => v.price >= 0 && v.gridCol >= 0));

  // Non-repainting check: appending a new live bar must NOT alter any prior confirmed vertex
  const extendedRes = computeMechanicalTrend1D([
    ...trendCandles.slice(0, 6),
    { id: "t8", timestamp: "2025-02-11", open: 108, high: 115, low: 105, close: 114, volume: 10, gridCol: 6 },
  ]);
  assert.deepEqual(extendedRes.vertices.slice(0, 7), trendRes.vertices, "Historical vertices must never repaint on new bars");

  // 8. Test 1 Same-Day Two-Point Intra-Bar Switchover invariants (UP->DOWN & DOWN->UP)
  const test1Candles: CandleData[] = [
    // Bar 0 & 1: UP leg (high 105 -> 112, refLow 101)
    { id: "s0", timestamp: "2025-03-03", open: 100, high: 105, low: 98, close: 104, volume: 10, gridCol: 0 },
    { id: "s1", timestamp: "2025-03-04", open: 104, high: 112, low: 101, close: 110, volume: 10, gridCol: 1 },
    // Bar 2: Inside bar (high 110 <= 112, low 102 >= 101) -> stays flat at 112
    { id: "s2", timestamp: "2025-03-05", open: 108, high: 110, low: 102, close: 106, volume: 10, gridCol: 2 },
    // Bar 3: Outside bar UP -> DOWN (high 118 > 112 reached first, close 97 finishes near low 96 < 101)
    // MUST emit TWO vertices on gridCol=3: (3, 118) [UP/HIGH] then (3, 96) [DOWN/LOW]
    { id: "s3", timestamp: "2025-03-06", open: 111, high: 118, low: 96, close: 97, volume: 10, gridCol: 3 },
    // Bar 4: DOWN continuation (low 91)
    { id: "s4", timestamp: "2025-03-07", open: 97, high: 100, low: 91, close: 92, volume: 10, gridCol: 4 },
    // Bar 5: Outside bar DOWN -> UP (low 85 < 91 reached first, close 107 finishes near high 108 > 100)
    // MUST emit TWO vertices on gridCol=5: (5, 85) [DOWN/LOW] then (5, 108) [UP/HIGH]
    { id: "s5", timestamp: "2025-03-10", open: 91, high: 108, low: 85, close: 107, volume: 10, gridCol: 5 },
  ];
  const t1Res = computeMechanicalTrend1D(test1Candles);
  // 6 bars + 2 extra switchover vertices = 8 vertices total
  assert.equal(t1Res.vertices.length, 8, `Expected 8 vertices (including two 2-point switchovers), got ${t1Res.vertices.length}`);
  // Inside bar stays flat at 112
  assert.equal(t1Res.vertices[2].isInsideFlat, true);
  assert.equal(t1Res.vertices[2].price, 112);
  // Bar 3: UP -> DOWN two-point intra-bar switchover on gridCol=3
  assert.equal(t1Res.vertices[3].gridCol, 3);
  assert.equal(t1Res.vertices[3].price, 118);
  assert.equal(t1Res.vertices[3].leg, "UP");
  assert.equal(t1Res.vertices[3].anchorType, "HIGH");
  assert.equal(t1Res.vertices[3].isIntraBarSwitchover, true);
  assert.equal(t1Res.vertices[4].gridCol, 3);
  assert.equal(t1Res.vertices[4].price, 96);
  assert.equal(t1Res.vertices[4].leg, "DOWN");
  assert.equal(t1Res.vertices[4].anchorType, "LOW");
  assert.equal(t1Res.vertices[4].isIntraBarSwitchover, true);
  // Bar 5: DOWN -> UP two-point intra-bar switchover on gridCol=5
  assert.equal(t1Res.vertices[6].gridCol, 5);
  assert.equal(t1Res.vertices[6].price, 85);
  assert.equal(t1Res.vertices[6].leg, "DOWN");
  assert.equal(t1Res.vertices[6].anchorType, "LOW");
  assert.equal(t1Res.vertices[6].isIntraBarSwitchover, true);
  assert.equal(t1Res.vertices[7].gridCol, 5);
  assert.equal(t1Res.vertices[7].price, 108);
  assert.equal(t1Res.vertices[7].leg, "UP");
  assert.equal(t1Res.vertices[7].anchorType, "HIGH");
  assert.equal(t1Res.vertices[7].isIntraBarSwitchover, true);
  assert.ok(t1Res.vertices.every((v) => v.price >= 0 && v.gridCol >= 0));

  // Non-repainting check on same-day two-point switchovers
  const t1Extended = computeMechanicalTrend1D([
    ...test1Candles,
    { id: "s6", timestamp: "2025-03-11", open: 107, high: 114, low: 105, close: 112, volume: 10, gridCol: 6 },
  ]);
  assert.deepEqual(t1Extended.vertices.slice(0, 8), t1Res.vertices, "Test 1 confirmed vertices must never repaint");

  // Exact Green -> Red outside-bar top formation on primary computeMechanicalTrend1D:
  // Green bar high -> Red outside bar HIGH (top) -> same-day switch to Red bar LOW -> next Red bar LOW
  const greenToRedTop = computeMechanicalTrend1D([
    { id: "g1", timestamp: "2026-10-15", open: 100, high: 110, low: 98, close: 108, volume: 10, gridCol: 0 },
    { id: "g2", timestamp: "2026-10-16", open: 108, high: 115, low: 104, close: 114, volume: 10, gridCol: 1 },
    { id: "r3", timestamp: "2026-10-19", open: 115, high: 117, low: 101, close: 103, volume: 10, gridCol: 2 },
    { id: "r4", timestamp: "2026-10-20", open: 103, high: 112, low: 94, close: 96, volume: 10, gridCol: 3 },
  ]);
  assert.deepEqual(
    greenToRedTop.vertices.map((v) => [v.gridCol, v.price, v.leg]),
    [
      [0, 110, "UP"],
      [1, 115, "UP"],
      [2, 117, "UP"],
      [2, 101, "DOWN"],
      [3, 94, "DOWN"],
    ],
    "Green->Red outside bar must form top at red high, switch same-day to red low, then flow to next low"
  );

  // 9. W.D. Gann 3-Day Mechanical Trend Line invariants
  const trend3DCandles: CandleData[] = [
    // Bars 0-1: UP trend rising to 120
    { id: "d0", timestamp: "2025-04-01", open: 100, high: 110, low: 98, close: 108, volume: 10, gridCol: 0 },
    { id: "d1", timestamp: "2025-04-02", open: 108, high: 120, low: 106, close: 118, volume: 10, gridCol: 1 },
    // Bars 2-3: 2-day pullback (lower lows 104, 102) -> MUST NOT flip yet!
    { id: "d2", timestamp: "2025-04-03", open: 117, high: 118, low: 104, close: 106, volume: 10, gridCol: 2 },
    { id: "d3", timestamp: "2025-04-04", open: 106, high: 109, low: 102, close: 104, volume: 10, gridCol: 3 },
    // Bar 4: Resumes higher -> resets counterDays to 0, holds UP trend
    { id: "d4", timestamp: "2025-04-07", open: 105, high: 125, low: 104, close: 124, volume: 10, gridCol: 4 },
    // Bar 5: Day 1 lower low (101 < 104)
    { id: "d5", timestamp: "2025-04-08", open: 123, high: 124, low: 101, close: 105, volume: 10, gridCol: 5 },
    // Bar 6: Inside bar (high 115 <= 124, low 103 >= 101) -> MUST be ignored (counterDays stays 1)
    { id: "d6", timestamp: "2025-04-09", open: 106, high: 115, low: 103, close: 110, volume: 10, gridCol: 6 },
    // Bar 7: Day 2 lower low (98 < 101)
    { id: "d7", timestamp: "2025-04-10", open: 108, high: 110, low: 98, close: 99, volume: 10, gridCol: 7 },
    // Bar 8: Day 3 lower low (94 < 98) -> CONFIRMS 3-day reversal UP -> DOWN anchored at 94!
    { id: "d8", timestamp: "2025-04-11", open: 99, high: 100, low: 94, close: 95, volume: 10, gridCol: 8 },
    // Invalid / zero / NaN bar & negative gridCol -> MUST be filtered out
    { id: "d9", timestamp: "2025-04-14", open: 0, high: Number.NaN, low: -10, close: 0, volume: 0, gridCol: 9 },
    { id: "d10", timestamp: "2025-04-15", open: 95, high: 100, low: 90, close: 98, volume: 10, gridCol: -2 },
  ];
  const t3d = computeMechanicalTrend3D(trend3DCandles);
  assert.equal(t3d.flipCount, 1, `Expected exactly 1 confirmed 3-day flip, got ${t3d.flipCount}`);
  assert.equal(t3d.currentLeg, "DOWN");
  assert.equal(t3d.lastPrice, 94);
  const flipVert = t3d.vertices.find((v) => v.isReversalFlip);
  assert.ok(flipVert, "Expected a reversal flip vertex on Day 3");
  assert.equal(flipVert.gridCol, 8);
  assert.equal(flipVert.price, 94);
  assert.equal(flipVert.leg, "DOWN");
  assert.equal(flipVert.counterDays, 3);
  assert.ok(t3d.vertices.every((v) => v.price >= 0 && v.gridCol >= 0));
  // Verify inside bar (gridCol 6) was NOT emitted as a count marker
  assert.ok(!t3d.countMarkers.some((m) => m.gridCol === 6), "Inside bar must never increment or emit count marker");

  // 10. W.D. Gann 2-Day Mechanical Trend Line invariants
  const trend2DCandles: CandleData[] = [
    // Bars 0-1: UP trend rising to 120
    { id: "k0", timestamp: "2025-05-01", open: 100, high: 110, low: 98, close: 108, volume: 10, gridCol: 0 },
    { id: "k1", timestamp: "2025-05-02", open: 108, high: 120, low: 106, close: 118, volume: 10, gridCol: 1 },
    // Bar 2: 1-day pullback (low 104 < 106) -> MUST NOT flip yet!
    { id: "k2", timestamp: "2025-05-05", open: 117, high: 118, low: 104, close: 106, volume: 10, gridCol: 2 },
    // Bar 3: Resumes higher -> resets counterDays to 0, holds UP trend
    { id: "k3", timestamp: "2025-05-06", open: 106, high: 125, low: 105, close: 124, volume: 10, gridCol: 3 },
    // Bar 4: Day 1 lower low (101 < 105)
    { id: "k4", timestamp: "2025-05-07", open: 123, high: 124, low: 101, close: 105, volume: 10, gridCol: 4 },
    // Bar 5: Inside bar (high 116 <= 124, low 102 >= 101) -> MUST be skipped (counterDays stays 1)
    { id: "k5", timestamp: "2025-05-08", open: 106, high: 116, low: 102, close: 112, volume: 10, gridCol: 5 },
    // Bar 6: Day 2 lower low (96 < 101) -> CONFIRMS 2-day reversal UP -> DOWN anchored at 96!
    { id: "k6", timestamp: "2025-05-09", open: 108, high: 110, low: 96, close: 97, volume: 10, gridCol: 6 },
    // Bar 7: 1-day bounce in DOWN leg (high 112 > 110) -> MUST NOT flip yet!
    { id: "k7", timestamp: "2025-05-12", open: 98, high: 112, low: 97, close: 110, volume: 10, gridCol: 7 },
    // Bar 8: Day 2 higher high (116 > 112) -> CONFIRMS 2-day reversal DOWN -> UP anchored at 116!
    { id: "k8", timestamp: "2025-05-13", open: 110, high: 116, low: 108, close: 115, volume: 10, gridCol: 8 },
    // Invalid / zero / NaN & negative gridCol -> MUST be filtered out
    { id: "k9", timestamp: "2025-05-14", open: 0, high: Number.NaN, low: -5, close: 0, volume: 0, gridCol: 9 },
    { id: "k10", timestamp: "2025-05-15", open: 115, high: 120, low: 110, close: 118, volume: 10, gridCol: -1 },
  ];
  const t2d = computeMechanicalTrend2D(trend2DCandles);
  assert.equal(t2d.flipCount, 2, `Expected 2 confirmed 2-day flips (UP->DOWN & DOWN->UP), got ${t2d.flipCount}`);
  assert.equal(t2d.currentLeg, "UP");
  assert.equal(t2d.lastPrice, 116);
  const flipDown2D = t2d.vertices.find((v) => v.isReversalFlip && v.leg === "DOWN");
  const flipUp2D = t2d.vertices.find((v) => v.isReversalFlip && v.leg === "UP");
  assert.ok(flipDown2D && flipDown2D.gridCol === 6 && flipDown2D.price === 96 && flipDown2D.counterDays === 2);
  assert.ok(flipUp2D && flipUp2D.gridCol === 8 && flipUp2D.price === 116 && flipUp2D.counterDays === 2);
  assert.ok(!t2d.countMarkers.some((m) => m.gridCol === 5), "Inside bar must never increment or emit count marker");
  assert.ok(t2d.vertices.every((v) => v.price >= 0 && v.gridCol >= 0));

  // Non-repainting check on confirmed historical pivots
  const t2dExtended = computeMechanicalTrend2D([
    ...trend2DCandles.slice(0, 9),
    { id: "k11", timestamp: "2025-05-14", open: 115, high: 122, low: 113, close: 121, volume: 10, gridCol: 9 },
  ]);
  const baseFlips = t2d.vertices.filter((v) => v.isReversalFlip);
  const extFlips = t2dExtended.vertices.filter((v) => v.isReversalFlip);
  assert.deepEqual(extFlips.slice(0, baseFlips.length), baseFlips, "2-Day confirmed pivots must never repaint");

  // 11. W.D. Gann Swing Balancing (Time + Price Points) invariants
  clearSwingBalanceCache();
  const sbVerts = [
    // Initial trough at col 0, price 100.00
    { barIndex: 0, gridCol: 0, price: 100.0, leg: "DOWN" as const, anchorType: "LOW" as const },
    // UP leg 1: +10 bars, +₹50.25 (option-tick precision) -> col 10, price 150.25
    { barIndex: 10, gridCol: 10, price: 150.25, leg: "UP" as const, anchorType: "HIGH" as const, isReversalFlip: true },
    // DOWN leg 1 (50% time retracement: 5 bars = 0.5 of 10): -5 bars, -₹20.05 -> col 15, price 130.20
    { barIndex: 15, gridCol: 15, price: 130.2, leg: "DOWN" as const, anchorType: "LOW" as const, isReversalFlip: true },
    // UP leg 2 (1:1 time balance vs UP leg 1: 11 bars, within ±1 bar of 10): +11 bars, +₹40.00 -> col 26, price 170.20
    { barIndex: 26, gridCol: 26, price: 170.2, leg: "UP" as const, anchorType: "HIGH" as const, isReversalFlip: true },
    // DOWN leg 2 (Time & Price Overbalance in UP regime: 8 bars > 5 AND ₹35 > ₹20.05): -8 bars, -₹35.00 -> col 34, price 135.20
    { barIndex: 34, gridCol: 34, price: 135.2, leg: "DOWN" as const, anchorType: "LOW" as const, isReversalFlip: true },
    // Trailing live UP tail (1 bar micro-chop -> isLive: true, isSignificant: false when minBars=2)
    { barIndex: 35, gridCol: 35, price: 138.0, leg: "UP" as const, anchorType: "HIGH" as const },
  ];
  const sbLegs = computeSwingBalanceLegs(sbVerts, {
    lane: "HTF",
    sourceMode: "3D",
    barsVersion: "NIFTY_OPT_V1",
    minBars: 2,
    minTickMove: 0.05,
  });
  assert.equal(sbLegs.length, 5, `Expected 5 swing balance legs, got ${sbLegs.length}`);
  // Leg 0: UP +10 / +₹50.25 (option tick precision preserved)
  assert.equal(sbLegs[0].signedBarLabel, "+10");
  assert.ok(sbLegs[0].signedPriceLabel.includes("50.25"), `Expected 50.25 precision, got ${sbLegs[0].signedPriceLabel}`);
  // Leg 1: DOWN 50% time retracement (5 / 10 = 0.5)
  assert.equal(sbLegs[1].barCount, 5);
  assert.equal(sbLegs[1].ratioVsPrevLeg, 0.5);
  assert.equal(sbLegs[1].isHarmonicOr50Pct, true);
  assert.ok(sbLegs[1].fullLabel.includes("50%"));
  // Leg 2: UP 1:1 time balance (±1 bar vs prior UP leg of 10 bars -> 11 bars)
  assert.equal(sbLegs[2].isTimeBalance1to1, true);
  // Leg 3: DOWN regime-aware Time & Price Overbalance (8 > 5 bars AND 35 > 20.05 points)
  assert.equal(sbLegs[3].isTimeOverbalance, true);
  assert.equal(sbLegs[3].isPriceOverbalance, true);
  assert.equal(sbLegs[3].tier, "DUAL_OVERBALANCE");
  assert.ok(sbLegs[3].priorityScore > sbLegs[2].priorityScore);
  // Leg 4: Live tail with 1 bar -> isLive=true, isSignificant=false (minBars=2)
  assert.equal(sbLegs[4].isLive, true);
  assert.equal(sbLegs[4].isSignificant, false);
  // Cache hit on same barsVersion, cache miss on updated barsVersion
  const sbCached = computeSwingBalanceLegs(sbVerts, {
    lane: "HTF",
    sourceMode: "3D",
    barsVersion: "NIFTY_OPT_V1",
    minBars: 2,
    minTickMove: 0.05,
  });
  assert.strictEqual(sbCached, sbLegs, "Same barsVersion should return memoized array reference");
  const sbFresh = computeSwingBalanceLegs(sbVerts, {
    lane: "HTF",
    sourceMode: "3D",
    barsVersion: "NIFTY_OPT_V2",
    minBars: 2,
    minTickMove: 0.05,
  });
  assert.notStrictEqual(sbFresh, sbLegs, "New barsVersion must invalidate cache");
  // Display mode sanitizer
  assert.equal(sanitizeSwingBalanceDisplayMode("FULL"), "FULL");
  assert.equal(sanitizeSwingBalanceDisplayMode("ALERTS_ONLY"), "ALERTS_ONLY");
  assert.equal(sanitizeSwingBalanceDisplayMode("INVALID"), "COMPACT");

  // 1-bar micro-chop legs must NEVER trigger 1:1 balance spam
  const microLegs = computeSwingBalanceLegs(
    [
      { barIndex: 0, gridCol: 0, price: 100, leg: "DOWN", anchorType: "LOW" },
      { barIndex: 1, gridCol: 1, price: 105, leg: "UP", anchorType: "HIGH" },
      { barIndex: 2, gridCol: 2, price: 101, leg: "DOWN", anchorType: "LOW" },
      { barIndex: 3, gridCol: 3, price: 106, leg: "UP", anchorType: "HIGH" },
      { barIndex: 4, gridCol: 4, price: 102, leg: "DOWN", anchorType: "LOW" },
    ],
    { lane: "HTF", sourceMode: "1D", barsVersion: "MICRO_CHOP_V1", minBars: 2, minTickMove: 0.05 }
  );
  assert.ok(microLegs.every((l) => !l.isTimeBalance1to1), "1-bar micro-chop legs must not trigger 1:1 balance");

  // True Gann Price-Time Squaring (10 bars * ₹25/sq = ₹250) + O(log N) viewport slicer
  const sqLegs = computeSwingBalanceLegs(
    [
      { barIndex: 0, gridCol: 0, price: 1000, leg: "DOWN", anchorType: "LOW" },
      { barIndex: 10, gridCol: 10, price: 1250, leg: "UP", anchorType: "HIGH", isReversalFlip: true },
      { barIndex: 15, gridCol: 15, price: 1150, leg: "DOWN", anchorType: "LOW", isReversalFlip: true },
    ],
    { lane: "HTF", sourceMode: "3D", barsVersion: "SQ_TEST_V1", pricePerUnit: 25, minBars: 2, minTickMove: 0.05 }
  );
  assert.equal(sqLegs[0].isPriceTimeSquared, true, "10 bars x ₹25/sq = ₹250 move must flag Price-Time Squared (□ 1x1)");
  const sliced = sliceVisibleSwingBalanceLegs(sbLegs, 14, 27);
  assert.equal(sliced.length, 2, `Expected 2 visible legs in [14, 27], got ${sliced.length}`);

  // 12. Undo / Redo Fixed Dimension & Group Lock Invariants
  const histGroup = MenuBarUISupport.getHistoryGroupStyle();
  assert.equal(histGroup.width, "95px");
  assert.equal(histGroup.height, "26px");
  assert.equal(histGroup.flex, "0 0 95px");
  assert.equal(histGroup.flexWrap, "nowrap");
  for (const active of [false, true]) {
    const pill = MenuBarUISupport.getHistoryPillStyle({
      active,
      accentColor: "#92400E",
      activeBg: "#FFFBEB",
    });
    assert.equal(pill.width, "46px");
    assert.equal(pill.minWidth, "46px");
    assert.equal(pill.maxWidth, "46px");
    assert.equal(pill.height, "26px");
    assert.equal(pill.minHeight, "26px");
    assert.equal(pill.maxHeight, "26px");
    assert.equal(pill.flex, "0 0 46px");
    assert.equal(pill.boxSizing, "border-box");
  }

  // 13. Harmonic & Multiple Base Resistance & Support Line Invariants
  const baseAnchor = 24000;
  // HARMONIC 3/8 of 1% (₹240) = ₹90
  const hrHarmonic = computeHarmonicResistanceStep(baseAnchor, {
    ...DEFAULT_HARMONIC_RESISTANCE_CONFIG,
    anchorPrice: baseAnchor,
    basePercent: 1,
    mode: "HARMONIC",
    harmonicEighths: 3,
  });
  assert.equal(hrHarmonic.valid, true);
  assert.equal(hrHarmonic.baseUnit, 240);
  assert.equal(hrHarmonic.stepSize, 90);

  // MULTIPLE 2x of 1% (₹240) = ₹480
  const hrMultiple = computeHarmonicResistanceStep(baseAnchor, {
    ...DEFAULT_HARMONIC_RESISTANCE_CONFIG,
    anchorPrice: baseAnchor,
    basePercent: 1,
    mode: "MULTIPLE",
    multiple: 2,
  });
  assert.equal(hrMultiple.valid, true);
  assert.equal(hrMultiple.stepSize, 480);

  // COMPOUND (1 + 3/8) of 1% (₹240) = ₹330
  const hrCompound = computeHarmonicResistanceStep(baseAnchor, {
    ...DEFAULT_HARMONIC_RESISTANCE_CONFIG,
    anchorPrice: baseAnchor,
    basePercent: 1,
    mode: "COMPOUND",
    multiple: 1,
    harmonicEighths: 3,
  });
  assert.equal(hrCompound.valid, true);
  assert.equal(hrCompound.stepSize, 330);

  // ABOVE / BELOW / BOTH + strict >= ₹0 clamping on low-priced option ticks
  const optResBoth = computeHarmonicResistanceLevels({
    ...DEFAULT_HARMONIC_RESISTANCE_CONFIG,
    anchorPrice: 15.25,
    basePercent: 50,
    mode: "MULTIPLE",
    multiple: 1,
    direction: "BOTH",
    levelCount: 4,
  });
  assert.equal(optResBoth.valid, true);
  const aboveLvls = optResBoth.levels.filter((l) => l.side === "ABOVE");
  const belowLvls = optResBoth.levels.filter((l) => l.side === "BELOW");
  assert.equal(aboveLvls.length, 4);
  assert.equal(aboveLvls[0].formattedPrice, "₹22.88");
  assert.ok(belowLvls.every((l) => l.price >= 0), "BELOW levels must never emit negative prices");
  assert.equal(belowLvls.length, 2, "Levels below ₹0 must be skipped cleanly");

  // Strict HTF vs INTRADAY lane isolation for MAGNET_PICK vs MANUAL
  const magnetHtfCfg = sanitizeHarmonicResistanceConfig({
    anchorPrice: 24000,
    anchorSource: "MAGNET_PICK",
    anchorKind: "HIGH",
    anchorGridCol: 42,
    anchorLane: "HTF",
    basePercent: 1,
    mode: "HARMONIC",
    harmonicEighths: 3,
    direction: "ABOVE",
    levelCount: 2,
  });
  assert.equal(computeHarmonicResistanceLevels(magnetHtfCfg, { activeLane: "HTF" }).valid, true);
  const crossLaneRes = computeHarmonicResistanceLevels(magnetHtfCfg, { activeLane: "INTRADAY" });
  assert.equal(crossLaneRes.valid, false, "HTF MAGNET_PICK anchor must not bleed into INTRADAY lane");
  assert.equal(crossLaneRes.laneMismatch, true);

  // SQUARE mode: separate resistanceCount / supportCount, NO omitted floor(r)^2 (e.g. 161^2 = 25921 below 26050.2), Quadrant I >= ₹0 root guard, and optional ARITHMETIC / SQRT_HALF midpoints
  const sqNiftyHigh = computeHarmonicResistanceLevels({
    ...DEFAULT_HARMONIC_RESISTANCE_CONFIG,
    anchorPrice: 26050.2, // sqrt = 161.4007 => S1 MUST be 161^2 = 25921 (never omitted!), R1 = 162^2 = 26244
    mode: "SQUARE",
    direction: "BOTH",
    resistanceCount: 2,
    supportCount: 2,
    includeSquareMidpoint: false,
  });
  assert.equal(sqNiftyHigh.valid, true);
  assert.deepEqual(sqNiftyHigh.levels.filter((l) => l.side === "ABOVE").map((l) => l.price), [26244, 26569]);
  assert.deepEqual(sqNiftyHigh.levels.filter((l) => l.side === "BELOW").map((l) => l.price), [25921, 25600]);

  const sqBase = computeHarmonicResistanceLevels({
    ...DEFAULT_HARMONIC_RESISTANCE_CONFIG,
    anchorPrice: 24000, // floor(sqrt(24000)) = 154 => S1 = 154^2 = 23716, S2 = 153^2 = 23409
    mode: "SQUARE",
    direction: "BOTH",
    resistanceCount: 3,
    supportCount: 2,
    includeSquareMidpoint: false,
  });
  assert.equal(sqBase.valid, true);
  assert.equal(sqBase.baseUnit, 0, "SQUARE mode must not run harmonic/multiple/compound math");
  const sqRes = sqBase.levels.filter((l) => l.side === "ABOVE");
  const sqSup = sqBase.levels.filter((l) => l.side === "BELOW");
  assert.deepEqual(sqRes.map((l) => l.price), [24025, 24336, 24649]);
  assert.deepEqual(sqSup.map((l) => l.price), [23716, 23409]);

  // Zero-side count draws 0 lines on that side
  const sqZeroRes = computeHarmonicResistanceLevels({
    ...DEFAULT_HARMONIC_RESISTANCE_CONFIG,
    anchorPrice: 100,
    mode: "SQUARE",
    direction: "BOTH",
    resistanceCount: 0,
    supportCount: 2,
    includeSquareMidpoint: false,
  });
  assert.equal(sqZeroRes.levels.filter((l) => l.side === "ABOVE").length, 0);
  assert.deepEqual(sqZeroRes.levels.filter((l) => l.side === "BELOW").map((l) => l.price), [81, 64]);

  // Negative root guard in Quadrant I (P = 2 => floor(sqrt(2)) = 1 => 1^2 = 1 and 0^2 = 0 below; negative roots skipped)
  const sqLowP = computeHarmonicResistanceLevels({
    ...DEFAULT_HARMONIC_RESISTANCE_CONFIG,
    anchorPrice: 2,
    mode: "SQUARE",
    direction: "BELOW",
    resistanceCount: 0,
    supportCount: 4,
    includeSquareMidpoint: false,
  });
  assert.deepEqual(sqLowP.levels.map((l) => l.price), [1, 0]);

  // Optional Midpoints: ARITHMETIC vs SQRT_HALF on P = 100 (floor(sqrt(100)) = 10)
  const sqMidArith = computeHarmonicResistanceLevels({
    ...DEFAULT_HARMONIC_RESISTANCE_CONFIG,
    anchorPrice: 100,
    mode: "SQUARE",
    direction: "BOTH",
    resistanceCount: 2,
    supportCount: 2,
    includeSquareMidpoint: true,
    squareMidpointKind: "ARITHMETIC",
  });
  const arithMids = sqMidArith.levels.filter((l) => l.isMidpoint).map((l) => l.price);
  assert.deepEqual(arithMids, [110.5, 132.5, 90.5, 72.5]);

  const sqMidSqrt = computeHarmonicResistanceLevels({
    ...DEFAULT_HARMONIC_RESISTANCE_CONFIG,
    anchorPrice: 100,
    mode: "SQUARE",
    direction: "BOTH",
    resistanceCount: 2,
    supportCount: 2,
    includeSquareMidpoint: true,
    squareMidpointKind: "SQRT_HALF",
  });
  const sqrtMids = sqMidSqrt.levels.filter((l) => l.isMidpoint).map((l) => l.price);
  assert.deepEqual(sqrtMids, [110.25, 132.25, 90.25, 72.25]);

  console.log("ALL FRONTEND INVARIANT TESTS PASSED (13/13 groups).");
}

runAllTests();
