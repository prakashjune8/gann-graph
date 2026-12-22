import { create } from "zustand";
import { useCursorStore } from "./useCursorStore";
import { Point2D, GridCoord, SwingPoint, CandleData, ChartDisplayMode, ManualSeedPoint, CustomSeedPoint, ActiveCustomSeedPick } from "../types/gann";
import { isBullionOrExcluded, getTimeframeLane } from "../utils/indianInstrumentFilter";
import {
  SwingBalanceDisplayMode,
  sanitizeSwingBalanceDisplayMode,
} from "../modules/autoscale-v2/SwingBalanceEngine";
import {
  HarmonicResistanceConfig,
  DEFAULT_HARMONIC_RESISTANCE_CONFIG,
  sanitizeHarmonicResistanceConfig,
  isHarmonicResistanceConfigNonDefault,
} from "../modules/autoscale-v2/HarmonicBaseResistanceEngine";
import { verifyKeEAspectRatio, SentinelAuditResult } from "../utils/ratioSentinel";
import {
  ScriptWorkspaceSnapshot,
  saveScriptWorkspace,
  loadScriptWorkspace,
  sanitizeChartMode,
  sanitizeXAxisTimeMode,
  sanitizeImportantDateToggles,
  saveChartModeForSymbol,
  getChartModeForSymbol,
  onWorkspacesHydrated,
  markScaleTouchedForSymbol,
  markCustomAnglesTouchedForSymbol,
  markSeedsTouchedForSymbol,
  markLinesTouchedForSymbol,
  markMeasurementScaleTouchedForSymbol,
  markChartModeTouchedForSymbol,
  markSwingVisualizerTouchedForSymbol,
  markMechanicalTrendTouchedForSymbol,
  markTwoDayMechanicalTrendTouchedForSymbol,
  markThreeDayMechanicalTrendTouchedForSymbol,
  markSwingBalanceTouchedForSymbol,
  markHarmonicResistanceTouchedForSymbol,
  markAxisRulersTouchedForSymbol,
} from "../utils/scriptWorkspacePersistence";
import {
  CustomGannAngle,
  CustomAngleTrend,
  AngleSnapMode,
  AngleLatchType,
  formatAngleLabel,
  getAngleColor,
  parseRatioSpec,
  sanitizeCustomAnglesList,
  resolveAngleDisplayCol,
} from "../modules/custom-angles";
import {
  XAxisTimeMode,
  ImportantDateCategory,
  MonthlyImportantMode,
  MonthlyZoneToggles,
  DEFAULT_MONTHLY_ZONE_TOGGLES,
  sanitizeIsoAnchorDate,
  sanitizeMonthlyLookbackMonths,
  sanitizeMonthlyImportantMode,
  sanitizeMonthlyZoneToggles,
} from "../modules/time-cycles";
import {
  TransparentOverlayConfig,
  DEFAULT_TRANSPARENT_OVERLAY_CONFIG,
  sanitizeTransparentOverlayConfig,
} from "../modules/transparent-overlay";

const userTouchedTransparentOverlaySymbols = new Set<string>();
const userTouchedMaster360Symbols = new Set<string>();
const userTouchedXAxisTimeSymbols = new Set<string>();
const userTouchedImportantDateSymbols = new Set<string>();
const userTouchedCircleAnchorSymbols = new Set<string>();
const userTouchedMonthlyImportantSymbols = new Set<string>();
const userTouchedSeedSymbols = new Set<string>();
const userTouchedScaleSymbols = new Set<string>();
const userTouchedCustomAnglesSymbols = new Set<string>();
const userTouchedLineDrawingsSymbols = new Set<string>();
const userTouchedMeasurementScaleSymbols = new Set<string>();
const userTouchedChartModeSymbols = new Set<string>();
const userTouchedSwingVisualizerSymbols = new Set<string>();
const userTouchedMechanicalTrendSymbols = new Set<string>();
const userTouchedTwoDayMechanicalTrendSymbols = new Set<string>();
const userTouchedThreeDayMechanicalTrendSymbols = new Set<string>();
const userTouchedSwingBalanceSymbols = new Set<string>();
const userTouchedHarmonicResistanceSymbols = new Set<string>();
const userTouchedAxisRulersSymbols = new Set<string>();
let overlaySaveDebounceTimer: ReturnType<typeof setTimeout> | null = null;
function cancelPendingOverlayWorkspaceSave(): void {
  if (overlaySaveDebounceTimer) {
    clearTimeout(overlaySaveDebounceTimer);
    overlaySaveDebounceTimer = null;
  }
}
function scheduleTransparentOverlayWorkspaceSave(
  saveFn: (sym: string, tf: string) => void,
  symbol: string,
  timeframe: string,
  debounced: boolean
): void {
  cancelPendingOverlayWorkspaceSave();
  if (debounced) {
    const targetSym = (symbol || "NIFTY 50").trim().toUpperCase();
    overlaySaveDebounceTimer = setTimeout(() => {
      overlaySaveDebounceTimer = null;
      const curSym = (useGridState.getState().activeSymbol || "NIFTY 50").trim().toUpperCase();
      if (curSym !== targetSym) return;
      saveFn(symbol, timeframe);
    }, 180);
  } else {
    saveFn(symbol, timeframe);
  }
}
import {
  Master360CircleConfig,
  DEFAULT_MASTER_360_CIRCLE_CONFIG,
  sanitizeMaster360CircleConfig,
} from "../modules/master-360-circle";
import {
  IndependentLineDrawing,
  ActiveLineDrawTool,
  MeasurementScaleMode,
  LineDiskBridge,
  getDefaultLineColor,
  getLineToolLabel,
  isValidLineToolType,
  isLineVisibleOnTimeframe,
  safeNonNeg,
  sanitizeLineDrawingsList,
  sanitizeMeasurementScaleMode,
} from "../modules/line-tools";
import {
  TieredSeed,
  ActiveTieredSeedPick,
  SeedPlacementBanner,
  SeedDiskBridge,
  sanitizeTieredSeed,
  sanitizeTieredSeedsList,
  deriveLegacyAnchorsFromTieredSeeds,
  normalizeTimeframeKey,
} from "../modules/manual-seeds";
import {
  TimeByDegreesConfig,
  TbdAngleTier,
  TimeByDegreesDiskBridge,
  DEFAULT_TIME_BY_DEGREES_CONFIG,
  TBD_PRESET_ANGLES,
  getTbdBirthPresetForSymbol,
  sanitizeTimeByDegreesConfig,
  sanitizeTbdAnglesList,
} from "../modules/time-by-degrees";

function createDefaultTbdConfigForSymbol(symbol: string): TimeByDegreesConfig {
  const preset = getTbdBirthPresetForSymbol(symbol);
  return {
    ...DEFAULT_TIME_BY_DEGREES_CONFIG,
    enabled: false,
    birthDate: preset?.birthDate ?? null,
    firstTradeDate: preset?.firstTradeDate ?? null,
    birthLabel: preset?.label ?? "Instrument Birth",
    angles: [...DEFAULT_TIME_BY_DEGREES_CONFIG.angles],
  };
}

// Hysteresis Cache Reset: Purge any persisted grid-state-storage from localStorage on reload
if (typeof window !== "undefined") {
  try {
    localStorage.removeItem("grid-state-storage");
    localStorage.removeItem("gann-grid-state");
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Clamps camera pan strictly to Quadrant I (+x >= 0, +y >= 0) anchored at origin (0, 0).
 * Prevents camera pan from exposing negative time columns (x < 0) or negative price rows (y < 0).
 */
export function clampPanToQuadrant1(
  pan: Point2D,
  _screenWidth: number,
  screenHeight: number,
  showLeftAxis: boolean = true,
  showBottomAxis: boolean = true,
  showTopAxis: boolean = true
): Point2D {
  const leftOffset = showLeftAxis ? 84 : 0;
  const bottomOffset = showBottomAxis ? 32 : 0;
  const topOffset = showTopAxis ? 30 : 0;
  const clampedX = Math.min(leftOffset, Math.round(pan.x));
  const availableH = Math.max(150, screenHeight - topOffset - bottomOffset);
  const bottomCushion = Math.round(availableH * 0.20);
  const minPanY = Math.round(screenHeight - bottomOffset - bottomCushion);
  const clampedY = Math.max(minPanY, Math.round(pan.y));
  return { x: clampedX, y: clampedY };
}

// Generates rich sample multi-session data with classic Japanese candlestick patterns & swing pivots
function generateSampleCandleDataset(basePrice = 0, pricePerUnit = 25.0): {
  candles: CandleData[];
  swings: SwingPoint[];
} {
  const rawCandles: Omit<CandleData, "pattern" | "patternType" | "patternDescription">[] = [
    // Session 1-4: Accumulation / Double Bottom with Hammer
    { id: "c-0", timestamp: "Day 01", open: 21620, high: 21680, low: 21580, close: 21600, volume: 145000, gridCol: 0 },
    { id: "c-1", timestamp: "Day 02", open: 21590, high: 21610, low: 21490, close: 21510, volume: 182000, gridCol: 2 },
    { id: "c-2", timestamp: "Day 03", open: 21500, high: 21560, low: 21380, close: 21540, volume: 245000, gridCol: 4 }, // Hammer
    { id: "c-3", timestamp: "Day 04", open: 21550, high: 21740, low: 21530, close: 21720, volume: 290000, gridCol: 6 }, // Bullish Engulfing

    // Session 5-8: Trend Advance along Gann 1x1 angle
    { id: "c-4", timestamp: "Day 05", open: 21720, high: 21850, low: 21710, close: 21840, volume: 210000, gridCol: 8 },
    { id: "c-5", timestamp: "Day 06", open: 21840, high: 21990, low: 21820, close: 21980, volume: 260000, gridCol: 10 },
    { id: "c-6", timestamp: "Day 07", open: 21990, high: 22150, low: 21970, close: 22140, volume: 320000, gridCol: 12 }, // Marubozu
    { id: "c-7", timestamp: "Day 08", open: 22150, high: 22280, low: 22120, close: 22160, volume: 380000, gridCol: 14 }, // Shooting Star Peak

    // Session 9-12: Corrective Retracement to 50% equilibrium
    { id: "c-8", timestamp: "Day 09", open: 22140, high: 22160, low: 21960, close: 21980, volume: 275000, gridCol: 16 }, // Bearish Engulfing
    { id: "c-9", timestamp: "Day 10", open: 21980, high: 22020, low: 21840, close: 21860, volume: 195000, gridCol: 18 },
    { id: "c-10", timestamp: "Day 11", open: 21850, high: 21880, low: 21780, close: 21820, volume: 160000, gridCol: 20 }, // Doji
    { id: "c-11", timestamp: "Day 12", open: 21820, high: 21950, low: 21750, close: 21930, volume: 230000, gridCol: 22 }, // Morning Star Complete

    // Session 13-16: Second Wave Breakout to Square of 9 target
    { id: "c-12", timestamp: "Day 13", open: 21940, high: 22120, low: 21920, close: 22100, volume: 280000, gridCol: 24 },
    { id: "c-13", timestamp: "Day 14", open: 22110, high: 22290, low: 22080, close: 22270, volume: 310000, gridCol: 26 },
    { id: "c-14", timestamp: "Day 15", open: 22280, high: 22480, low: 22250, close: 22460, volume: 410000, gridCol: 28 }, // Strong Bull
    { id: "c-15", timestamp: "Day 16", open: 22470, high: 22520, low: 22400, close: 22420, volume: 330000, gridCol: 30 }, // Gravestone Doji
    { id: "c-16", timestamp: "Day 17", open: 22410, high: 22440, low: 22240, close: 22260, volume: 290000, gridCol: 32 },
  ];

  const analyzedCandles = rawCandles as CandleData[];

  // Corresponding Gann Swing points (aligned to highs and lows)
  const swings: SwingPoint[] = [
    {
      id: "sw-1",
      timeStr: "Day 03",
      price: 21380,
      gridCol: 4,
      gridRow: Math.round((21380 - basePrice) / pricePerUnit),
      type: "SWING_LOW",
      label: "Support Low (Hammer)",
    },
    {
      id: "sw-2",
      timeStr: "Day 08",
      price: 22280,
      gridCol: 14,
      gridRow: Math.round((22280 - basePrice) / pricePerUnit),
      type: "SWING_HIGH",
      label: "Swing High (Shooting Star)",
    },
    {
      id: "sw-3",
      timeStr: "Day 11",
      price: 21750,
      gridCol: 22,
      gridRow: Math.round((21750 - basePrice) / pricePerUnit),
      type: "SWING_LOW",
      label: "Gann 50% Retracement",
    },
    {
      id: "sw-4",
      timeStr: "Day 16",
      price: 22520,
      gridCol: 30,
      gridRow: Math.round((22520 - basePrice) / pricePerUnit),
      type: "SWING_HIGH",
      label: "Square of 9 Target",
    },
  ];

  return { candles: analyzedCandles, swings };
}

export interface DraftingUndoSnapshot {
  label: string;
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  customSeeds: CustomSeedPoint[];
  customAngles: CustomGannAngle[];
  lineDrawings: IndependentLineDrawing[];
  tieredSeeds: TieredSeed[];
}

function buildDraftingSnapshot(s: GridState, label: string): DraftingUndoSnapshot {
  return {
    label,
    lowestSeed: s.lowestSeed ? { ...s.lowestSeed } : null,
    highestSeed: s.highestSeed ? { ...s.highestSeed } : null,
    customSeeds: s.customSeeds.map((cs) => ({ ...cs })),
    customAngles: s.customAngles.map((a) => ({ ...a })),
    lineDrawings: s.lineDrawings.map((l) => ({ ...l })),
    tieredSeeds: s.tieredSeeds.map((ts) => ({
      ...ts,
      visibilityByTimeframe: { ...ts.visibilityByTimeframe },
    })),
  };
}

function captureUndoSnapshot(s: GridState, label: string): DraftingUndoSnapshot[] {
  const snap = buildDraftingSnapshot(s, label);
  const next = [...s.undoStack, snap];
  return next.length > 40 ? next.slice(next.length - 40) : next;
}

export type ActiveToolbarPanel =
  | "NONE"
  | "TIMEFRAME"
  | "TOOLS"
  | "LINES"
  | "SEEDS"
  | "OVERLAYS"
  | "SHEETS"
  | "TIME_CYCLES"
  | "TIME_BY_DEGREES"
  | "SCALING"
  | "ANGLES";

export interface GridState {
  // Camera View
  pan: Point2D;
  zoom: number;
  minZoom: number;
  maxZoom: number;

  // W.D. Gann K&E 8x8 Grid Constants (Immutable 1:1 Aspect Ratio)
  readonly baseUnit: number;  // 12px = 1 minor square (1/8th inch)
  readonly majorUnit: number; // 96px = 1 major block (1 inch = 8 * 12px)
  readonly subdivisions: number; // 8 minor squares per major block
  aspectRatioAudit: SentinelAuditResult;
  validateAspectRatio: () => SentinelAuditResult;

  // Chart Rendering Mode: Candlestick, OHLC Bar, Swing Step, or Hybrid
  chartMode: ChartDisplayMode;
  showSwingVisualizer: boolean;
  showMechanicalTrend1D: boolean;
  showMechanicalTrend2D: boolean;
  showMechanicalTrend3D: boolean;
  showSwingBalanceLabels: boolean;
  swingBalanceDisplayMode: SwingBalanceDisplayMode;
  showHarmonicResistance: boolean;
  harmonicResistanceConfig: HarmonicResistanceConfig;
  isHarmonicResistancePickArmed: boolean;

  // Four-Sided Axis Visibility Toggles (Step 1.5)
  showTopAxis: boolean;
  showBottomAxis: boolean;
  showLeftAxis: boolean;
  showRightAxis: boolean;
  isAxisTransparent: boolean;
  showCrosshair: boolean;

  // Active Cursor Coordinate Tracking
  cursorScreen: Point2D;
  cursorWorld: Point2D;
  cursorGrid: GridCoord;
  isHovered: boolean;

  // Viewport Screen Dimensions
  screenWidth: number;
  screenHeight: number;

  // Market Datasets
  basePrice: number;    // Base price anchor for row = 0
  pricePerUnit: number; // Price points per baseUnit minor square (e.g. ₹25.00/square)
  timePerUnit: string;  // e.g. "1 Day" or "60 Min" per baseUnit minor square
  candles: CandleData[];
  swingPoints: SwingPoint[];

  // Dynamic Price Ceiling & Headroom (+10% above dataset highest price)
  highestPrice: number;       // Dataset-wide origin high
  lowestPrice: number;        // Dataset-wide origin low (>= 0)
  priceCeiling: number;       // Dynamic +10% Upper Ceiling (datasetMax * 1.10)
  visibleHighestPrice: number;// Active-window visible high
  visibleLowestPrice: number; // Active-window visible low (>= 0)

  // Manual Lowest & Highest Seed State (Time + Price)
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  activeSeedTool: "NONE" | "PICK_LOWEST" | "PICK_HIGHEST";
  customSeeds: CustomSeedPoint[];
  activeCustomSeedPick: ActiveCustomSeedPick | null;

  // Auto-Fit Y Mode: automatically scales and centers visible candles vertically during horizontal navigation
  autoFitY: boolean;

  // Custom Scale Lock State
  customScaleLocked: boolean;
  scaleLockMode: "AUTO_FIT" | "CUSTOM";
  isBaseUnitCardTransparent: boolean;
  isScriptSwitchInFlight: boolean;
  toggleBaseUnitCardTransparent: () => void;
  setBaseUnitCardTransparent: (transparent: boolean) => void;

  // Vault Live Sync Status Badge
  vaultSyncBadge: {
    visible: boolean;
    text: string;
    timestamp: number;
  };

  // Individual Custom Gann Angle Drawing State (Full 15 Angles: 8*1..2*1, 1*1, 1*2..1*8 + Custom P*T)
  customAngles: CustomGannAngle[];
  selectedAngleId: string | null;
  hoveredAngleId: string | null;
  editingAngleId: string | null;
  isAnglePanelOpen: boolean;
  activeToolbarPanel: ActiveToolbarPanel;
  setActiveToolbarPanel: (panel: ActiveToolbarPanel) => void;
  toggleToolbarPanel: (panel: ActiveToolbarPanel) => void;
  closeAllToolbarPanels: () => void;
  isAngleDrawMode: boolean;
  selectedAngleKey: string; // e.g. "8*1", "2*1", "1*1", "1*8", or custom "3*2"
  selectedAngleTrend: CustomAngleTrend;
  angleSnapMode: AngleSnapMode;

  // Dual X-Axis Time Display & Color-Coded Important Dates State
  xAxisTimeMode: XAxisTimeMode;
  importantDateToggles: Record<ImportantDateCategory, boolean>;
  circleDegreeAnchorDate: string | null;
  showMonthlyImportantDays: boolean;
  monthlyImportantLookbackMonths: number;
  monthlyImportantMode: MonthlyImportantMode;
  monthlyZoneToggles: MonthlyZoneToggles;
  undoStack: DraftingUndoSnapshot[];
  redoStack: DraftingUndoSnapshot[];
  historyRevision: number;
  undoLastChange: () => string | null;
  redoLastChange: () => string | null;

  // Transparent Overlay Sheet State (General Sq52/90/144/Circle360 + Permanent N×N)
  transparentOverlay: TransparentOverlayConfig;
  toggleTransparentOverlay: () => void;
  updateTransparentOverlay: (partial: Partial<TransparentOverlayConfig>) => void;

  // Experimental Isolated Test Sheet: Master Chart 360 Circle (OFF by default, never recorded in Undo/Redo)
  master360Circle: Master360CircleConfig;
  toggleMaster360Circle: () => void;
  updateMaster360Circle: (partial: Partial<Master360CircleConfig>) => void;

  // Standalone Time by Degrees (TBD) Tool (completely independent from Seasonal Cycles, OFF by default, never recorded in Undo/Redo)
  timeByDegrees: TimeByDegreesConfig;
  tbdEphemerisRevision: number;
  setTimeByDegreesEnabled: (enabled: boolean) => void;
  updateTimeByDegrees: (partial: Partial<TimeByDegreesConfig>) => void;
  setTbdAngleTier: (tier: TbdAngleTier) => void;
  addTbdCustomAngle: (deg: number) => boolean;
  removeTbdAngle: (deg: number) => void;
  resetTbdAngles: () => void;

  // Independent Line Tools (Standard Trendline, Horizontal Line, Vertical Line — Quadrant I, Undo/Redo tracked)
  lineDrawings: IndependentLineDrawing[];
  activeLineTool: ActiveLineDrawTool;
  selectedLineId: string | null;
  hoveredLineId: string | null;
  setActiveLineTool: (tool: ActiveLineDrawTool) => void;
  addLineDrawing: (line: Omit<IndependentLineDrawing, "id" | "createdAt" | "color" | "lineWidth"> & { color?: string; lineWidth?: number }) => void;
  updateLineDrawingLive: (
    id: string,
    partial: Partial<Pick<IndependentLineDrawing, "startCol" | "startPrice" | "startDate" | "endCol" | "endPrice" | "endDate">>
  ) => void;
  commitLineDrawingDrag: (id: string, beforeLine: IndependentLineDrawing) => void;
  deleteLineDrawing: (id: string) => void;
  clearAllLineDrawings: () => void;
  setSelectedLineId: (id: string | null) => void;
  setHoveredLineId: (id: string | null) => void;

  // Actions
  setXAxisTimeMode: (mode: XAxisTimeMode) => void;
  toggleImportantDateCategory: (cat: ImportantDateCategory) => void;
  setCircleDegreeAnchorDate: (date: string | null) => void;
  toggleMonthlyImportantDays: () => void;
  setMonthlyImportantLookbackMonths: (months: number) => void;
  setMonthlyImportantMode: (mode: MonthlyImportantMode) => void;
  toggleMonthlyZoneMode: (mode: MonthlyImportantMode) => void;
  setSelectedAngleId: (id: string | null) => void;
  measurementScaleMode: MeasurementScaleMode;
  setMeasurementScaleMode: (mode: MeasurementScaleMode) => void;
  setHoveredAngleId: (id: string | null) => void;
  setEditingAngleId: (id: string | null) => void;
  setAnglePanelOpen: (open: boolean) => void;
  setAngleDrawMode: (active: boolean) => void;
  setSelectedAngleKey: (ratioKey: string) => void;
  setSelectedAngleTrend: (trend: CustomAngleTrend) => void;
  setAngleSnapMode: (mode: AngleSnapMode) => void;
  addCustomAngle: (anchor: {
    anchorCol: number;
    anchorPrice: number;
    anchorDate: string;
    latchType: AngleLatchType;
    ratioKey?: string;
    trend?: CustomAngleTrend;
  }) => void;
  toggleCustomAngleVisibility: (id: string) => void;
  updateCustomAngleAnchor: (id: string, anchorCol: number, anchorPrice: number, anchorDate?: string) => void;
  deleteCustomAngle: (id: string) => void;
  clearAllCustomAngles: () => void;
  setVaultSyncBadge: (badge: { visible: boolean; text: string; timestamp: number }) => void;
  setCustomScale: (scale: number) => void;
  toggleAutoFitY: () => void;
  setAutoFitY: (enabled: boolean) => void;
  panHorizontal: (deltaX: number) => void;
  setPanX: (targetPanX: number) => void;
  setLowestSeed: (seed: ManualSeedPoint | null) => void;
  setHighestSeed: (seed: ManualSeedPoint | null) => void;
  setActiveSeedTool: (tool: "NONE" | "PICK_LOWEST" | "PICK_HIGHEST") => void;
  clearManualSeeds: () => void;
  addCustomSeed: (seed: Omit<CustomSeedPoint, "id">) => void;
  updateCustomSeed: (id: string, partial: Partial<Omit<CustomSeedPoint, "id">>) => void;
  toggleCustomSeedLock: (id: string) => void;
  removeCustomSeed: (id: string) => void;
  setActiveCustomSeedPick: (pick: ActiveCustomSeedPick | null) => void;
  // 3-Tier Manual Seeds State & Actions (Historic / Intermediate / Intraday)
  activeSymbol: string;
  setActiveSymbol: (symbol: string) => void;
  tieredSeeds: TieredSeed[];
  activeTieredSeedPick: ActiveTieredSeedPick | null;
  seedPlacementBanner: SeedPlacementBanner | null;
  addTieredSeed: (
    seed: Partial<TieredSeed> & Pick<TieredSeed, "tier" | "polarity" | "price" | "gridCol">
  ) => TieredSeed;
  updateTieredSeed: (
    id: string,
    partial: Partial<TieredSeed>,
    options?: { recordUndo?: boolean }
  ) => void;
  toggleTieredSeedActive: (id: string) => void;
  setTieredSeedTimeframeVisibility: (id: string, timeframe: string, visible: boolean) => void;
  setTieredSeedAllTimeframes: (id: string, showAll: boolean) => void;
  resetTieredSeedTimeframeVisibility: (id: string) => void;
  removeTieredSeed: (id: string) => void;
  clearIntradaySeeds: () => void;
  clearAllTieredSeeds: () => void;
  setActiveTieredSeedPick: (pick: ActiveTieredSeedPick | null) => void;
  setSeedPlacementBanner: (banner: SeedPlacementBanner | null) => void;
  hydrateTieredSeedsFromDisk: (symbol: string) => void;
  setPan: (pan: Point2D) => void;
  panBy: (deltaX: number, deltaY: number) => void;
  zoomAt: (screenX: number, screenY: number, zoomFactorDelta: number) => void;
  setZoom: (zoom: number) => void;
  resetView: (canvasWidth?: number, canvasHeight?: number) => void;
  jumpToLatest: (viewportWidth?: number, viewportHeight?: number) => void;
  updateCursor: (screenX: number, screenY: number) => void;
  setHovered: (hovered: boolean) => void;

  // Display Mode & Toggle Actions
  setChartMode: (mode: ChartDisplayMode) => void;
  setShowSwingVisualizer: (show: boolean) => void;
  setShowMechanicalTrend1D: (show: boolean) => void;
  setShowMechanicalTrend2D: (show: boolean) => void;
  setShowMechanicalTrend3D: (show: boolean) => void;
  setShowSwingBalanceLabels: (show: boolean) => void;
  setSwingBalanceDisplayMode: (mode: SwingBalanceDisplayMode) => void;
  setShowHarmonicResistance: (show: boolean) => void;
  setHarmonicResistanceConfig: (patch: Partial<HarmonicResistanceConfig>) => void;
  setHarmonicResistancePickArmed: (armed: boolean) => void;
  resetWorkspaceToPureBarGraph: () => void;
  applyScriptWorkspaceSnapshot: (snap: ScriptWorkspaceSnapshot) => void;
  saveCurrentScriptWorkspace: (symbol: string, timeframe: string) => void;
  toggleTopAxis: () => void;
  toggleBottomAxis: () => void;
  toggleLeftAxis: () => void;
  toggleRightAxis: () => void;
  toggleAxisTransparency: () => void;
  toggleCrosshair: () => void;

  // Data Actions
  setTimePerUnit: (timePerUnit: string) => void;
  setPriceCeiling: (ceiling: number) => void;
  setVisiblePriceExtremes: (high: number, low: number) => void;
  calibratePriceScale: (input: CandleData[] | number, maintainCenterPrice?: number) => void;
  fitViewportToActiveCandles: (overridePanX?: number) => void;
  setCandles: (candles: CandleData[]) => void;
  setDataset: (candles: CandleData[]) => void;
  addSwingPoint: (point: SwingPoint) => void;
  setSwingPoints: (points: SwingPoint[]) => void;
  clearAllData: () => void;
  loadSampleDataset: () => void;
  resetScale: () => void;

  // Pure Geometric Calculations
  screenToWorld: (screenX: number, screenY: number) => Point2D;
  worldToScreen: (worldX: number, worldY: number) => Point2D;
  priceToWorldY: (price: number) => number;
  worldYToPrice: (worldY: number) => number;
  worldToPrice: (worldY: number) => number;
  snapWorldToGrid: (worldX: number, worldY: number) => {
    snappedX: number;
    snappedY: number;
    col: number;
    row: number;
  };
  screenToGrid: (screenX: number, screenY: number) => {
    col: number;
    row: number;
    snappedScreenX: number;
    snappedScreenY: number;
  };
}

export const useGridState = create<GridState>((set, get) => ({
  pan: { x: 84, y: 868 },
  zoom: 1.0,
  minZoom: 0.15,
  maxZoom: 6.0,

  baseUnit: 12,
  majorUnit: 96,
  subdivisions: 8,
  aspectRatioAudit: verifyKeEAspectRatio(12, 96),
  validateAspectRatio: () => {
    const audit = verifyKeEAspectRatio(get().baseUnit, get().majorUnit);
    if (audit.correctionApplied) {
      set({
        baseUnit: audit.baseUnit,
        majorUnit: audit.majorUnit,
        subdivisions: audit.subdivisions,
        aspectRatioAudit: audit,
      });
    }
    return audit;
  },

  // Default to clean CANDLESTICK mode for initial view; user can toggle Hybrid, OHLC, or Swing Steps
  chartMode: "CANDLESTICK",
  showSwingVisualizer: false,
  showMechanicalTrend1D: false,
  showMechanicalTrend2D: false,
  showMechanicalTrend3D: false,
  showSwingBalanceLabels: false,
  swingBalanceDisplayMode: "COMPACT",
  showHarmonicResistance: false,
  harmonicResistanceConfig: { ...DEFAULT_HARMONIC_RESISTANCE_CONFIG },
  isHarmonicResistancePickArmed: false,

  // Four-Sided Axis Defaults
  isScriptSwitchInFlight: false,
  showTopAxis: true,
  showBottomAxis: true,
  showLeftAxis: true,
  showRightAxis: true,
  isAxisTransparent: false,
  showCrosshair: true,

  cursorScreen: { x: 0, y: 0 },
  cursorWorld: { x: 0, y: 0 },
  cursorGrid: { col: 0, row: 0 },
  isHovered: false,

  screenWidth: typeof window !== "undefined" ? window.innerWidth : 1440,
  screenHeight: typeof window !== "undefined" ? window.innerHeight : 900,

  basePrice: 0,
  pricePerUnit: 25.0,
  timePerUnit: "1D",

  candles: [],
  swingPoints: [],

  highestPrice: 22520,
  lowestPrice: 21380,
  priceCeiling: 24772, // 22520 * 1.10 (+10% Headroom)
  visibleHighestPrice: 22520,
  visibleLowestPrice: 21380,

  lowestSeed: null,
  highestSeed: null,
  activeSeedTool: "NONE",
  customSeeds: [],
  activeCustomSeedPick: null,

  autoFitY: true,
  customScaleLocked: false,
  scaleLockMode: "AUTO_FIT",
  isBaseUnitCardTransparent:
    typeof window !== "undefined"
      ? window.localStorage.getItem("gann_base_unit_transparent") !== "false"
      : true,
  toggleBaseUnitCardTransparent: () =>
    set((s) => {
      const next = !s.isBaseUnitCardTransparent;
      try {
        if (typeof window !== "undefined") {
          window.localStorage.setItem("gann_base_unit_transparent", String(next));
        }
      } catch {
        // Ignore storage errors
      }
      return { isBaseUnitCardTransparent: next };
    }),
  setBaseUnitCardTransparent: (transparent) => {
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem("gann_base_unit_transparent", String(transparent));
      }
    } catch {
      // Ignore storage errors
    }
    set({ isBaseUnitCardTransparent: transparent });
  },

  vaultSyncBadge: { visible: false, text: "", timestamp: 0 },
  setVaultSyncBadge: (badge) => set({ vaultSyncBadge: badge }),

  // Transparent Overlay Sheet State & Actions
  transparentOverlay: { ...DEFAULT_TRANSPARENT_OVERLAY_CONFIG },

  // Independent Master Chart 360° Circle State & Actions
  master360Circle: { ...DEFAULT_MASTER_360_CIRCLE_CONFIG },
  toggleMaster360Circle: () => {
    const activeSym = (get().activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedMaster360Symbols.add(activeSym);
    set((s) => ({
      master360Circle: sanitizeMaster360CircleConfig({
        ...s.master360Circle,
        enabled: !s.master360Circle.enabled,
      }),
    }));
    const st = get();
    scheduleTransparentOverlayWorkspaceSave(
      st.saveCurrentScriptWorkspace,
      st.activeSymbol,
      st.timePerUnit,
      false
    );
  },
  updateMaster360Circle: (partial) => {
    const activeSym = (get().activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedMaster360Symbols.add(activeSym);
    const keys = Object.keys(partial);
    const isOpacitySliderOnly = keys.length === 1 && keys[0] === "opacity";
    set((s) => ({
      master360Circle: sanitizeMaster360CircleConfig({
        ...s.master360Circle,
        ...partial,
      }),
    }));
    const st = get();
    scheduleTransparentOverlayWorkspaceSave(
      st.saveCurrentScriptWorkspace,
      st.activeSymbol,
      st.timePerUnit,
      isOpacitySliderOnly
    );
  },

  toggleTransparentOverlay: () => {
    const activeSym = (get().activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedTransparentOverlaySymbols.add(activeSym);
    set((s) => ({
      transparentOverlay: {
        ...s.transparentOverlay,
        enabled: !s.transparentOverlay.enabled,
      },
    }));
    const st = get();
    scheduleTransparentOverlayWorkspaceSave(st.saveCurrentScriptWorkspace, st.activeSymbol, st.timePerUnit, false);
  },
  updateTransparentOverlay: (partial) => {
    const activeSym = (get().activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedTransparentOverlaySymbols.add(activeSym);
    const keys = Object.keys(partial);
    const isOpacitySliderOnly = keys.length === 1 && keys[0] === "opacity";
    set((s) => ({
      transparentOverlay: sanitizeTransparentOverlayConfig({
        ...s.transparentOverlay,
        ...partial,
      }),
    }));
    const st = get();
    scheduleTransparentOverlayWorkspaceSave(
      st.saveCurrentScriptWorkspace,
      st.activeSymbol,
      st.timePerUnit,
      isOpacitySliderOnly
    );
  },

  // Independent Line Tools State & Actions (never records arm/disarm/select in Undo/Redo; records add/delete/clear)
  lineDrawings: [],
  activeLineTool: "NONE",
  selectedLineId: null,
  hoveredLineId: null,
  measurementScaleMode: "PRICE_TIME",
  setMeasurementScaleMode: (mode) => {
    let changed = false;
    set((s) => {
      if (isBullionOrExcluded(s.activeSymbol)) return s;
      const clean = sanitizeMeasurementScaleMode(mode);
      const sym = (s.activeSymbol || "NIFTY 50").trim().toUpperCase();
      userTouchedMeasurementScaleSymbols.add(sym);
      markMeasurementScaleTouchedForSymbol(sym);
      LineDiskBridge.saveMeasurementScaleForSymbol(sym, clean);
      changed = true;
      return { measurementScaleMode: clean };
    });
    if (changed) {
      const st = get();
      st.saveCurrentScriptWorkspace(st.activeSymbol, st.timePerUnit);
    }
  },
  setActiveLineTool: (tool) =>
    set((s) => ({
      activeLineTool: tool,
      selectedLineId: tool !== "NONE" ? null : s.selectedLineId,
      hoveredLineId: tool !== "NONE" ? null : s.hoveredLineId,
      selectedAngleId: tool !== "NONE" ? null : s.selectedAngleId,
      hoveredAngleId: tool !== "NONE" ? null : s.hoveredAngleId,
      // Disarm competing pick/draw tools and close dropdown shelf when arming a line tool
      isAngleDrawMode: tool !== "NONE" ? false : s.isAngleDrawMode,
      activeTieredSeedPick: tool !== "NONE" ? null : s.activeTieredSeedPick,
      activeSeedTool: tool !== "NONE" ? "NONE" : s.activeSeedTool,
      activeCustomSeedPick: tool !== "NONE" ? null : s.activeCustomSeedPick,
      activeToolbarPanel: tool !== "NONE" ? "NONE" : s.activeToolbarPanel,
      isAnglePanelOpen: tool !== "NONE" ? false : s.isAnglePanelOpen,
    })),
  addLineDrawing: (line) => {
    let added = false;
    set((s) => {
      if (!isValidLineToolType(line.type)) return s;
      if (isBullionOrExcluded(s.activeSymbol)) return s;
      const sym = (s.activeSymbol || "NIFTY 50").trim().toUpperCase();
      const activeTf = s.timePerUnit || "1D";
      const id = `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const clampedStartCol = safeNonNeg(line.startCol, 0);
      const clampedStartPrice = safeNonNeg(line.startPrice, 0);
      const clampedEndCol = safeNonNeg(line.endCol, clampedStartCol);
      const clampedEndPrice = safeNonNeg(line.endPrice, clampedStartPrice);
      const rawLw =
        typeof line.lineWidth === "number" && Number.isFinite(line.lineWidth) ? line.lineWidth : 1.75;
      const nextLine: IndependentLineDrawing = {
        id,
        type: line.type,
        startCol: clampedStartCol,
        startPrice: Math.round(clampedStartPrice * 10000) / 10000,
        startDate: typeof line.startDate === "string" && line.startDate.trim() ? line.startDate.trim() : undefined,
        endCol: clampedEndCol,
        endPrice: Math.round(clampedEndPrice * 10000) / 10000,
        endDate: typeof line.endDate === "string" && line.endDate.trim() ? line.endDate.trim() : undefined,
        color: typeof line.color === "string" && line.color.trim() ? line.color.trim() : getDefaultLineColor(line.type),
        lineWidth: Math.max(0.5, Math.min(8, rawLw)),
        createdAt: Date.now(),
        measurementMode: line.measurementMode ?? s.measurementScaleMode,
        lane: line.lane ?? getTimeframeLane(activeTf),
        sourceTimeframe: line.sourceTimeframe ?? activeTf,
      };
      const nextLines = [...s.lineDrawings, nextLine];
      userTouchedLineDrawingsSymbols.add(sym);
      markLinesTouchedForSymbol(sym);
      LineDiskBridge.saveLinesForSymbol(sym, nextLines);
      added = true;
      return {
        undoStack: captureUndoSnapshot(s, `Draw ${getLineToolLabel(line.type)}`),
        redoStack: [],
        lineDrawings: nextLines,
        selectedLineId: id,
        // Keep activeLineTool armed for continuous drawing until user switches tools, toggles off, presses Esc, or runs Undo/Redo
        activeLineTool: s.activeLineTool,
      };
    });
    if (added) {
      const st = get();
      st.saveCurrentScriptWorkspace(st.activeSymbol, st.timePerUnit);
    }
  },
  updateLineDrawingLive: (id, partial) =>
    set((s) => ({
      lineDrawings: s.lineDrawings.map((l) => {
        if (l.id !== id) return l;
        const startCol =
          partial.startCol !== undefined ? safeNonNeg(partial.startCol, l.startCol) : l.startCol;
        const startPrice =
          partial.startPrice !== undefined
            ? Math.round(safeNonNeg(partial.startPrice, l.startPrice) * 10000) / 10000
            : l.startPrice;
        const endCol =
          partial.endCol !== undefined ? safeNonNeg(partial.endCol, l.endCol) : l.endCol;
        const endPrice =
          partial.endPrice !== undefined
            ? Math.round(safeNonNeg(partial.endPrice, l.endPrice) * 10000) / 10000
            : l.endPrice;
        return {
          ...l,
          startCol,
          startPrice,
          startDate: "startDate" in partial ? partial.startDate : l.startDate,
          endCol,
          endPrice,
          endDate: "endDate" in partial ? partial.endDate : l.endDate,
        };
      }),
    })),
  commitLineDrawingDrag: (id, beforeLine) => {
    let committed = false;
    set((s) => {
      if (isBullionOrExcluded(s.activeSymbol)) return s;
      const afterLine = s.lineDrawings.find((l) => l.id === id);
      if (!afterLine) return s;
      const moved =
        Math.abs(afterLine.startCol - beforeLine.startCol) > 1e-4 ||
        Math.abs(afterLine.startPrice - beforeLine.startPrice) > 1e-4 ||
        Math.abs(afterLine.endCol - beforeLine.endCol) > 1e-4 ||
        Math.abs(afterLine.endPrice - beforeLine.endPrice) > 1e-4 ||
        afterLine.startDate !== beforeLine.startDate ||
        afterLine.endDate !== beforeLine.endDate;
      if (!moved) return s;
      const sym = (s.activeSymbol || "NIFTY 50").trim().toUpperCase();
      userTouchedLineDrawingsSymbols.add(sym);
      markLinesTouchedForSymbol(sym);
      // Record a single atomic Undo snapshot containing the pre-drag line state & persist to disk
      LineDiskBridge.saveLinesForSymbol(sym, s.lineDrawings);
      committed = true;
      const safeBeforeLine: IndependentLineDrawing = {
        ...beforeLine,
        startCol: safeNonNeg(beforeLine.startCol, 0),
        startPrice: safeNonNeg(beforeLine.startPrice, 0),
        endCol: safeNonNeg(beforeLine.endCol, 0),
        endPrice: safeNonNeg(beforeLine.endPrice, 0),
      };
      const preDragState: GridState = {
        ...s,
        lineDrawings: s.lineDrawings.map((l) => (l.id === id ? safeBeforeLine : l)),
      };
      return {
        undoStack: captureUndoSnapshot(preDragState, `Adjust ${getLineToolLabel(afterLine.type)}`),
        redoStack: [],
      };
    });
    if (committed) {
      const st = get();
      st.saveCurrentScriptWorkspace(st.activeSymbol, st.timePerUnit);
    }
  },
  deleteLineDrawing: (id) => {
    let deleted = false;
    set((s) => {
      const target = s.lineDrawings.find((l) => l.id === id);
      if (!target) return s;
      const sym = (s.activeSymbol || "NIFTY 50").trim().toUpperCase();
      userTouchedLineDrawingsSymbols.add(sym);
      markLinesTouchedForSymbol(sym);
      LineDiskBridge.markLineDeleted(sym, id);
      const nextLines = s.lineDrawings.filter((l) => l.id !== id);
      LineDiskBridge.saveLinesForSymbol(sym, nextLines);
      deleted = true;
      return {
        undoStack: captureUndoSnapshot(s, `Delete ${getLineToolLabel(target.type)}`),
        redoStack: [],
        lineDrawings: nextLines,
        selectedLineId: s.selectedLineId === id ? null : s.selectedLineId,
        hoveredLineId: s.hoveredLineId === id ? null : s.hoveredLineId,
      };
    });
    if (deleted) {
      const st = get();
      st.saveCurrentScriptWorkspace(st.activeSymbol, st.timePerUnit);
    }
  },
  clearAllLineDrawings: () => {
    let cleared = false;
    set((s) => {
      const activeTf = s.timePerUnit || "1D";
      const removed = s.lineDrawings.filter((l) => isLineVisibleOnTimeframe(l, activeTf));
      if (removed.length === 0) return s;
      const kept = s.lineDrawings.filter((l) => !isLineVisibleOnTimeframe(l, activeTf));
      const sym = (s.activeSymbol || "NIFTY 50").trim().toUpperCase();
      userTouchedLineDrawingsSymbols.add(sym);
      markLinesTouchedForSymbol(sym);
      for (const r of removed) {
        LineDiskBridge.markLineDeleted(sym, r.id);
      }
      LineDiskBridge.saveLinesForSymbol(sym, kept);
      cleared = true;
      const removedIds = new Set(removed.map((r) => r.id));
      return {
        undoStack: captureUndoSnapshot(s, "Clear All Line Drawings"),
        redoStack: [],
        lineDrawings: kept,
        selectedLineId: s.selectedLineId && removedIds.has(s.selectedLineId) ? null : s.selectedLineId,
        hoveredLineId: s.hoveredLineId && removedIds.has(s.hoveredLineId) ? null : s.hoveredLineId,
        activeLineTool: "NONE",
      };
    });
    if (cleared) {
      const st = get();
      st.saveCurrentScriptWorkspace(st.activeSymbol, st.timePerUnit);
    }
  },
  setSelectedLineId: (id) => set({ selectedLineId: id }),
  setHoveredLineId: (id) => set({ hoveredLineId: id }),

  // Dual X-Axis Time Display & Color-Coded Important Dates State & Actions
  xAxisTimeMode: "CALENDAR_DATES",
  importantDateToggles: {
    SEASONAL: false,
    ANNIVERSARY: false,
    LONG_DURATION: false,
  },
  circleDegreeAnchorDate: null,
  showMonthlyImportantDays: false,
  monthlyImportantLookbackMonths: 3,
  monthlyImportantMode: "FIXED_MONTHLY",
  monthlyZoneToggles: { ...DEFAULT_MONTHLY_ZONE_TOGGLES },
  undoStack: [],
  redoStack: [],
  historyRevision: 0,
  undoLastChange: () => {
    const state = get();
    const stack = state.undoStack;
    if (!stack || stack.length === 0) return null;
    const prev = stack[stack.length - 1];
    const redoSnap = buildDraftingSnapshot(state, prev.label);
    const nextRedo = [...state.redoStack, redoSnap];
    const restoredSeeds = sanitizeTieredSeedsList(prev.tieredSeeds || []);
    const restoredLines = sanitizeLineDrawingsList(prev.lineDrawings || []);
    const restoredAngles = sanitizeCustomAnglesList(prev.customAngles || []);
    const seedsChanged = JSON.stringify(restoredSeeds) !== JSON.stringify(state.tieredSeeds);
    const linesChanged = JSON.stringify(restoredLines) !== JSON.stringify(state.lineDrawings);
    const anglesChanged = JSON.stringify(restoredAngles) !== JSON.stringify(state.customAngles);
    const linkedMissing =
      Boolean(state.timeByDegrees.linkedSeedId) &&
      !restoredSeeds.some((ts) => ts.id === state.timeByDegrees.linkedSeedId);
    const reconciledTbd = linkedMissing
      ? sanitizeTimeByDegreesConfig({ ...state.timeByDegrees, linkedSeedId: null })
      : state.timeByDegrees;
    set({
      undoStack: stack.slice(0, -1),
      redoStack: nextRedo.length > 40 ? nextRedo.slice(nextRedo.length - 40) : nextRedo,
      historyRevision: state.historyRevision + 1,
      lowestSeed: prev.lowestSeed,
      highestSeed: prev.highestSeed,
      customSeeds: prev.customSeeds,
      customAngles: restoredAngles,
      lineDrawings: restoredLines,
      tieredSeeds: restoredSeeds,
      timeByDegrees: reconciledTbd,
      activeSeedTool: "NONE",
      activeCustomSeedPick: null,
      activeTieredSeedPick: null,
      seedPlacementBanner: null,
      isAngleDrawMode: false,
      activeLineTool: "NONE",
      selectedLineId: null,
      hoveredLineId: null,
      selectedAngleId: null,
      hoveredAngleId: null,
      editingAngleId: null,
    });
    const symKey = (state.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (seedsChanged) {
      userTouchedSeedSymbols.add(symKey);
      SeedDiskBridge.saveSeedsForSymbol(state.activeSymbol, restoredSeeds);
    }
    if (linesChanged) {
      userTouchedLineDrawingsSymbols.add(symKey);
      markLinesTouchedForSymbol(symKey);
      const restoredIds = new Set(restoredLines.map((l) => l.id));
      for (const l of state.lineDrawings) {
        if (!restoredIds.has(l.id)) LineDiskBridge.markLineDeleted(symKey, l.id);
      }
      LineDiskBridge.saveLinesForSymbol(state.activeSymbol, restoredLines);
    }
    if (reconciledTbd !== state.timeByDegrees) {
      TimeByDegreesDiskBridge.saveConfigForSymbol(state.activeSymbol, reconciledTbd);
    }
    if (anglesChanged) {
      userTouchedCustomAnglesSymbols.add(symKey);
      markCustomAnglesTouchedForSymbol(symKey);
    }
    if (linesChanged || anglesChanged) {
      const after = get();
      after.saveCurrentScriptWorkspace(after.activeSymbol, after.timePerUnit);
    }
    return prev.label;
  },
  redoLastChange: () => {
    const state = get();
    const stack = state.redoStack;
    if (!stack || stack.length === 0) return null;
    const nextState = stack[stack.length - 1];
    const undoSnap = buildDraftingSnapshot(state, nextState.label);
    const nextUndo = [...state.undoStack, undoSnap];
    const restoredSeeds = sanitizeTieredSeedsList(nextState.tieredSeeds || []);
    const restoredLines = sanitizeLineDrawingsList(nextState.lineDrawings || []);
    const restoredAngles = sanitizeCustomAnglesList(nextState.customAngles || []);
    const seedsChanged = JSON.stringify(restoredSeeds) !== JSON.stringify(state.tieredSeeds);
    const linesChanged = JSON.stringify(restoredLines) !== JSON.stringify(state.lineDrawings);
    const anglesChanged = JSON.stringify(restoredAngles) !== JSON.stringify(state.customAngles);
    const linkedMissing =
      Boolean(state.timeByDegrees.linkedSeedId) &&
      !restoredSeeds.some((ts) => ts.id === state.timeByDegrees.linkedSeedId);
    const reconciledTbd = linkedMissing
      ? sanitizeTimeByDegreesConfig({ ...state.timeByDegrees, linkedSeedId: null })
      : state.timeByDegrees;
    set({
      redoStack: stack.slice(0, -1),
      undoStack: nextUndo.length > 40 ? nextUndo.slice(nextUndo.length - 40) : nextUndo,
      historyRevision: state.historyRevision + 1,
      lowestSeed: nextState.lowestSeed,
      highestSeed: nextState.highestSeed,
      customSeeds: nextState.customSeeds,
      customAngles: restoredAngles,
      lineDrawings: restoredLines,
      tieredSeeds: restoredSeeds,
      timeByDegrees: reconciledTbd,
      activeSeedTool: "NONE",
      activeCustomSeedPick: null,
      activeTieredSeedPick: null,
      seedPlacementBanner: null,
      isAngleDrawMode: false,
      activeLineTool: "NONE",
      selectedLineId: null,
      hoveredLineId: null,
      selectedAngleId: null,
      hoveredAngleId: null,
      editingAngleId: null,
    });
    const symKey = (state.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (seedsChanged) {
      userTouchedSeedSymbols.add(symKey);
      SeedDiskBridge.saveSeedsForSymbol(state.activeSymbol, restoredSeeds);
    }
    if (linesChanged) {
      userTouchedLineDrawingsSymbols.add(symKey);
      markLinesTouchedForSymbol(symKey);
      const restoredIds = new Set(restoredLines.map((l) => l.id));
      for (const l of state.lineDrawings) {
        if (!restoredIds.has(l.id)) LineDiskBridge.markLineDeleted(symKey, l.id);
      }
      LineDiskBridge.saveLinesForSymbol(state.activeSymbol, restoredLines);
    }
    if (reconciledTbd !== state.timeByDegrees) {
      TimeByDegreesDiskBridge.saveConfigForSymbol(state.activeSymbol, reconciledTbd);
    }
    if (anglesChanged) {
      userTouchedCustomAnglesSymbols.add(symKey);
      markCustomAnglesTouchedForSymbol(symKey);
    }
    if (linesChanged || anglesChanged) {
      const after = get();
      after.saveCurrentScriptWorkspace(after.activeSymbol, after.timePerUnit);
    }
    return nextState.label;
  },

  setXAxisTimeMode: (mode) => {
    const clean = sanitizeXAxisTimeMode(mode);
    const activeSym = (get().activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedXAxisTimeSymbols.add(activeSym);
    if (get().xAxisTimeMode === clean) return;
    set({ xAxisTimeMode: clean });
    const s = get();
    s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
  },
  toggleImportantDateCategory: (cat) => {
    const activeSym = (get().activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedImportantDateSymbols.add(activeSym);
    set((s) => ({
      importantDateToggles: {
        ...s.importantDateToggles,
        [cat]: !s.importantDateToggles[cat],
      },
    }));
    const s = get();
    s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
  },
  setCircleDegreeAnchorDate: (date) => {
    const activeSym = (get().activeSymbol || "NIFTY 50").trim().toUpperCase();
    const clean = sanitizeIsoAnchorDate(date);
    userTouchedCircleAnchorSymbols.add(activeSym);
    if (clean) {
      userTouchedImportantDateSymbols.add(activeSym);
      set((s) => ({
        circleDegreeAnchorDate: clean,
        importantDateToggles: {
          ...s.importantDateToggles,
          LONG_DURATION: true,
        },
      }));
    } else {
      set({ circleDegreeAnchorDate: null });
    }
    const s = get();
    s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
  },
  toggleMonthlyImportantDays: () => {
    const st = get();
    st.toggleMonthlyZoneMode(st.monthlyImportantMode);
  },
  setMonthlyImportantLookbackMonths: (months) => {
    const clean = sanitizeMonthlyLookbackMonths(months);
    if (get().monthlyImportantLookbackMonths === clean) return;
    const activeSym = (get().activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedMonthlyImportantSymbols.add(activeSym);
    set({ monthlyImportantLookbackMonths: clean });
    const s = get();
    s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
  },
  setMonthlyImportantMode: (mode) => {
    const activeSym = (get().activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedMonthlyImportantSymbols.add(activeSym);
    const clean = sanitizeMonthlyImportantMode(mode);
    set((s) => {
      const nextToggles: MonthlyZoneToggles = {
        ...s.monthlyZoneToggles,
        [clean]: true,
      };
      return {
        monthlyImportantMode: clean,
        monthlyZoneToggles: nextToggles,
        showMonthlyImportantDays: true,
      };
    });
    const s = get();
    s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
  },
  toggleMonthlyZoneMode: (mode) => {
    const activeSym = (get().activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedMonthlyImportantSymbols.add(activeSym);
    const clean = sanitizeMonthlyImportantMode(mode);
    set((s) => {
      const nextToggles: MonthlyZoneToggles = {
        ...s.monthlyZoneToggles,
        [clean]: !s.monthlyZoneToggles[clean],
      };
      return {
        monthlyImportantMode: clean,
        monthlyZoneToggles: nextToggles,
        showMonthlyImportantDays: Object.values(nextToggles).some(Boolean),
      };
    });
    const s = get();
    s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
  },
  // Individual Custom Gann Angle Drawing State & Actions (Never overwrites manual seeds)
  customAngles: [],
  selectedAngleId: null,
  hoveredAngleId: null,
  editingAngleId: null,
  isAnglePanelOpen: false,
  activeToolbarPanel: "NONE",
  setActiveToolbarPanel: (panel) =>
    set((s) => ({
      activeToolbarPanel: panel,
      isAnglePanelOpen: panel === "ANGLES",
      isAngleDrawMode: panel === "ANGLES" ? s.isAngleDrawMode : false,
      hoveredAngleId: panel === "ANGLES" ? s.hoveredAngleId : null,
    })),
  toggleToolbarPanel: (panel) =>
    set((s) => {
      const next = s.activeToolbarPanel === panel ? "NONE" : panel;
      return {
        activeToolbarPanel: next,
        isAnglePanelOpen: next === "ANGLES",
        isAngleDrawMode: next === "ANGLES" ? s.isAngleDrawMode : false,
        hoveredAngleId: next === "ANGLES" ? s.hoveredAngleId : null,
      };
    }),
  closeAllToolbarPanels: () =>
    set({
      activeToolbarPanel: "NONE",
      isAnglePanelOpen: false,
      isAngleDrawMode: false,
      hoveredAngleId: null,
      editingAngleId: null,
    }),
  isAngleDrawMode: false,
  selectedAngleKey: "1*1",
  selectedAngleTrend: "BUY",
  angleSnapMode: "CANDLE_MAGNET",

  setSelectedAngleId: (id) => set({ selectedAngleId: id }),
  setHoveredAngleId: (id) => set({ hoveredAngleId: id }),
  setEditingAngleId: (id) => set({ editingAngleId: id }),
  setAnglePanelOpen: (open) =>
    set((s) => ({
      isAnglePanelOpen: open,
      activeToolbarPanel: open ? "ANGLES" : s.activeToolbarPanel === "ANGLES" ? "NONE" : s.activeToolbarPanel,
      isAngleDrawMode: open ? s.isAngleDrawMode : false,
      hoveredAngleId: open ? s.hoveredAngleId : null,
      editingAngleId: open ? s.editingAngleId : null,
    })),
  setAngleDrawMode: (active) =>
    set((s) => ({
      isAngleDrawMode: active,
      activeSeedTool: active ? "NONE" : s.activeSeedTool,
      activeTieredSeedPick: active ? null : s.activeTieredSeedPick,
      activeLineTool: active ? "NONE" : s.activeLineTool,
      activeCustomSeedPick: active ? null : s.activeCustomSeedPick,
      hoveredAngleId: active ? null : s.hoveredAngleId,
    })),
  setSelectedAngleKey: (ratioKey) => {
    const spec = parseRatioSpec(ratioKey);
    set({ selectedAngleKey: spec.key });
  },
  setSelectedAngleTrend: (trend) => set({ selectedAngleTrend: trend }),
  setAngleSnapMode: (mode) => set({ angleSnapMode: mode }),

  addCustomAngle: (anchor) => {
    const state = get();
    if (isBullionOrExcluded(state.activeSymbol)) return;
    const spec = parseRatioSpec(anchor.ratioKey ?? state.selectedAngleKey);
    const trend = anchor.trend ?? state.selectedAngleTrend;
    const safeCol =
      Number.isFinite(anchor.anchorCol) && anchor.anchorCol >= 0
        ? Math.round(anchor.anchorCol * 100) / 100
        : 0;
    const safePrice =
      Number.isFinite(anchor.anchorPrice) && anchor.anchorPrice >= 0
        ? Math.round(anchor.anchorPrice * 10000) / 10000
        : 0;
    const sourceTf = state.timePerUnit || "1D";
    const newAngle: CustomGannAngle = {
      id: `angle-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ratioKey: spec.key,
      priceMult: spec.priceMult,
      timeMult: spec.timeMult,
      trend,
      color: getAngleColor(spec.key),
      label: formatAngleLabel(trend, spec.key),
      anchorCol: safeCol,
      anchorPrice: safePrice,
      anchorDate: anchor.anchorDate || `T+${safeCol.toFixed(1)}`,
      latchType: anchor.latchType,
      visible: true,
      lane: getTimeframeLane(sourceTf),
      sourceTimeframe: sourceTf,
    };
    set((s) => ({
      undoStack: captureUndoSnapshot(s, `Draw Angle (${newAngle.label})`),
      redoStack: [],
      customAngles: [...s.customAngles, newAngle],
    }));
    const after = get();
    const symKey = (after.activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedCustomAnglesSymbols.add(symKey);
    markCustomAnglesTouchedForSymbol(symKey);
    after.saveCurrentScriptWorkspace(after.activeSymbol, after.timePerUnit);
  },

  toggleCustomAngleVisibility: (id) => {
    const prev = get().customAngles.find((a) => a.id === id);
    if (!prev) return;
    set((s) => ({
      undoStack: captureUndoSnapshot(s, `${prev.visible ? "Hide" : "Show"} Gann Angle (${prev.label})`),
      redoStack: [],
      customAngles: s.customAngles.map((a) =>
        a.id === id ? { ...a, visible: !a.visible } : a
      ),
    }));
    const after = get();
    const symKey = (after.activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedCustomAnglesSymbols.add(symKey);
    markCustomAnglesTouchedForSymbol(symKey);
    after.saveCurrentScriptWorkspace(after.activeSymbol, after.timePerUnit);
  },

  updateCustomAngleAnchor: (id, anchorCol, anchorPrice, anchorDate) => {
    const target = get().customAngles.find((a) => a.id === id);
    if (!target) return;
    const safeCol =
      Number.isFinite(anchorCol) && anchorCol >= 0
        ? Math.round(anchorCol * 100) / 100
        : 0;
    const safePrice =
      Number.isFinite(anchorPrice) && anchorPrice >= 0
        ? Math.round(anchorPrice * 10000) / 10000
        : 0;
    const nextDate = anchorDate !== undefined ? anchorDate : `T+${safeCol.toFixed(1)}`;
    const moved =
      Math.abs(target.anchorCol - safeCol) > 1e-4 ||
      Math.abs(target.anchorPrice - safePrice) > 1e-4 ||
      target.anchorDate !== nextDate;
    if (!moved) return;
    set((s) => ({
      undoStack: captureUndoSnapshot(s, "Move Gann Angle Anchor"),
      redoStack: [],
      customAngles: s.customAngles.map((a) =>
        a.id === id
          ? {
              ...a,
              anchorCol: safeCol,
              anchorPrice: safePrice,
              anchorDate: nextDate,
            }
          : a
      ),
    }));
    const after = get();
    const symKey = (after.activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedCustomAnglesSymbols.add(symKey);
    markCustomAnglesTouchedForSymbol(symKey);
    after.saveCurrentScriptWorkspace(after.activeSymbol, after.timePerUnit);
  },

  deleteCustomAngle: (id) => {
    if (!get().customAngles.some((a) => a.id === id)) return;
    set((s) => ({
      undoStack: captureUndoSnapshot(s, "Delete Gann Angle"),
      redoStack: [],
      customAngles: s.customAngles.filter((a) => a.id !== id),
      selectedAngleId: s.selectedAngleId === id ? null : s.selectedAngleId,
      hoveredAngleId: s.hoveredAngleId === id ? null : s.hoveredAngleId,
      editingAngleId: s.editingAngleId === id ? null : s.editingAngleId,
    }));
    const after = get();
    const symKey = (after.activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedCustomAnglesSymbols.add(symKey);
    markCustomAnglesTouchedForSymbol(symKey);
    after.saveCurrentScriptWorkspace(after.activeSymbol, after.timePerUnit);
  },

  clearAllCustomAngles: () => {
    if (get().customAngles.length === 0) return;
    set((s) => ({
      undoStack: captureUndoSnapshot(s, "Clear All Angles"),
      redoStack: [],
      customAngles: [],
      isAngleDrawMode: false,
      selectedAngleId: null,
      hoveredAngleId: null,
      editingAngleId: null,
    }));
    const after = get();
    const symKey = (after.activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedCustomAnglesSymbols.add(symKey);
    markCustomAnglesTouchedForSymbol(symKey);
    after.saveCurrentScriptWorkspace(after.activeSymbol, after.timePerUnit);
  },

  setCustomScale: (scale: number) => {
    if (!Number.isFinite(scale) || scale <= 0) return;
    // Preserve up to 4 decimals so 1/32 (3.125), 1/16 (6.25), 1/3 (33.3333), and 2/3 (66.6667) stay exact
    const clampedScale = Math.min(10000, Math.max(0.01, Math.round(scale * 10000) / 10000));
    const {
      candles,
      pan,
      zoom,
      baseUnit,
      screenWidth,
      showLeftAxis,
      showRightAxis,
      visibleHighestPrice,
      visibleLowestPrice,
    } = get();

    // Compute live visible-range midpoint via O(log N) binary search so CUSTOM scaling centers on currently visible candles
    let centerPrice =
      Number.isFinite(visibleHighestPrice) && visibleHighestPrice > 0
        ? (visibleHighestPrice + Math.max(0, visibleLowestPrice || 0)) / 2
        : 0;
    let visHigh = visibleHighestPrice;
    let visLow = visibleLowestPrice;

    if (candles.length > 0) {
      const screenW = screenWidth || (typeof window !== "undefined" ? window.innerWidth : 1440);
      const zoomVal = typeof zoom === "number" ? zoom : 1.0;
      const leftOffset = showLeftAxis ? 84 : 0;
      const rightOffset = showRightAxis ? 88 : 0;
      const leftCol = (leftOffset - pan.x) / (zoomVal * baseUnit);
      const rightCol = (screenW - rightOffset - pan.x) / (zoomVal * baseUnit);
      const minVisCol = Math.min(leftCol, rightCol);
      const maxVisCol = Math.max(leftCol, rightCol);

      // Binary search first candle >= minVisCol - 1
      let lo = 0;
      let hi = candles.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (candles[mid].gridCol < minVisCol - 1) lo = mid + 1;
        else hi = mid;
      }
      let localMin = Infinity;
      let localMax = -Infinity;
      for (let i = lo; i < candles.length && candles[i].gridCol <= maxVisCol + 1; i++) {
        const c = candles[i];
        if (Number.isFinite(c.low) && c.low >= 0 && c.low < localMin) localMin = c.low;
        if (Number.isFinite(c.high) && c.high > 0 && c.high > localMax) localMax = c.high;
      }
      if (!Number.isFinite(localMax) || localMax <= 0) {
        // Gap fallback: binary-search nearest bar to viewport midpoint and inspect ±5 bars
        const midCol = (minVisCol + maxVisCol) / 2;
        let bLo = 0;
        let bHi = candles.length - 1;
        while (bLo < bHi) {
          const mid = (bLo + bHi) >> 1;
          if (candles[mid].gridCol < midCol) bLo = mid + 1;
          else bHi = mid;
        }
        let closestIdx = bLo;
        if (bLo > 0 && Math.abs(candles[bLo - 1].gridCol - midCol) < Math.abs(candles[bLo].gridCol - midCol)) {
          closestIdx = bLo - 1;
        }
        const sIdx = Math.max(0, closestIdx - 5);
        const eIdx = Math.min(candles.length - 1, closestIdx + 5);
        for (let i = sIdx; i <= eIdx; i++) {
          const c = candles[i];
          if (Number.isFinite(c.low) && c.low >= 0 && c.low < localMin) localMin = c.low;
          if (Number.isFinite(c.high) && c.high > 0 && c.high > localMax) localMax = c.high;
        }
      }
      if (Number.isFinite(localMax) && localMax > 0) {
        visLow = Math.max(0, Number.isFinite(localMin) ? localMin : 0);
        visHigh = localMax;
        centerPrice = (visHigh + visLow) / 2;
      }
    }

    // Atomic single set() commit (eliminates double Zustand emission and transient torn lock state)
    const { screenHeight, showTopAxis, showBottomAxis } = get();
    const zoomVal = typeof zoom === "number" ? zoom : 1.0;
    const canvasH = screenHeight || (typeof window !== "undefined" ? window.innerHeight : 900);
    const topOffset = showTopAxis ? 30 : 0;
    const bottomOffset = showBottomAxis ? 32 : 0;
    const plotCenterY = topOffset + Math.max(150, canvasH - topOffset - bottomOffset) / 2;
    const nextPan =
      centerPrice > 0
        ? clampPanToQuadrant1(
            { x: pan.x, y: Math.round(plotCenterY + (centerPrice / clampedScale) * baseUnit * zoomVal) },
            screenWidth,
            canvasH,
            showLeftAxis,
            showBottomAxis,
            showTopAxis
          )
        : pan;

    set({
      pricePerUnit: clampedScale,
      pan: nextPan,
      autoFitY: false,
      customScaleLocked: true,
      scaleLockMode: "CUSTOM",
      visibleHighestPrice: visHigh,
      visibleLowestPrice: visLow,
    });
    const after = get();
    const symKey = (after.activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedScaleSymbols.add(symKey);
    markScaleTouchedForSymbol(symKey);
    after.saveCurrentScriptWorkspace(after.activeSymbol, after.timePerUnit);
  },

  toggleAutoFitY: () => {
    const nextVal = !get().autoFitY;
    set({
      autoFitY: nextVal,
      customScaleLocked: !nextVal,
      scaleLockMode: nextVal ? "AUTO_FIT" : "CUSTOM",
    });
    if (nextVal) {
      get().fitViewportToActiveCandles();
    }
    const after = get();
    const symKey = (after.activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedScaleSymbols.add(symKey);
    markScaleTouchedForSymbol(symKey);
    after.saveCurrentScriptWorkspace(after.activeSymbol, after.timePerUnit);
  },

  setAutoFitY: (enabled: boolean) => {
    set({
      autoFitY: enabled,
      customScaleLocked: !enabled,
      scaleLockMode: enabled ? "AUTO_FIT" : "CUSTOM",
    });
    if (enabled) {
      get().fitViewportToActiveCandles();
    }
    const after = get();
    const symKey = (after.activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedScaleSymbols.add(symKey);
    markScaleTouchedForSymbol(symKey);
    after.saveCurrentScriptWorkspace(after.activeSymbol, after.timePerUnit);
  },

  panHorizontal: (deltaX: number) => {
    const { pan, autoFitY, fitViewportToActiveCandles, setPan, showLeftAxis } = get();
    const leftOffset = showLeftAxis ? 84 : 0;
    const nextPanX = Math.min(leftOffset, Math.round(pan.x + deltaX));
    if (autoFitY) {
      fitViewportToActiveCandles(nextPanX);
    } else {
      setPan({ x: nextPanX, y: pan.y });
    }
  },

  setPanX: (targetPanX: number) => {
    const { pan, autoFitY, fitViewportToActiveCandles, setPan, showLeftAxis } = get();
    const leftOffset = showLeftAxis ? 84 : 0;
    const nextPanX = Math.min(leftOffset, Math.round(targetPanX));
    if (autoFitY) {
      fitViewportToActiveCandles(nextPanX);
    } else {
      setPan({ x: nextPanX, y: pan.y });
    }
  },

  // 3-Tier Manual Seeds State (starts empty for pure bar-graph startup)
  activeSymbol: "NIFTY 50",
  setActiveSymbol: (symbol) => {
    const norm = (symbol || "NIFTY 50").trim().toUpperCase();
    if (isBullionOrExcluded(norm)) return;
    cancelPendingOverlayWorkspaceSave();
    const prevSym = (get().activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (norm !== prevSym) {
      // Clear stale touch guards on symbol switch so returning later can hydrate cleanly (P1-4, P1-7)
      userTouchedSeedSymbols.delete(norm);
      userTouchedCustomAnglesSymbols.delete(norm);
    }
    const savedTbd = TimeByDegreesDiskBridge.getConfigForSymbol(norm);
    set({
      activeSymbol: norm,
      timeByDegrees: savedTbd ?? createDefaultTbdConfigForSymbol(norm),
      ...(norm !== prevSym ? { undoStack: [], redoStack: [] } : {}),
    });
  },
  timeByDegrees: { ...DEFAULT_TIME_BY_DEGREES_CONFIG },
  tbdEphemerisRevision: TimeByDegreesDiskBridge.getEphemerisRevision(),
  setTimeByDegreesEnabled: (enabled) =>
    set((s) => {
      if (isBullionOrExcluded(s.activeSymbol)) return {};
      const next = sanitizeTimeByDegreesConfig({ ...s.timeByDegrees, enabled: Boolean(enabled) });
      TimeByDegreesDiskBridge.saveConfigForSymbol(s.activeSymbol, next);
      return { timeByDegrees: next };
    }),
  updateTimeByDegrees: (partial) =>
    set((s) => {
      if (isBullionOrExcluded(s.activeSymbol)) return {};
      const next = sanitizeTimeByDegreesConfig({ ...s.timeByDegrees, ...partial });
      TimeByDegreesDiskBridge.saveConfigForSymbol(s.activeSymbol, next);
      return { timeByDegrees: next };
    }),
  setTbdAngleTier: (tier) =>
    set((s) => {
      if (isBullionOrExcluded(s.activeSymbol)) return {};
      const nextAngles =
        tier === "CUSTOM"
          ? s.timeByDegrees.angles
          : [...TBD_PRESET_ANGLES[tier]];
      const next = sanitizeTimeByDegreesConfig({
        ...s.timeByDegrees,
        angleTier: tier,
        angles: nextAngles,
      });
      TimeByDegreesDiskBridge.saveConfigForSymbol(s.activeSymbol, next);
      return { timeByDegrees: next };
    }),
  addTbdCustomAngle: (deg) => {
    const s = get();
    if (isBullionOrExcluded(s.activeSymbol)) return false;
    const n = Number(deg);
    if (!Number.isFinite(n) || n <= 0 || n > 3600) return false;
    const rounded = Math.round(n * 100) / 100;
    if (s.timeByDegrees.angles.some((a) => Math.abs(a - rounded) < 1e-4)) return false;
    const nextAngles = sanitizeTbdAnglesList([...s.timeByDegrees.angles, rounded]);
    const next = sanitizeTimeByDegreesConfig({
      ...s.timeByDegrees,
      angleTier: "CUSTOM",
      angles: nextAngles,
    });
    TimeByDegreesDiskBridge.saveConfigForSymbol(s.activeSymbol, next);
    set({ timeByDegrees: next });
    return true;
  },
  removeTbdAngle: (deg) =>
    set((s) => {
      if (isBullionOrExcluded(s.activeSymbol)) return {};
      const filtered = s.timeByDegrees.angles.filter((a) => Math.abs(a - deg) > 1e-4);
      if (filtered.length === 0) return {};
      const next = sanitizeTimeByDegreesConfig({
        ...s.timeByDegrees,
        angleTier: "CUSTOM",
        angles: filtered,
      });
      TimeByDegreesDiskBridge.saveConfigForSymbol(s.activeSymbol, next);
      return { timeByDegrees: next };
    }),
  resetTbdAngles: () =>
    set((s) => {
      if (isBullionOrExcluded(s.activeSymbol)) return {};
      const next = sanitizeTimeByDegreesConfig({
        ...s.timeByDegrees,
        angleTier: "FULL_GANN",
        angles: [...TBD_PRESET_ANGLES.FULL_GANN],
      });
      TimeByDegreesDiskBridge.saveConfigForSymbol(s.activeSymbol, next);
      return { timeByDegrees: next };
    }),
  tieredSeeds: [],
  activeTieredSeedPick: null,
  seedPlacementBanner: null,

  addTieredSeed: (rawSeed) => {
    const clean = sanitizeTieredSeed(rawSeed);
    const activeSym = (get().activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (isBullionOrExcluded(activeSym) || isBullionOrExcluded(clean.originSymbol)) {
      return clean;
    }
    set((s) => {
      const nextSeeds = [...s.tieredSeeds, clean];
      const anchors = deriveLegacyAnchorsFromTieredSeeds(nextSeeds);
      userTouchedSeedSymbols.add(activeSym);
      markSeedsTouchedForSymbol(activeSym);
      // ALWAYS persist under the active chart symbol — never overwrite foreign originSymbol!
      SeedDiskBridge.saveSeedsForSymbol(s.activeSymbol, nextSeeds);
      return {
        undoStack: captureUndoSnapshot(s, `Add [${clean.lane}] ${clean.tier} ${clean.polarity} Seed`),
        redoStack: [],
        tieredSeeds: nextSeeds,
        ...anchors,
      };
    });
    return clean;
  },
  updateTieredSeed: (id, partial, options) =>
    set((s) => {
      const target = s.tieredSeeds.find((ts) => ts.id === id);
      if (!target) return s;
      const updatedSeed = sanitizeTieredSeed({ ...target, ...partial, id: target.id });
      if (JSON.stringify(updatedSeed) === JSON.stringify(target)) return s;
      const nextSeeds = s.tieredSeeds.map((ts) => (ts.id === id ? updatedSeed : ts));
      const anchors = deriveLegacyAnchorsFromTieredSeeds(nextSeeds);
      SeedDiskBridge.saveSeedsForSymbol(s.activeSymbol, nextSeeds);
      const shouldRecordUndo = options?.recordUndo !== false;
      return {
        ...(shouldRecordUndo
          ? { undoStack: captureUndoSnapshot(s, `Edit [${target.lane}] ${target.tier} Seed`), redoStack: [] }
          : {}),
        tieredSeeds: nextSeeds,
        ...anchors,
      };
    }),
  toggleTieredSeedActive: (id) =>
    set((s) => {
      const target = s.tieredSeeds.find((ts) => ts.id === id);
      if (!target) return s;
      const nextSeeds = s.tieredSeeds.map((ts) =>
        ts.id === id ? { ...ts, active: !ts.active } : ts
      );
      const anchors = deriveLegacyAnchorsFromTieredSeeds(nextSeeds);
      SeedDiskBridge.saveSeedsForSymbol(s.activeSymbol, nextSeeds);
      return {
        undoStack: captureUndoSnapshot(s, `${target.active ? "Deactivate" : "Activate"} [${target.lane}] Seed`),
        redoStack: [],
        tieredSeeds: nextSeeds,
        ...anchors,
      };
    }),
  setTieredSeedTimeframeVisibility: (id, timeframe, visible) =>
    set((s) => {
      const target = s.tieredSeeds.find((ts) => ts.id === id);
      if (!target) return s;
      const tf = normalizeTimeframeKey(timeframe);
      const nextVis = Boolean(visible);
      if (!target.showOnAllTimeframes && target.visibilityByTimeframe[tf] === nextVis) return s;
      const nextSeeds = s.tieredSeeds.map((ts) =>
        ts.id === id
          ? {
              ...ts,
              showOnAllTimeframes: false,
              visibilityByTimeframe: {
                ...ts.visibilityByTimeframe,
                [tf]: nextVis,
              },
            }
          : ts
      );
      SeedDiskBridge.saveSeedsForSymbol(s.activeSymbol, nextSeeds);
      return {
        undoStack: captureUndoSnapshot(s, `Toggle [${target.lane}] Seed TF (${tf})`),
        redoStack: [],
        tieredSeeds: nextSeeds,
      };
    }),
  setTieredSeedAllTimeframes: (id, showAll) =>
    set((s) => {
      const target = s.tieredSeeds.find((ts) => ts.id === id);
      const nextAll = Boolean(showAll);
      if (!target || target.showOnAllTimeframes === nextAll) return s;
      const nextSeeds = s.tieredSeeds.map((ts) =>
        ts.id === id ? { ...ts, showOnAllTimeframes: nextAll } : ts
      );
      SeedDiskBridge.saveSeedsForSymbol(s.activeSymbol, nextSeeds);
      return {
        undoStack: captureUndoSnapshot(s, `${nextAll ? "Show" : "Limit"} [${target.lane}] Seed All TFs`),
        redoStack: [],
        tieredSeeds: nextSeeds,
      };
    }),
  resetTieredSeedTimeframeVisibility: (id) =>
    set((s) => {
      const target = s.tieredSeeds.find((ts) => ts.id === id);
      if (!target) return s;
      if (!target.showOnAllTimeframes && Object.keys(target.visibilityByTimeframe || {}).length === 0) return s;
      const nextSeeds = s.tieredSeeds.map((ts) =>
        ts.id === id ? { ...ts, showOnAllTimeframes: false, visibilityByTimeframe: {} } : ts
      );
      SeedDiskBridge.saveSeedsForSymbol(s.activeSymbol, nextSeeds);
      return {
        undoStack: captureUndoSnapshot(s, `Reset [${target.lane}] Seed TF Visibility`),
        redoStack: [],
        tieredSeeds: nextSeeds,
      };
    }),
  removeTieredSeed: (id) =>
    set((s) => {
      const target = s.tieredSeeds.find((ts) => ts.id === id);
      if (!target) return s;
      const nextSeeds = s.tieredSeeds.filter((ts) => ts.id !== id);
      const anchors = deriveLegacyAnchorsFromTieredSeeds(nextSeeds);
      const symKey = (s.activeSymbol || "NIFTY 50").trim().toUpperCase();
      userTouchedSeedSymbols.add(symKey);
      markSeedsTouchedForSymbol(symKey);
      SeedDiskBridge.saveSeedsForSymbol(s.activeSymbol, nextSeeds);
      const clearedLinkedTbd =
        s.timeByDegrees.linkedSeedId === id
          ? sanitizeTimeByDegreesConfig({ ...s.timeByDegrees, linkedSeedId: null })
          : s.timeByDegrees;
      if (clearedLinkedTbd !== s.timeByDegrees) {
        TimeByDegreesDiskBridge.saveConfigForSymbol(s.activeSymbol, clearedLinkedTbd);
      }
      return {
        undoStack: captureUndoSnapshot(s, `Delete [${target.lane}] ${target.tier} Seed`),
        redoStack: [],
        tieredSeeds: nextSeeds,
        timeByDegrees: clearedLinkedTbd,
        seedPlacementBanner: s.seedPlacementBanner?.seedId === id ? null : s.seedPlacementBanner,
        ...anchors,
      };
    }),
  clearIntradaySeeds: () =>
    set((s) => {
      const hasIntraday = s.tieredSeeds.some((ts) => ts.tier === "INTRADAY");
      if (!hasIntraday) return s;
      const nextSeeds = s.tieredSeeds.filter((ts) => ts.tier !== "INTRADAY");
      const anchors = deriveLegacyAnchorsFromTieredSeeds(nextSeeds);
      const symKey = (s.activeSymbol || "NIFTY 50").trim().toUpperCase();
      userTouchedSeedSymbols.add(symKey);
      markSeedsTouchedForSymbol(symKey);
      SeedDiskBridge.saveSeedsForSymbol(s.activeSymbol, nextSeeds);
      const linkedRemoved =
        Boolean(s.timeByDegrees.linkedSeedId) &&
        !nextSeeds.some((ts) => ts.id === s.timeByDegrees.linkedSeedId);
      const clearedLinkedTbd = linkedRemoved
        ? sanitizeTimeByDegreesConfig({ ...s.timeByDegrees, linkedSeedId: null })
        : s.timeByDegrees;
      if (clearedLinkedTbd !== s.timeByDegrees) {
        TimeByDegreesDiskBridge.saveConfigForSymbol(s.activeSymbol, clearedLinkedTbd);
      }
      const bannerRemoved =
        Boolean(s.seedPlacementBanner) &&
        !nextSeeds.some((ts) => ts.id === s.seedPlacementBanner?.seedId);
      return {
        undoStack: captureUndoSnapshot(s, "Clear Intraday Seeds"),
        redoStack: [],
        tieredSeeds: nextSeeds,
        timeByDegrees: clearedLinkedTbd,
        seedPlacementBanner: bannerRemoved ? null : s.seedPlacementBanner,
        activeTieredSeedPick:
          s.activeTieredSeedPick?.tier === "INTRADAY" ? null : s.activeTieredSeedPick,
        ...anchors,
      };
    }),
  clearAllTieredSeeds: () =>
    set((s) => {
      if (s.tieredSeeds.length === 0) {
        return { activeTieredSeedPick: null, seedPlacementBanner: null };
      }
      const symKey = (s.activeSymbol || "NIFTY 50").trim().toUpperCase();
      userTouchedSeedSymbols.add(symKey);
      markSeedsTouchedForSymbol(symKey);
      SeedDiskBridge.saveSeedsForSymbol(s.activeSymbol, []);
      const clearedLinkedTbd = s.timeByDegrees.linkedSeedId
        ? sanitizeTimeByDegreesConfig({ ...s.timeByDegrees, linkedSeedId: null })
        : s.timeByDegrees;
      if (clearedLinkedTbd !== s.timeByDegrees) {
        TimeByDegreesDiskBridge.saveConfigForSymbol(s.activeSymbol, clearedLinkedTbd);
      }
      return {
        undoStack: captureUndoSnapshot(s, "Clear All Seeds"),
        redoStack: [],
        tieredSeeds: [],
        timeByDegrees: clearedLinkedTbd,
        lowestSeed: null,
        highestSeed: null,
        customSeeds: [],
        activeTieredSeedPick: null,
        seedPlacementBanner: null,
      };
    }),
  setActiveTieredSeedPick: (pick) =>
    set((s) => ({
      activeTieredSeedPick: pick,
      activeSeedTool: pick ? "NONE" : s.activeSeedTool,
      activeCustomSeedPick: pick ? null : s.activeCustomSeedPick,
      isAngleDrawMode: pick ? false : s.isAngleDrawMode,
      activeLineTool: pick ? "NONE" : s.activeLineTool,
    })),
  setSeedPlacementBanner: (banner) => set({ seedPlacementBanner: banner }),
  hydrateTieredSeedsFromDisk: (symbol) =>
    set((s) => {
      const sym = (symbol || s.activeSymbol || "NIFTY 50").trim().toUpperCase();
      if (userTouchedSeedSymbols.has(sym) && s.activeSymbol === sym) return s;
      const diskSeeds = SeedDiskBridge.getSeedsForSymbol(sym);
      if (diskSeeds.length === 0) {
        // Once SeedDiskBridge has hydrated, empty disk seeds supersede any stale script_workspaces.json fallback (P0-5)
        if (SeedDiskBridge.hasHydrated() && s.activeSymbol === sym && s.tieredSeeds.length > 0) {
          return {
            tieredSeeds: [],
            lowestSeed: null,
            highestSeed: null,
            customSeeds: [],
          };
        }
        return s.activeSymbol === sym ? s : { activeSymbol: sym };
      }
      const anchors = deriveLegacyAnchorsFromTieredSeeds(diskSeeds);
      return {
        activeSymbol: sym,
        tieredSeeds: diskSeeds,
        ...anchors,
      };
    }),

  // Legacy seed actions kept as no-op stubs (all seed mutations go through 3-Tier Manual Seeds)
  setLowestSeed: () => {},
  setHighestSeed: () => {},
  setActiveSeedTool: () => {},
  clearManualSeeds: () => {},
  addCustomSeed: () => {},
  updateCustomSeed: () => {},
  toggleCustomSeedLock: () => {},
  removeCustomSeed: () => {},
  setActiveCustomSeedPick: () => {},

  setPan: (pan) => {
    const { screenWidth, screenHeight, showLeftAxis, showBottomAxis, showTopAxis } = get();
    const clamped = clampPanToQuadrant1(pan, screenWidth, screenHeight, showLeftAxis, showBottomAxis, showTopAxis);
    set({ pan: clamped });
  },

  panBy: (deltaX, deltaY) => {
    const { pan, screenWidth, screenHeight, showLeftAxis, showBottomAxis, showTopAxis } = get();
    const clamped = clampPanToQuadrant1(
      { x: pan.x + deltaX, y: pan.y + deltaY },
      screenWidth,
      screenHeight,
      showLeftAxis,
      showBottomAxis,
      showTopAxis
    );
    set({ pan: clamped });
  },

  // Strictly isotropic cursor-centered zoom: X and Y scale by identical factor with safety bounds
  zoomAt: (screenX, screenY, zoomFactorDelta) => {
    const { pan, zoom, minZoom, maxZoom, screenWidth, screenHeight, showLeftAxis, showBottomAxis } = get();
    // Safety clamp: Prevent negative factors, inversion, or wild leaps (>1.25 or <0.80) in a single frame
    const safeFactor = Math.max(0.80, Math.min(1.25, zoomFactorDelta));
    const nextZoom = Math.min(Math.max(zoom * safeFactor, minZoom), maxZoom);
    if (Math.abs(nextZoom - zoom) < 0.00001) return;

    // Cartesian World coordinates where Y increases upwards
    const worldX = (screenX - pan.x) / zoom;
    const worldY = (pan.y - screenY) / zoom;

    const nextPanX = Math.round(screenX - worldX * nextZoom);
    const nextPanY = Math.round(screenY + worldY * nextZoom);

    const clamped = clampPanToQuadrant1(
      { x: nextPanX, y: nextPanY },
      screenWidth,
      screenHeight,
      showLeftAxis,
      showBottomAxis,
      get().showTopAxis
    );

    // Preserve cursor-anchored isotropic zoom (never override vertical zoom or snap away from cursor)
    set({
      zoom: nextZoom,
      pan: clamped,
    });
  },

  setZoom: (newZoom) => {
    const { minZoom, maxZoom } = get();
    set({ zoom: Math.min(Math.max(newZoom, minZoom), maxZoom) });
  },

  resetView: (_canvasWidth = 1440, canvasHeight = 900) => {
    const { showLeftAxis, showBottomAxis, showTopAxis, candles } = get();
    const leftOffset = showLeftAxis ? 84 : 0;
    const bottomOffset = showBottomAxis ? 32 : 0;
    const topOffset = showTopAxis ? 30 : 0;
    const availableH = Math.max(150, canvasHeight - topOffset - bottomOffset);
    const bottomCushion = Math.round(availableH * 0.20);
    set({
      pan: { x: leftOffset, y: Math.round(canvasHeight - bottomOffset - bottomCushion) },
      zoom: 1.0,
    });
    if (candles.length > 0) {
      get().fitViewportToActiveCandles(leftOffset);
    }
  },

  jumpToLatest: (viewportWidth = 1440, viewportHeight = 900) => {
    const {
      candles,
      swingPoints,
      baseUnit,
      majorUnit,
      zoom,
      priceToWorldY,
      showLeftAxis,
      showRightAxis,
      showTopAxis,
      showBottomAxis,
    } = get();
    if (candles.length === 0 && swingPoints.length === 0) return;

    // O(1) Instant Array Traversal (Audit Finding 2.4 Remediation)
    const latestCandle = candles.length > 0 ? candles[candles.length - 1] : null;
    const maxCol = latestCandle
      ? latestCandle.gridCol
      : swingPoints.length > 0
      ? swingPoints[swingPoints.length - 1].gridCol
      : 0;

    // Buffer of 3.5 major units (approx. 336px) on right edge
    const rightRulerOffset = showRightAxis ? 88 : 0;
    const leftOffset = showLeftAxis ? 84 : 0;
    const futureBuffer = 3.5 * majorUnit * zoom + rightRulerOffset;

    const latestWorldX = maxCol * baseUnit;
    const targetPanX = Math.min(leftOffset, Math.round(viewportWidth - futureBuffer - latestWorldX * zoom));

    if (get().autoFitY) {
      get().fitViewportToActiveCandles(targetPanX);
      return;
    }

    let targetPanY = get().pan.y;
    if (latestCandle) {
      const latestWorldY = priceToWorldY(latestCandle.close);
      const topOffset = showTopAxis ? 30 : 0;
      const bottomOffset = showBottomAxis ? 32 : 0;
      const centerY = (viewportHeight + topOffset - bottomOffset) / 2;
      targetPanY = centerY + latestWorldY * zoom;
    }

    const clamped = clampPanToQuadrant1(
      { x: targetPanX, y: targetPanY },
      viewportWidth,
      viewportHeight,
      showLeftAxis,
      showBottomAxis,
      showTopAxis
    );

    set({
      pan: clamped,
    });
  },

  updateCursor: (screenX, screenY) => {
    const rx = Math.round(screenX);
    const ry = Math.round(screenY);
    const { screenToWorld, screenToGrid } = get();
    const world = screenToWorld(rx, ry);
    const grid = screenToGrid(rx, ry);

    // Route high-frequency cursor updates to isolated useCursorStore to avoid waking ~150+ useGridState selectors (Phase C)
    useCursorStore.getState().setCursor(
      { x: rx, y: ry },
      { x: Math.max(0, Math.round(world.x)), y: Math.max(0, Math.round(world.y)) },
      { col: Math.max(0, grid.col), row: Math.max(0, grid.row) }
    );
  },

  setHovered: (hovered) => set({ isHovered: hovered }),

  setChartMode: (mode) =>
    set((s) => {
      const sym = (s.activeSymbol || "NIFTY 50").trim().toUpperCase();
      if (isBullionOrExcluded(sym)) return s;
      const cleanMode = sanitizeChartMode(mode);
      if (s.chartMode === cleanMode) return s;
      userTouchedChartModeSymbols.add(sym);
      markChartModeTouchedForSymbol(sym);
      saveChartModeForSymbol(sym, cleanMode);
      return { chartMode: cleanMode };
    }),
  setShowSwingVisualizer: (show) => {
    const s0 = get();
    const sym = (s0.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (isBullionOrExcluded(sym)) return;
    userTouchedSwingVisualizerSymbols.add(sym);
    markSwingVisualizerTouchedForSymbol(sym);
    set({ showSwingVisualizer: show });
    const s = get();
    if (!s.isScriptSwitchInFlight) {
      s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
    }
  },
  setShowMechanicalTrend1D: (show) => {
    const s0 = get();
    const sym = (s0.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (isBullionOrExcluded(sym)) return;
    const clean = show === true;
    userTouchedMechanicalTrendSymbols.add(sym);
    markMechanicalTrendTouchedForSymbol(sym);
    set({ showMechanicalTrend1D: clean });
    const s = get();
    if (!s.isScriptSwitchInFlight) {
      s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
    }
  },
  setShowMechanicalTrend2D: (show) => {
    const s0 = get();
    const sym = (s0.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (isBullionOrExcluded(sym)) return;
    const clean = show === true;
    userTouchedTwoDayMechanicalTrendSymbols.add(sym);
    markTwoDayMechanicalTrendTouchedForSymbol(sym);
    set({ showMechanicalTrend2D: clean });
    const s = get();
    if (!s.isScriptSwitchInFlight) {
      s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
    }
  },
  setShowMechanicalTrend3D: (show) => {
    const s0 = get();
    const sym = (s0.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (isBullionOrExcluded(sym)) return;
    const clean = show === true;
    userTouchedThreeDayMechanicalTrendSymbols.add(sym);
    markThreeDayMechanicalTrendTouchedForSymbol(sym);
    set({ showMechanicalTrend3D: clean });
    const s = get();
    if (!s.isScriptSwitchInFlight) {
      s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
    }
  },
  setShowSwingBalanceLabels: (show) => {
    const s0 = get();
    const sym = (s0.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (isBullionOrExcluded(sym)) return;
    const clean = show === true;
    userTouchedSwingBalanceSymbols.add(sym);
    markSwingBalanceTouchedForSymbol(sym);
    set({ showSwingBalanceLabels: clean });
    const s = get();
    if (!s.isScriptSwitchInFlight) {
      s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
    }
  },
  setSwingBalanceDisplayMode: (mode) => {
    const s0 = get();
    const sym = (s0.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (isBullionOrExcluded(sym)) return;
    const clean = sanitizeSwingBalanceDisplayMode(mode);
    userTouchedSwingBalanceSymbols.add(sym);
    markSwingBalanceTouchedForSymbol(sym);
    set({ swingBalanceDisplayMode: clean });
    const s = get();
    if (!s.isScriptSwitchInFlight) {
      s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
    }
  },
  setShowHarmonicResistance: (show) => {
    const s0 = get();
    const sym = (s0.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (isBullionOrExcluded(sym)) return;
    const clean = show === true;
    userTouchedHarmonicResistanceSymbols.add(sym);
    markHarmonicResistanceTouchedForSymbol(sym);
    set({
      showHarmonicResistance: clean,
      ...(clean ? {} : { isHarmonicResistancePickArmed: false }),
    });
    const s = get();
    if (!s.isScriptSwitchInFlight) {
      s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
    }
  },
  setHarmonicResistanceConfig: (patch) => {
    const s0 = get();
    const sym = (s0.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (isBullionOrExcluded(sym)) return;
    const merged = sanitizeHarmonicResistanceConfig({
      ...s0.harmonicResistanceConfig,
      ...patch,
    });
    userTouchedHarmonicResistanceSymbols.add(sym);
    markHarmonicResistanceTouchedForSymbol(sym);
    set({ harmonicResistanceConfig: merged });
    const s = get();
    if (!s.isScriptSwitchInFlight) {
      s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
    }
  },
  setHarmonicResistancePickArmed: (armed) => {
    const s0 = get();
    const sym = (s0.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (armed && isBullionOrExcluded(sym)) return;
    set(
      armed
        ? {
            isHarmonicResistancePickArmed: true,
            activeLineTool: "NONE",
            isAngleDrawMode: false,
            activeTieredSeedPick: null,
            activeSeedTool: "NONE",
            activeCustomSeedPick: null,
          }
        : { isHarmonicResistancePickArmed: false }
    );
  },
  resetWorkspaceToPureBarGraph: () => {
    cancelPendingOverlayWorkspaceSave();
    set({
      lowestSeed: null,
      highestSeed: null,
      customSeeds: [],
      tieredSeeds: [],
      activeTieredSeedPick: null,
      seedPlacementBanner: null,
      customAngles: [],
      lineDrawings: [],
      measurementScaleMode: "PRICE_TIME",
      activeLineTool: "NONE",
      selectedLineId: null,
      hoveredLineId: null,
      transparentOverlay: { ...DEFAULT_TRANSPARENT_OVERLAY_CONFIG, enabled: false },
      master360Circle: { ...DEFAULT_MASTER_360_CIRCLE_CONFIG, enabled: false },
      // Explicit "Reset Script to Pure Bar" already called TimeByDegreesDiskBridge.clearConfigForSymbol(sym),
      // so savedTbd is null there; symbol-switch / startup pure-bar fallback preserves standalone TBD work (P0-2).
      timeByDegrees:
        TimeByDegreesDiskBridge.getConfigForSymbol(get().activeSymbol) ??
        createDefaultTbdConfigForSymbol(get().activeSymbol),
      importantDateToggles: {
        SEASONAL: false,
        ANNIVERSARY: false,
        LONG_DURATION: false,
      },
      circleDegreeAnchorDate: null,
      showMonthlyImportantDays: false,
      monthlyImportantLookbackMonths: 3,
      monthlyImportantMode: "FIXED_MONTHLY",
      monthlyZoneToggles: { ...DEFAULT_MONTHLY_ZONE_TOGGLES },
      showSwingVisualizer: false,
  showMechanicalTrend1D: false,
  showMechanicalTrend2D: false,
  showMechanicalTrend3D: false,
  showSwingBalanceLabels: false,
  swingBalanceDisplayMode: "COMPACT",
  showHarmonicResistance: false,
  harmonicResistanceConfig: { ...DEFAULT_HARMONIC_RESISTANCE_CONFIG },
  isHarmonicResistancePickArmed: false,
      showTopAxis: true,
      showBottomAxis: true,
      showLeftAxis: true,
      showRightAxis: true,
      isAxisTransparent: false,
      xAxisTimeMode: "CALENDAR_DATES",
      chartMode: "CANDLESTICK",
      pricePerUnit: 25.0,
      autoFitY: true,
      customScaleLocked: false,
      scaleLockMode: "AUTO_FIT",
      activeToolbarPanel: "NONE",
      isAnglePanelOpen: false,
      activeSeedTool: "NONE",
      activeCustomSeedPick: null,
      isAngleDrawMode: false,
      selectedAngleId: null,
      hoveredAngleId: null,
      editingAngleId: null,
      undoStack: [],
      redoStack: [],
      historyRevision: get().historyRevision + 1,
    });
  },
  applyScriptWorkspaceSnapshot: (snap) => {
    cancelPendingOverlayWorkspaceSave();
    const candles = get().candles;
    const resyncSeed = <T extends ManualSeedPoint>(seed: T | null): T | null => {
      if (!seed || !seed.date || candles.length === 0) return seed;
      const prefix = seed.date.slice(0, 10);
      const exact = candles.find((c) => c.timestamp.startsWith(prefix));
      if (exact) return { ...seed, gridCol: Math.max(0, exact.gridCol) };
      return seed;
    };
    const cleanTiered = sanitizeTieredSeedsList(snap.tieredSeeds);
    const anchors = deriveLegacyAnchorsFromTieredSeeds(cleanTiered);
    const cleanMonthlyZones = sanitizeMonthlyZoneToggles(
      snap.monthlyZoneToggles,
      snap.showMonthlyImportantDays,
      snap.monthlyImportantMode
    );
    set({
      tieredSeeds: cleanTiered,
      lowestSeed: resyncSeed(anchors.lowestSeed),
      highestSeed: resyncSeed(anchors.highestSeed),
      customSeeds: anchors.customSeeds.map((cs) => resyncSeed(cs) || cs),
      activeTieredSeedPick: null,
      seedPlacementBanner: null,
      customAngles: sanitizeCustomAnglesList(snap.customAngles),
      lineDrawings: sanitizeLineDrawingsList(snap.lineDrawings).map((l) => {
        const chartTf = get().timePerUnit || "1D";
        // Lane-safe resync: never overwrite columns of lines belonging to the other timeframe lane
        if (!isLineVisibleOnTimeframe(l, chartTf)) {
          return {
            ...l,
            startPrice: safeNonNeg(l.startPrice, 0),
            endPrice: safeNonNeg(l.endPrice, 0),
          };
        }
        const activeTf = chartTf;
        const resyncCol = (dateStr: string | undefined, fallbackCol: number): number => {
          if (dateStr && candles.length > 0) {
            return safeNonNeg(resolveAngleDisplayCol(dateStr, fallbackCol, candles, activeTf));
          }
          return safeNonNeg(fallbackCol, 0);
        };
        return {
          ...l,
          startCol: resyncCol(l.startDate, l.startCol),
          endCol: resyncCol(l.endDate, l.endCol),
          startPrice: safeNonNeg(l.startPrice, 0),
          endPrice: safeNonNeg(l.endPrice, 0),
        };
      }),
      activeLineTool: "NONE",
      selectedLineId: null,
      hoveredLineId: null,
      measurementScaleMode: sanitizeMeasurementScaleMode(snap.measurementScaleMode),
      transparentOverlay: sanitizeTransparentOverlayConfig(snap.transparentOverlay),
      master360Circle: sanitizeMaster360CircleConfig(snap.master360Circle),
      importantDateToggles: sanitizeImportantDateToggles(snap.importantDateToggles),
      circleDegreeAnchorDate: sanitizeIsoAnchorDate(snap.circleDegreeAnchorDate),
      showMonthlyImportantDays: Object.values(cleanMonthlyZones).some(Boolean),
      monthlyImportantLookbackMonths: sanitizeMonthlyLookbackMonths(snap.monthlyImportantLookbackMonths),
      monthlyImportantMode: sanitizeMonthlyImportantMode(snap.monthlyImportantMode),
      monthlyZoneToggles: cleanMonthlyZones,
      showSwingVisualizer: Boolean(snap.showSwingVisualizer),
      showMechanicalTrend1D: snap.showMechanicalTrend1D === true,
      showMechanicalTrend2D: snap.showMechanicalTrend2D === true,
      showMechanicalTrend3D: snap.showMechanicalTrend3D === true,
      showSwingBalanceLabels: snap.showSwingBalanceLabels === true,
      swingBalanceDisplayMode: sanitizeSwingBalanceDisplayMode(snap.swingBalanceDisplayMode),
      showHarmonicResistance: snap.showHarmonicResistance === true,
      harmonicResistanceConfig: sanitizeHarmonicResistanceConfig(snap.harmonicResistanceConfig),
      isHarmonicResistancePickArmed: false,
      showTopAxis: snap.showTopAxis !== false,
      showBottomAxis: snap.showBottomAxis !== false,
      showLeftAxis: snap.showLeftAxis !== false,
      showRightAxis: snap.showRightAxis !== false,
      isAxisTransparent: snap.isAxisTransparent === true,
      xAxisTimeMode: sanitizeXAxisTimeMode(snap.xAxisTimeMode),
      chartMode: sanitizeChartMode(snap.chartMode),
      pricePerUnit:
        Number.isFinite(snap.pricePerUnit) && snap.pricePerUnit > 0
          ? Math.min(10000, Math.max(0.01, Math.round(snap.pricePerUnit * 10000) / 10000))
          : get().pricePerUnit,
      autoFitY: !(Boolean(snap.customScaleLocked) || snap.scaleLockMode === "CUSTOM" || snap.autoFitY === false),
      customScaleLocked: Boolean(snap.customScaleLocked) || snap.scaleLockMode === "CUSTOM" || snap.autoFitY === false,
      scaleLockMode:
        Boolean(snap.customScaleLocked) || snap.scaleLockMode === "CUSTOM" || snap.autoFitY === false
          ? "CUSTOM"
          : "AUTO_FIT",
      activeToolbarPanel: "NONE",
      isAnglePanelOpen: false,
      activeSeedTool: "NONE",
      activeCustomSeedPick: null,
      isAngleDrawMode: false,
      selectedAngleId: null,
      hoveredAngleId: null,
      editingAngleId: null,
      undoStack: [],
      redoStack: [],
      historyRevision: get().historyRevision + 1,
    });
  },
  saveCurrentScriptWorkspace: (symbol, timeframe) => {
    const s = get();
    saveScriptWorkspace(symbol, {
      symbol,
      savedAt: Date.now(),
      timeframe: timeframe || s.timePerUnit || "1D",
      lowestSeed: s.lowestSeed,
      highestSeed: s.highestSeed,
      customSeeds: s.customSeeds,
      tieredSeeds: s.tieredSeeds,
      customAngles: s.customAngles,
      lineDrawings: s.lineDrawings,
      measurementScaleMode: s.measurementScaleMode,
      transparentOverlay: s.transparentOverlay,
      master360Circle: s.master360Circle,
      importantDateToggles: s.importantDateToggles,
      circleDegreeAnchorDate: s.circleDegreeAnchorDate,
      showMonthlyImportantDays: Object.values(s.monthlyZoneToggles).some(Boolean),
      monthlyImportantLookbackMonths: s.monthlyImportantLookbackMonths,
      monthlyImportantMode: s.monthlyImportantMode,
      monthlyZoneToggles: s.monthlyZoneToggles,
      showSwingVisualizer: s.showSwingVisualizer,
      showMechanicalTrend1D: s.showMechanicalTrend1D === true,
      showMechanicalTrend2D: s.showMechanicalTrend2D === true,
      showMechanicalTrend3D: s.showMechanicalTrend3D === true,
      showSwingBalanceLabels: s.showSwingBalanceLabels === true,
      swingBalanceDisplayMode: sanitizeSwingBalanceDisplayMode(s.swingBalanceDisplayMode),
      showHarmonicResistance: s.showHarmonicResistance === true,
      harmonicResistanceConfig: sanitizeHarmonicResistanceConfig(s.harmonicResistanceConfig),
      showTopAxis: s.showTopAxis,
      showBottomAxis: s.showBottomAxis,
      showLeftAxis: s.showLeftAxis,
      showRightAxis: s.showRightAxis,
      isAxisTransparent: s.isAxisTransparent,
      xAxisTimeMode: s.xAxisTimeMode,
      chartMode: s.chartMode,
      pricePerUnit: s.pricePerUnit,
      autoFitY: s.autoFitY,
      customScaleLocked: s.customScaleLocked,
      scaleLockMode: s.scaleLockMode,
    });
  },
  toggleTopAxis: () => {
    const s0 = get();
    const sym = (s0.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (isBullionOrExcluded(sym)) return;
    userTouchedAxisRulersSymbols.add(sym);
    markAxisRulersTouchedForSymbol(sym);
    set((s) => {
      const nextTop = !s.showTopAxis;
      const clampedPan = clampPanToQuadrant1(
        s.pan,
        s.screenWidth,
        s.screenHeight,
        s.showLeftAxis,
        s.showBottomAxis,
        nextTop
      );
      return { showTopAxis: nextTop, pan: clampedPan };
    });
    const s = get();
    if (!s.isScriptSwitchInFlight) {
      s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
    }
  },
  toggleBottomAxis: () => {
    const s0 = get();
    const sym = (s0.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (isBullionOrExcluded(sym)) return;
    userTouchedAxisRulersSymbols.add(sym);
    markAxisRulersTouchedForSymbol(sym);
    set((s) => {
      const nextBottom = !s.showBottomAxis;
      const clampedPan = clampPanToQuadrant1(
        s.pan,
        s.screenWidth,
        s.screenHeight,
        s.showLeftAxis,
        nextBottom,
        s.showTopAxis
      );
      return { showBottomAxis: nextBottom, pan: clampedPan };
    });
    const s = get();
    if (!s.isScriptSwitchInFlight) {
      s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
    }
  },
  toggleLeftAxis: () => {
    const s0 = get();
    const sym = (s0.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (isBullionOrExcluded(sym)) return;
    userTouchedAxisRulersSymbols.add(sym);
    markAxisRulersTouchedForSymbol(sym);
    set((s) => {
      const nextLeft = !s.showLeftAxis;
      const clampedPan = clampPanToQuadrant1(
        s.pan,
        s.screenWidth,
        s.screenHeight,
        nextLeft,
        s.showBottomAxis,
        s.showTopAxis
      );
      return { showLeftAxis: nextLeft, pan: clampedPan };
    });
    const s = get();
    if (!s.isScriptSwitchInFlight) {
      s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
    }
  },
  toggleRightAxis: () => {
    const s0 = get();
    const sym = (s0.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (isBullionOrExcluded(sym)) return;
    userTouchedAxisRulersSymbols.add(sym);
    markAxisRulersTouchedForSymbol(sym);
    set((s) => ({ showRightAxis: !s.showRightAxis }));
    const s = get();
    if (!s.isScriptSwitchInFlight) {
      s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
    }
  },
  toggleAxisTransparency: () => {
    const s0 = get();
    const sym = (s0.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (isBullionOrExcluded(sym)) return;
    userTouchedAxisRulersSymbols.add(sym);
    markAxisRulersTouchedForSymbol(sym);
    set((s) => ({ isAxisTransparent: !s.isAxisTransparent }));
    const s = get();
    if (!s.isScriptSwitchInFlight) {
      s.saveCurrentScriptWorkspace(s.activeSymbol, s.timePerUnit);
    }
  },
  toggleCrosshair: () => set((s) => ({ showCrosshair: !s.showCrosshair })),

  setTimePerUnit: (timePerUnit) => set({ timePerUnit }),
  setPriceCeiling: (ceiling) => set({ priceCeiling: Math.max(0, ceiling) }),
  setVisiblePriceExtremes: (high, low) =>
    set({
      visibleHighestPrice: Math.max(0, high),
      visibleLowestPrice: Math.max(0, low),
    }),

  // Gann Harmonic Auto-Scale Calibrator (Sprint 1 & Auto-Scale V2 Anchor Patch)
  calibratePriceScale: (input: CandleData[] | number, maintainCenterPrice?: number) => {
    if (typeof input === "number") {
      if (Number.isFinite(input) && input > 0) {
        // Hard clamping guard: Prevent any scale explosion (standard equity/index scale is 0.1 to 1000)
        const newScale = Math.min(10000, Math.max(0.01, input));
        const { pan, zoom, baseUnit, screenHeight } = get();
        const updates: Partial<GridState> = { pricePerUnit: newScale };

        if (maintainCenterPrice !== undefined && Number.isFinite(maintainCenterPrice)) {
          const { showLeftAxis, showTopAxis, showBottomAxis } = get();
          const zoomVal = typeof zoom === "number" ? zoom : ((zoom as any).y ?? 1.0);
          const safeDivisor = Math.max(0.0001, newScale);
          const newWorldY = (maintainCenterPrice / safeDivisor) * baseUnit;
          const canvasH = screenHeight || (typeof window !== "undefined" ? window.innerHeight : 900);
          const topOffset = showTopAxis ? 30 : 0;
          const bottomOffset = showBottomAxis ? 32 : 0;
          const plotCenterY = topOffset + Math.max(150, canvasH - topOffset - bottomOffset) / 2;
          const rawPanY = Math.round(plotCenterY + newWorldY * zoomVal);
          updates.pan = clampPanToQuadrant1(
            { x: pan.x, y: rawPanY },
            get().screenWidth,
            canvasH,
            showLeftAxis,
            showBottomAxis,
            showTopAxis
          );
        }

        set(updates);
      }
      return;
    }

    const candles = input;
    if (!candles || candles.length === 0) return;

    let maxPrice = -Infinity;
    let minPrice = Infinity;

    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      if (Number.isFinite(c.high) && c.high > 0 && c.high > maxPrice) maxPrice = c.high;
      if (Number.isFinite(c.low) && c.low > 0 && c.low < minPrice) minPrice = c.low;
    }

    if (!Number.isFinite(maxPrice) || !Number.isFinite(minPrice) || maxPrice <= 0) {
      return;
    }

    // 0.1% Harmonic Snapper: rawScale = maxPrice * 0.001
    const rawScale = maxPrice * 0.001;
    // Gann's Rule of Eighths & Rule of Thirds expanded across base-10 tiers
    const harmonics = [
      0.1, 0.125, 0.2, 0.25, 0.333, 0.375, 0.5, 0.666, 0.75, 0.875,
      1, 1.25, 2, 2.5, 3.333, 3.75, 5, 6.666, 7.5, 8.75,
      10, 12.5, 20, 25, 33.33, 37.5, 50, 66.66, 75, 87.5,
      100, 125, 200, 250, 333.3, 375, 500, 666.6, 750, 875, 1000,
    ];

    // Find closest value in harmonics array to rawScale
    let closestHarmonic = harmonics[0];
    let minDiff = Math.abs(rawScale - harmonics[0]);
    for (let i = 1; i < harmonics.length; i++) {
      const diff = Math.abs(rawScale - harmonics[i]);
      if (diff < minDiff) {
        minDiff = diff;
        closestHarmonic = harmonics[i];
      }
    }

    const isScaleLocked = get().customScaleLocked || get().scaleLockMode === "CUSTOM";
    const safeLowest = Math.max(0, Number.isFinite(minPrice) ? minPrice : 0);
    const safeHighest = maxPrice;
    // Dynamic +10% Upper Ceiling
    const dynamicPriceCeiling = Math.round(safeHighest * 1.10 * 100) / 100;

    const effectiveHarmonic = isScaleLocked ? get().pricePerUnit : closestHarmonic;
    const updates: Partial<GridState> = {
      pricePerUnit: effectiveHarmonic,
      basePrice: 0,
      highestPrice: safeHighest,
      lowestPrice: safeLowest,
      priceCeiling: dynamicPriceCeiling,
    };

    if (maintainCenterPrice !== undefined && Number.isFinite(maintainCenterPrice)) {
      const { pan, zoom, baseUnit, screenWidth, screenHeight, showLeftAxis, showTopAxis, showBottomAxis } = get();
      const zoomVal = typeof zoom === "number" ? zoom : ((zoom as any).y ?? 1.0);
      const safeDivisor = Math.max(0.0001, effectiveHarmonic);
      const newWorldY = (maintainCenterPrice / safeDivisor) * baseUnit;
      const canvasH = screenHeight || (typeof window !== "undefined" ? window.innerHeight : 900);
      const topOffset = showTopAxis ? 30 : 0;
      const bottomOffset = showBottomAxis ? 32 : 0;
      const plotCenterY = topOffset + Math.max(150, canvasH - topOffset - bottomOffset) / 2;
      const newPanY = Math.round(plotCenterY + newWorldY * zoomVal);
      updates.pan = clampPanToQuadrant1(
        { x: pan.x, y: newPanY },
        screenWidth,
        canvasH,
        showLeftAxis,
        showBottomAxis,
        showTopAxis
      );
    }

    set(updates);
  },

  fitViewportToActiveCandles: (overridePanX?: number) => {
    const {
      candles,
      pan,
      zoom,
      baseUnit,
      screenWidth,
      screenHeight,
      showLeftAxis,
      showRightAxis,
      showTopAxis,
      showBottomAxis,
    } = get();

    if (!candles || candles.length === 0) return;

    const currentPanX = overridePanX !== undefined ? overridePanX : pan.x;
    const screenW = screenWidth || (typeof window !== "undefined" ? window.innerWidth : 1440);
    const screenH = screenHeight || (typeof window !== "undefined" ? window.innerHeight : 900);
    const zoomVal = typeof zoom === "number" ? zoom : ((zoom as any).y ?? 1.0);

    const leftOffset = showLeftAxis ? 84 : 0;
    const rightOffset = showRightAxis ? 88 : 0;
    const topOffset = showTopAxis ? 30 : 0;
    const bottomOffset = showBottomAxis ? 32 : 0;

    // 1. Calculate active horizontal column bounds strictly within the visible plot area
    const leftWorldX = (leftOffset - currentPanX) / zoomVal;
    const rightWorldX = (screenW - rightOffset - currentPanX) / zoomVal;
    const minVisCol = Math.min(leftWorldX, rightWorldX) / baseUnit;
    const maxVisCol = Math.max(leftWorldX, rightWorldX) / baseUnit;

    // 2. O(log N) binary search over sorted gridCol candles (zero per-frame .filter() allocation)
    let loIdx = 0;
    let hiSearch = candles.length;
    while (loIdx < hiSearch) {
      const mid = (loIdx + hiSearch) >> 1;
      if (candles[mid].gridCol < minVisCol - 1) loIdx = mid + 1;
      else hiSearch = mid;
    }

    // 3. Compute localMinLow and localMaxHigh strictly from valid positive visible candles
    let localMinLow = Infinity;
    let localMaxHigh = -Infinity;
    let matchedCount = 0;
    for (let i = loIdx; i < candles.length && candles[i].gridCol <= maxVisCol + 1; i++) {
      const c = candles[i];
      if (Number.isFinite(c.high) && c.high > 0) {
        if (c.high > localMaxHigh) localMaxHigh = c.high;
        if (Number.isFinite(c.low) && c.low >= 0 && c.low < localMinLow) localMinLow = c.low;
        matchedCount++;
      }
    }

    // Fallback: If panning over a gap with no visible candles, binary-search nearest bar and inspect ±5 bars
    if (matchedCount === 0) {
      const midCol = (minVisCol + maxVisCol) / 2;
      let bLo = 0;
      let bHi = candles.length - 1;
      while (bLo < bHi) {
        const mid = (bLo + bHi) >> 1;
        if (candles[mid].gridCol < midCol) bLo = mid + 1;
        else bHi = mid;
      }
      let closestIdx = bLo;
      if (bLo > 0 && Math.abs(candles[bLo - 1].gridCol - midCol) < Math.abs(candles[bLo].gridCol - midCol)) {
        closestIdx = bLo - 1;
      }
      const startIdx = Math.max(0, closestIdx - 5);
      const endIdx = Math.min(candles.length - 1, closestIdx + 5);
      for (let i = startIdx; i <= endIdx; i++) {
        const c = candles[i];
        if (Number.isFinite(c.low) && c.low >= 0 && c.low < localMinLow) localMinLow = c.low;
        if (Number.isFinite(c.high) && c.high > 0 && c.high > localMaxHigh) localMaxHigh = c.high;
      }
    }

    if (!Number.isFinite(localMinLow) || !Number.isFinite(localMaxHigh) || localMaxHigh <= 0) {
      if (overridePanX !== undefined) {
        set({ pan: { x: Math.min(leftOffset, currentPanX), y: pan.y } });
      }
      return;
    }
    localMinLow = Math.max(0, localMinLow);

    // 4. Preserve Dynamic +10% Upper Ceiling Headroom while framing candles symmetrically
    const localCeiling = Math.round(localMaxHigh * 1.10 * 100) / 100;

    // Available vertical plot height between top and bottom rulers
    const plotHeight = Math.max(150, screenH - topOffset - bottomOffset);
    // Target ~65% vertical occupancy for the active candle band so ~17.5% breathing room sits above and below
    const usableCandleH = plotHeight * 0.65;
    const rawCandleSpan = Math.max(0, localMaxHigh - localMinLow);
    const minCandleSpan = Math.max(1, localMaxHigh * 0.015);
    const candleSpan = Math.max(rawCandleSpan, minCandleSpan);

    // Account for current zoom level so scale accurately fits candles on screen
    const effectiveSquarePx = Math.max(1, baseUnit * zoomVal);
    const numCandleSquares = usableCandleH / effectiveSquarePx;
    const rawIdealScale = candleSpan / numCandleSquares;

    // Institutional Gann Harmonic Scale Ladders (complete Rule of Eighths including 5/8 & Rule of Thirds)
    const harmonics = [
      0.01, 0.02, 0.025, 0.05,
      0.1, 0.125, 0.2, 0.25, 0.3333, 0.375, 0.5, 0.625, 0.6667, 0.75, 0.875,
      1, 1.25, 1.5, 2, 2.5, 3.3333, 3.75, 5, 6.25, 6.6667, 7.5, 8.75,
      10, 12.5, 15, 20, 25, 33.3333, 37.5, 50, 62.5, 66.6667, 75, 87.5,
      100, 125, 150, 200, 250, 333.3333, 375, 500, 625, 666.6667, 750, 875, 1000,
      1250, 1500, 2000, 2500, 3333.3333, 3750, 5000, 6250, 7500, 8750, 10000,
    ];

    // Prefer the closest harmonic >= 0.95 * rawIdealScale so tall wicks stay comfortably clear of top/bottom rulers
    let safeScale = harmonics[harmonics.length - 1];
    let minDiff = Infinity;
    for (let i = 0; i < harmonics.length; i++) {
      if (harmonics[i] >= rawIdealScale * 0.95) {
        const diff = Math.abs(rawIdealScale - harmonics[i]);
        if (diff < minDiff) {
          minDiff = diff;
          safeScale = harmonics[i];
        }
      }
    }
    safeScale = Math.min(10000, Math.max(0.01, safeScale));

    // Respect Custom Scale or Vibration Lock: Do not overwrite scale if user explicitly locked it
    const isScaleLocked = get().customScaleLocked || get().scaleLockMode !== "AUTO_FIT";
    const effectiveScale = isScaleLocked ? get().pricePerUnit : safeScale;

    // 5. Origin is locked permanently at (0, 0) with basePrice = 0
    // Center the active candle midpoint [localMinLow, localMaxHigh] directly at plotCenterY
    // so visible candles sit comfortably centered with balanced breathing room above and below
    const candleMidPrice = (localMaxHigh + localMinLow) / 2;
    const plotCenterY = topOffset + plotHeight / 2;
    const centerWorldY = (candleMidPrice / effectiveScale) * baseUnit;
    const rawTargetPanY = Math.round(plotCenterY + centerWorldY * zoomVal);

    // Preserve 20% vertical viewport cushion below the 0 baseline
    const bottomCushion = Math.round(plotHeight * 0.20);
    const minPanY = Math.round(screenH - bottomOffset - bottomCushion);
    const targetPanY = Math.max(minPanY, rawTargetPanY);

    const safePanX = Math.min(leftOffset, currentPanX);

    const datasetCeiling =
      get().highestPrice > 0 ? Math.round(get().highestPrice * 1.10 * 100) / 100 : localCeiling;

    set({
      pricePerUnit: effectiveScale,
      basePrice: 0,
      priceCeiling: Math.max(datasetCeiling, localCeiling),
      visibleHighestPrice: localMaxHigh,
      visibleLowestPrice: localMinLow,
      pan: {
        x: safePanX,
        y: targetPanY,
      },
    });
  },

  setCandles: (candles) => {
    let maxPrice = -Infinity;
    let minPrice = Infinity;
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      if (Number.isFinite(c.high) && c.high > 0 && c.high > maxPrice) maxPrice = c.high;
      if (Number.isFinite(c.low) && c.low > 0 && c.low < minPrice) minPrice = c.low;
    }
    if (candles.length > 0 && !(get().customScaleLocked || get().scaleLockMode === "CUSTOM")) {
      get().calibratePriceScale(candles);
    }
    const updates: Partial<GridState> = { candles };
    if (Number.isFinite(maxPrice) && maxPrice > 0) {
      const safeLowest = Math.max(0, Number.isFinite(minPrice) ? minPrice : 0);
      updates.highestPrice = maxPrice;
      updates.lowestPrice = safeLowest;
      updates.priceCeiling = Math.round(maxPrice * 1.10 * 100) / 100;
      updates.visibleHighestPrice = maxPrice;
      updates.visibleLowestPrice = safeLowest;
    } else if (candles.length === 0) {
      // Reset stale outgoing price bounds on empty dataset (P2-3)
      updates.highestPrice = 0;
      updates.lowestPrice = 0;
      updates.priceCeiling = 0;
      updates.visibleHighestPrice = 0;
      updates.visibleLowestPrice = 0;
    }
    set(updates);
  },
  setDataset: (candles) => {
    let maxPrice = -Infinity;
    let minPrice = Infinity;
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      if (Number.isFinite(c.high) && c.high > 0 && c.high > maxPrice) maxPrice = c.high;
      if (Number.isFinite(c.low) && c.low > 0 && c.low < minPrice) minPrice = c.low;
    }
    if (candles.length > 0 && !(get().customScaleLocked || get().scaleLockMode === "CUSTOM")) {
      get().calibratePriceScale(candles);
    }
    const updates: Partial<GridState> = { candles };
    if (Number.isFinite(maxPrice) && maxPrice > 0) {
      const safeLowest = Math.max(0, Number.isFinite(minPrice) ? minPrice : 0);
      updates.highestPrice = maxPrice;
      updates.lowestPrice = safeLowest;
      updates.priceCeiling = Math.round(maxPrice * 1.10 * 100) / 100;
      updates.visibleHighestPrice = maxPrice;
      updates.visibleLowestPrice = safeLowest;
    } else if (candles.length === 0) {
      updates.highestPrice = 0;
      updates.lowestPrice = 0;
      updates.priceCeiling = 0;
      updates.visibleHighestPrice = 0;
      updates.visibleLowestPrice = 0;
    }
    set(updates);
  },
  addSwingPoint: (point) => set((s) => ({ swingPoints: [...s.swingPoints, point] })),
  setSwingPoints: (points) => set({ swingPoints: points }),

  clearAllData: () => set({ candles: [], swingPoints: [] }),

  loadSampleDataset: () => {
    const fresh = generateSampleCandleDataset(get().basePrice, get().pricePerUnit);
    set({ candles: fresh.candles, swingPoints: fresh.swings });
  },

  resetScale: () => {
    set({
      autoFitY: true,
      customScaleLocked: false,
      scaleLockMode: "AUTO_FIT",
    });
    const candles = get().candles;
    if (candles && candles.length > 0) {
      get().calibratePriceScale(candles);
      get().fitViewportToActiveCandles();
    } else {
      set({ pricePerUnit: 25.0, basePrice: 0 });
    }
    const after = get();
    const symKey = (after.activeSymbol || "NIFTY 50").trim().toUpperCase();
    userTouchedScaleSymbols.add(symKey);
    markScaleTouchedForSymbol(symKey);
    after.saveCurrentScriptWorkspace(after.activeSymbol, after.timePerUnit);
  },

  // Conversion: Screen -> World
  screenToWorld: (screenX, screenY) => {
    const { pan, zoom } = get();
    return {
      x: (screenX - pan.x) / zoom,
      y: (pan.y - screenY) / zoom, // Cartesian: Y increases upwards
    };
  },

  // Conversion: World -> Screen
  worldToScreen: (worldX, worldY) => {
    const { pan, zoom } = get();
    return {
      x: Math.round(pan.x + worldX * zoom),
      y: Math.round(pan.y - worldY * zoom), // Cartesian: inverted for screen raster
    };
  },

  // Price (in Rupees) -> World Y (in pixels) — strictly non-negative in Quadrant I
  priceToWorldY: (price: number) => {
    const { basePrice, pricePerUnit, baseUnit } = get();
    const safeDivisor = Math.min(10000, Math.max(0.0001, pricePerUnit));
    const safePrice = Number.isFinite(price) ? Math.max(0, price) : 0;
    return ((safePrice - (basePrice || 0)) / safeDivisor) * baseUnit;
  },

  // World Y (in pixels) -> Price (in Rupees) - Strictly non-negative (>= 0)
  worldYToPrice: (worldY: number) => {
    const { basePrice, pricePerUnit, baseUnit } = get();
    const safeDivisor = Math.min(10000, Math.max(0.0001, pricePerUnit));
    const safeWorldY = Math.max(0, worldY);
    return Math.max(0, (basePrice || 0) + (safeWorldY / baseUnit) * safeDivisor);
  },

  // Alias for worldYToPrice
  worldToPrice: (worldY: number) => {
    return get().worldYToPrice(worldY);
  },

  // Snap continuous world coordinates strictly within Quadrant I (+x >= 0, +y >= 0)
  snapWorldToGrid: (worldX, worldY) => {
    const { baseUnit } = get();
    const safeWorldX = Math.max(0, worldX);
    const safeWorldY = Math.max(0, worldY);
    const snappedX = Math.round(safeWorldX / baseUnit) * baseUnit;
    const snappedY = Math.round(safeWorldY / baseUnit) * baseUnit;
    const col = Math.max(0, Math.round(snappedX / baseUnit));
    const row = Math.max(0, Math.round(snappedY / baseUnit));
    return {
      snappedX,
      snappedY,
      col,
      row,
    };
  },

  // Screen coordinate to snapped grid col/row
  screenToGrid: (screenX, screenY) => {
    const { screenToWorld, snapWorldToGrid, worldToScreen } = get();
    const world = screenToWorld(screenX, screenY);
    const snapped = snapWorldToGrid(world.x, world.y);
    const screenSnapped = worldToScreen(snapped.snappedX, snapped.snappedY);

    return {
      col: snapped.col,
      row: snapped.row,
      snappedScreenX: Math.round(screenSnapped.x),
      snappedScreenY: Math.round(screenSnapped.y),
    };
  },
}));

// Hydrate permanent desktop disk line drawings & measurement scale mode for the active symbol once PyWebView bridge settles
LineDiskBridge.onHydrated(() => {
  const s = useGridState.getState();
  const sym = (s.activeSymbol || "NIFTY 50").trim().toUpperCase();
  const updates: Partial<GridState> = {};

  // Reconcile both non-empty and empty hydrated LineDiskBridge state unless user already edited lines in this session (P0-4)
  if (!userTouchedLineDrawingsSymbols.has(sym)) {
    const diskLines = LineDiskBridge.getLinesForSymbol(sym);
    const activeTf = s.timePerUnit || "1D";
    const candles = s.candles;
    const resolvedLines = diskLines.map((l) => {
      if (!isLineVisibleOnTimeframe(l, activeTf)) return l;
      return {
        ...l,
        startCol:
          l.startDate && candles.length > 0
            ? safeNonNeg(resolveAngleDisplayCol(l.startDate, l.startCol, candles, activeTf))
            : safeNonNeg(l.startCol, 0),
        endCol:
          l.endDate && candles.length > 0
            ? safeNonNeg(resolveAngleDisplayCol(l.endDate, l.endCol, candles, activeTf))
            : safeNonNeg(l.endCol, 0),
      };
    });
    const lineSig = (l: IndependentLineDrawing) => [
      l.id,
      l.type,
      l.startCol,
      l.startPrice,
      l.endCol,
      l.endPrice,
      l.startDate ?? "",
      l.endDate ?? "",
      l.measurementMode ?? "",
      l.lane ?? "",
    ];
    const currentSig = JSON.stringify(s.lineDrawings.map(lineSig));
    const nextSig = JSON.stringify(resolvedLines.map(lineSig));
    if (currentSig !== nextSig) {
      updates.lineDrawings = resolvedLines;
      if (s.selectedLineId && !resolvedLines.some((l) => l.id === s.selectedLineId)) {
        updates.selectedLineId = null;
      }
      if (s.hoveredLineId && !resolvedLines.some((l) => l.id === s.hoveredLineId)) {
        updates.hoveredLineId = null;
      }
    }
  }

  if (!userTouchedMeasurementScaleSymbols.has(sym)) {
    const diskScale = LineDiskBridge.getMeasurementScaleForSymbol(sym);
    if (diskScale !== s.measurementScaleMode) {
      updates.measurementScaleMode = diskScale;
    }
  }

  if (Object.keys(updates).length > 0) {
    useGridState.setState(updates);
  }
});

// Hydrate permanent desktop disk chartMode & showSwingVisualizer for the active symbol once PyWebView bridge settles
onWorkspacesHydrated(() => {
  const s = useGridState.getState();
  const sym = (s.activeSymbol || "NIFTY 50").trim().toUpperCase();
  if (isBullionOrExcluded(sym)) return;
  const updates: Partial<GridState> = {};
  if (s.chartMode === "CANDLESTICK" && !userTouchedChartModeSymbols.has(sym)) {
    const diskMode = getChartModeForSymbol(sym);
    if (diskMode !== "CANDLESTICK") {
      updates.chartMode = diskMode;
    }
  }
  const snap = loadScriptWorkspace(sym);
  if (snap && !s.showSwingVisualizer && snap.showSwingVisualizer && !userTouchedSwingVisualizerSymbols.has(sym)) {
    updates.showSwingVisualizer = true;
  }
  if (snap && !s.showMechanicalTrend1D && snap.showMechanicalTrend1D === true && !userTouchedMechanicalTrendSymbols.has(sym)) {
    updates.showMechanicalTrend1D = true;
  }
  if (snap && !s.showMechanicalTrend2D && snap.showMechanicalTrend2D === true && !userTouchedTwoDayMechanicalTrendSymbols.has(sym)) {
    updates.showMechanicalTrend2D = true;
  }
  if (snap && !s.showMechanicalTrend3D && snap.showMechanicalTrend3D === true && !userTouchedThreeDayMechanicalTrendSymbols.has(sym)) {
    updates.showMechanicalTrend3D = true;
  }
  if (snap && !userTouchedSwingBalanceSymbols.has(sym)) {
    if (!s.showSwingBalanceLabels && snap.showSwingBalanceLabels === true) {
      updates.showSwingBalanceLabels = true;
    }
    const diskSbMode = sanitizeSwingBalanceDisplayMode(snap.swingBalanceDisplayMode);
    if (s.swingBalanceDisplayMode === "COMPACT" && diskSbMode !== "COMPACT") {
      updates.swingBalanceDisplayMode = diskSbMode;
    }
  }
  if (snap && !userTouchedHarmonicResistanceSymbols.has(sym)) {
    if (!s.showHarmonicResistance && snap.showHarmonicResistance === true) {
      updates.showHarmonicResistance = true;
    }
    if (
      !isHarmonicResistanceConfigNonDefault(s.harmonicResistanceConfig) &&
      isHarmonicResistanceConfigNonDefault(snap.harmonicResistanceConfig)
    ) {
      updates.harmonicResistanceConfig = sanitizeHarmonicResistanceConfig(snap.harmonicResistanceConfig);
    }
  }
  if (snap) {
    if (!userTouchedAxisRulersSymbols.has(sym)) {
      if (snap.showTopAxis === false && s.showTopAxis) updates.showTopAxis = false;
      if (snap.showBottomAxis === false && s.showBottomAxis) updates.showBottomAxis = false;
      if (snap.showLeftAxis === false && s.showLeftAxis) updates.showLeftAxis = false;
      if (snap.showRightAxis === false && s.showRightAxis) updates.showRightAxis = false;
      if (snap.isAxisTransparent === true && !s.isAxisTransparent) updates.isAxisTransparent = true;
    }
    if (snap.transparentOverlay?.enabled && !s.transparentOverlay.enabled && !userTouchedTransparentOverlaySymbols.has(sym)) {
      updates.transparentOverlay = sanitizeTransparentOverlayConfig(snap.transparentOverlay);
    }
    if (s.measurementScaleMode === "PRICE_TIME" && !userTouchedMeasurementScaleSymbols.has(sym)) {
      const snapScale = sanitizeMeasurementScaleMode(snap.measurementScaleMode);
      if (snapScale !== "PRICE_TIME") updates.measurementScaleMode = snapScale;
    }
    if (snap.customAngles && snap.customAngles.length > 0 && !userTouchedCustomAnglesSymbols.has(sym)) {
      updates.customAngles = sanitizeCustomAnglesList(snap.customAngles);
    }
    if (snap.master360Circle?.enabled && !s.master360Circle.enabled && !userTouchedMaster360Symbols.has(sym)) {
      updates.master360Circle = sanitizeMaster360CircleConfig(snap.master360Circle);
    }
    if ((snap.customScaleLocked || snap.scaleLockMode === "CUSTOM") && !s.customScaleLocked && !userTouchedScaleSymbols.has(sym)) {
      if (Number.isFinite(snap.pricePerUnit) && snap.pricePerUnit > 0) {
        updates.pricePerUnit = Math.min(10000, Math.max(0.01, Math.round(snap.pricePerUnit * 10000) / 10000));
      }
      updates.autoFitY = false;
      updates.customScaleLocked = true;
      updates.scaleLockMode = "CUSTOM";
    }
    const diskXMode = sanitizeXAxisTimeMode(snap.xAxisTimeMode);
    if (diskXMode !== "CALENDAR_DATES" && s.xAxisTimeMode === "CALENDAR_DATES" && !userTouchedXAxisTimeSymbols.has(sym)) {
      updates.xAxisTimeMode = diskXMode;
    }
    if (!userTouchedImportantDateSymbols.has(sym)) {
      const diskToggles = sanitizeImportantDateToggles(snap.importantDateToggles);
      const togglesDiffer = (Object.keys(diskToggles) as ImportantDateCategory[]).some(
        (k) => diskToggles[k] !== s.importantDateToggles[k]
      );
      if (togglesDiffer) {
        updates.importantDateToggles = diskToggles;
      }
    }
    if (!userTouchedCircleAnchorSymbols.has(sym)) {
      const diskCircleAnchor = sanitizeIsoAnchorDate(snap.circleDegreeAnchorDate);
      if (diskCircleAnchor !== s.circleDegreeAnchorDate) {
        updates.circleDegreeAnchorDate = diskCircleAnchor;
      }
    }
    if (!userTouchedMonthlyImportantSymbols.has(sym)) {
      const diskZoneToggles = sanitizeMonthlyZoneToggles(
        snap.monthlyZoneToggles,
        snap.showMonthlyImportantDays,
        snap.monthlyImportantMode
      );
      const diskMonthlyOn = Object.values(diskZoneToggles).some(Boolean);
      const diskLookback = sanitizeMonthlyLookbackMonths(snap.monthlyImportantLookbackMonths);
      const diskMode = sanitizeMonthlyImportantMode(snap.monthlyImportantMode);
      if (diskMonthlyOn !== s.showMonthlyImportantDays) {
        updates.showMonthlyImportantDays = diskMonthlyOn;
      }
      if (diskLookback !== s.monthlyImportantLookbackMonths) {
        updates.monthlyImportantLookbackMonths = diskLookback;
      }
      if (diskMode !== s.monthlyImportantMode) {
        updates.monthlyImportantMode = diskMode;
      }
      if (
        diskZoneToggles.CORE_10 !== s.monthlyZoneToggles.CORE_10 ||
        diskZoneToggles.FIXED_MONTHLY !== s.monthlyZoneToggles.FIXED_MONTHLY ||
        diskZoneToggles.FULL_12_MONTH !== s.monthlyZoneToggles.FULL_12_MONTH
      ) {
        updates.monthlyZoneToggles = diskZoneToggles;
      }
    }
  }
  if (Object.keys(updates).length > 0) {
    useGridState.setState(updates);
  }
});

// Hydrate standalone Time by Degrees (TBD) config once desktop ephemeris cache bridge settles
TimeByDegreesDiskBridge.onHydrated(() => {
  const s = useGridState.getState();
  const sym = (s.activeSymbol || "NIFTY 50").trim().toUpperCase();
  if (!sym || isBullionOrExcluded(sym)) return;
  if (TimeByDegreesDiskBridge.isUserTouched(sym)) return;
  const savedTbd = TimeByDegreesDiskBridge.getConfigForSymbol(sym);
  if (savedTbd) {
    useGridState.setState({ timeByDegrees: savedTbd });
  }
});

// Reactively recompute TBD chart markers whenever offline ephemeris cache hydrates, extends, imports, or clears (P0-4)
TimeByDegreesDiskBridge.onEphemerisChange((rev) => {
  useGridState.setState({ tbdEphemerisRevision: rev });
});
