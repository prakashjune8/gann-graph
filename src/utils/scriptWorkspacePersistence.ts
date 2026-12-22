import { ChartDisplayMode, ManualSeedPoint, CustomSeedPoint } from "../types/gann";
// Direct engine/bridge imports to avoid circular barrel dependencies with UI components (Phase D)
import { CustomGannAngle, sanitizeCustomAnglesList } from "../modules/custom-angles/CustomAngleEngine";
import {
  XAxisTimeMode,
  ImportantDateCategory,
  MonthlyImportantMode,
  MonthlyZoneToggles,
  sanitizeIsoAnchorDate,
  sanitizeMonthlyLookbackMonths,
  sanitizeMonthlyImportantMode,
  sanitizeMonthlyZoneToggles,
} from "../modules/time-cycles/TimeCycleEngine";
import {
  TransparentOverlayConfig,
  DEFAULT_TRANSPARENT_OVERLAY_CONFIG,
  sanitizeTransparentOverlayConfig,
} from "../modules/transparent-overlay/TransparentOverlayEngine";
import {
  Master360CircleConfig,
  DEFAULT_MASTER_360_CIRCLE_CONFIG,
  sanitizeMaster360CircleConfig,
} from "../modules/master-360-circle/Master360CircleSheet";
import {
  IndependentLineDrawing,
  sanitizeLineDrawingsList,
} from "../modules/line-tools/LineToolsEngine";
import { LineDiskBridge } from "../modules/line-tools/LineDiskBridge";
import {
  MeasurementScaleMode,
  sanitizeMeasurementScaleMode,
} from "../modules/line-tools/CoordinateReadoutFormatter";
import { TieredSeed } from "../modules/manual-seeds/SeedTypes";
import {
  BULLION_BLOCKLIST_RE,
  sanitizeTieredSeedsList,
  deriveLegacyAnchorsFromTieredSeeds,
} from "../modules/manual-seeds/SeedEngine";
import { SeedDiskBridge } from "../modules/manual-seeds/SeedDiskBridge";
import { isBullionOrExcluded } from "./indianInstrumentFilter";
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
import { TimeByDegreesDiskBridge } from "../modules/time-by-degrees/TimeByDegreesDiskBridge";

function clampPersistedScale(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 25;
  return Math.min(10000, Math.max(0.01, Math.round(num * 10000) / 10000));
}

function isExcludedSymbol(symbol: string): boolean {
  return !symbol || BULLION_BLOCKLIST_RE.test(symbol) || isBullionOrExcluded(symbol);
}

const STORAGE_KEY = "gann_script_workspaces_v1";
const CHART_MODE_STORAGE_KEY = "gann_chart_mode_by_symbol_v1";

export function sanitizeChartMode(raw: unknown): ChartDisplayMode {
  if (
    raw === "CANDLESTICK" ||
    raw === "OHLC_BAR" ||
    raw === "SWING_STEP" ||
    raw === "HYBRID_CANDLE_SWING"
  ) {
    return raw;
  }
  return "CANDLESTICK";
}

export function sanitizeXAxisTimeMode(raw: unknown): XAxisTimeMode {
  if (typeof raw === "string" && raw.trim().toUpperCase() === "T_PLUS_ONLY") {
    return "T_PLUS_ONLY";
  }
  return "CALENDAR_DATES";
}

export function sanitizeImportantDateToggles(raw: unknown): Record<ImportantDateCategory, boolean> {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    SEASONAL: src.SEASONAL === true,
    ANNIVERSARY: src.ANNIVERSARY === true,
    LONG_DURATION: src.LONG_DURATION === true,
  };
}

export interface ScriptWorkspaceSnapshot {
  symbol: string;
  savedAt: number;
  timeframe: string;
  chartMode?: ChartDisplayMode;
  xAxisTimeMode?: XAxisTimeMode;
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  customSeeds: CustomSeedPoint[];
  tieredSeeds?: TieredSeed[];
  customAngles: CustomGannAngle[];
  lineDrawings?: IndependentLineDrawing[];
  measurementScaleMode?: MeasurementScaleMode;
  transparentOverlay: TransparentOverlayConfig;
  master360Circle?: Master360CircleConfig;
  importantDateToggles: Record<ImportantDateCategory, boolean>;
  circleDegreeAnchorDate?: string | null;
  showMonthlyImportantDays?: boolean;
  monthlyImportantLookbackMonths?: number;
  monthlyImportantMode?: MonthlyImportantMode;
  monthlyZoneToggles?: MonthlyZoneToggles;
  showSwingVisualizer?: boolean;
  showMechanicalTrend1D?: boolean;
  showMechanicalTrend2D?: boolean;
  showMechanicalTrend3D?: boolean;
  showSwingBalanceLabels?: boolean;
  swingBalanceDisplayMode?: SwingBalanceDisplayMode;
  showHarmonicResistance?: boolean;
  harmonicResistanceConfig?: HarmonicResistanceConfig;
  showTopAxis?: boolean;
  showBottomAxis?: boolean;
  showLeftAxis?: boolean;
  showRightAxis?: boolean;
  isAxisTransparent?: boolean;
  pricePerUnit: number;
  autoFitY: boolean;
  customScaleLocked: boolean;
  scaleLockMode: "AUTO_FIT" | "CUSTOM";
}

function normalizeSymbol(symbol: string): string {
  return (symbol || "").trim().toUpperCase();
}

export function hasMeaningfulScriptWork(snap: ScriptWorkspaceSnapshot): boolean {
  if (snap.tieredSeeds && snap.tieredSeeds.length > 0) return true;
  if (snap.customAngles && snap.customAngles.length > 0) return true;
  if (snap.lineDrawings && snap.lineDrawings.length > 0) return true;
  if (snap.measurementScaleMode && snap.measurementScaleMode !== "PRICE_TIME") return true;
  if (snap.transparentOverlay?.enabled) return true;
  if (snap.master360Circle?.enabled) return true;
  if (snap.showSwingVisualizer) return true;
  if (snap.showMechanicalTrend1D) return true;
  if (snap.showMechanicalTrend2D) return true;
  if (snap.showMechanicalTrend3D) return true;
  if (snap.showSwingBalanceLabels) return true;
  if (snap.swingBalanceDisplayMode && snap.swingBalanceDisplayMode !== "COMPACT") return true;
  if (snap.showHarmonicResistance) return true;
  if (isHarmonicResistanceConfigNonDefault(snap.harmonicResistanceConfig)) return true;
  if (
    snap.showTopAxis === false ||
    snap.showBottomAxis === false ||
    snap.showLeftAxis === false ||
    snap.showRightAxis === false ||
    snap.isAxisTransparent === true
  ) {
    return true;
  }
  if (snap.chartMode && snap.chartMode !== "CANDLESTICK") return true;
  if (snap.xAxisTimeMode && snap.xAxisTimeMode !== "CALENDAR_DATES") return true;
  if (snap.customScaleLocked || snap.scaleLockMode !== "AUTO_FIT") return true;
  if (snap.timeframe && snap.timeframe !== "1D") return true;
  if (Object.values(sanitizeImportantDateToggles(snap.importantDateToggles)).some(Boolean)) return true;
  if (sanitizeIsoAnchorDate(snap.circleDegreeAnchorDate)) return true;
  if (
    snap.showMonthlyImportantDays ||
    sanitizeMonthlyLookbackMonths(snap.monthlyImportantLookbackMonths) !== 3 ||
    Object.values(
      sanitizeMonthlyZoneToggles(snap.monthlyZoneToggles, snap.showMonthlyImportantDays, snap.monthlyImportantMode)
    ).some(Boolean)
  ) {
    return true;
  }
  return false;
}

let workspacesCache: Record<string, ScriptWorkspaceSnapshot> | null = null;

function readAllWorkspaces(): Record<string, ScriptWorkspaceSnapshot> {
  if (workspacesCache !== null) {
    return workspacesCache;
  }
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      workspacesCache = {};
      return workspacesCache;
    }
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      workspacesCache = parsed as Record<string, ScriptWorkspaceSnapshot>;
      return workspacesCache;
    }
  } catch {
    // Ignore corrupt storage
  }
  workspacesCache = {};
  return workspacesCache;
}

function writeAllWorkspaces(map: Record<string, ScriptWorkspaceSnapshot>): void {
  workspacesCache = map;
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota / storage errors
  }
}

// Permanent Desktop Disk Mirror for Script Workspaces & Chart Display Mode (D:\GannMarketVault\script_workspaces.json)
let wsHydratedFromDesktop = false;
let wsIsHydrating = false;
let wsWriteInFlight = false;
let wsPendingWrite = false;
const wsDirtySymbols = new Set<string>();
const wsClearedSymbols = new Set<string>();
const wsDirtyChartModeSymbols = new Set<string>();
const wsTouchedOverlaySymbols = new Set<string>();
const wsTouchedMaster360Symbols = new Set<string>();
const wsTouchedScaleSymbols = new Set<string>();
const wsTouchedCustomAnglesSymbols = new Set<string>();
const wsDeletedAngleIdsBySymbol = new Map<string, Set<string>>();
const wsClearedAnglesSymbols = new Set<string>();
const wsTouchedSeedsSymbols = new Set<string>();
const wsTouchedLineDrawingsSymbols = new Set<string>();
const wsTouchedMeasurementScaleSymbols = new Set<string>();
const wsTouchedChartModeSymbols = new Set<string>();
const wsTouchedSwingVisualizerSymbols = new Set<string>();
const wsTouchedMechanicalTrendSymbols = new Set<string>();
const wsTouchedTwoDayMechanicalTrendSymbols = new Set<string>();
const wsTouchedThreeDayMechanicalTrendSymbols = new Set<string>();
const wsTouchedSwingBalanceSymbols = new Set<string>();
const wsTouchedHarmonicResistanceSymbols = new Set<string>();
const wsTouchedAxisRulersSymbols = new Set<string>();
const wsSessionResetSymbols = new Set<string>();

export function markScaleTouchedForSymbol(symbol: string): void {
  const key = normalizeSymbol(symbol);
  if (key && !isExcludedSymbol(key) && !wsHydratedFromDesktop) {
    wsTouchedScaleSymbols.add(key);
  }
}

export function markCustomAnglesTouchedForSymbol(symbol: string): void {
  const key = normalizeSymbol(symbol);
  if (key && !isExcludedSymbol(key) && !wsHydratedFromDesktop) {
    wsTouchedCustomAnglesSymbols.add(key);
  }
}

export function markSeedsTouchedForSymbol(symbol: string): void {
  const key = normalizeSymbol(symbol);
  if (key && !isExcludedSymbol(key) && !wsHydratedFromDesktop) {
    wsTouchedSeedsSymbols.add(key);
  }
}

export function markMeasurementScaleTouchedForSymbol(symbol: string): void {
  const key = normalizeSymbol(symbol);
  if (key && !isExcludedSymbol(key) && !wsHydratedFromDesktop) {
    wsTouchedMeasurementScaleSymbols.add(key);
  }
}

export function markLinesTouchedForSymbol(symbol: string): void {
  const key = normalizeSymbol(symbol);
  if (key && !isExcludedSymbol(key) && !wsHydratedFromDesktop) {
    wsTouchedLineDrawingsSymbols.add(key);
  }
}

export function markChartModeTouchedForSymbol(symbol: string): void {
  const key = normalizeSymbol(symbol);
  if (key && !isExcludedSymbol(key) && !wsHydratedFromDesktop) {
    wsTouchedChartModeSymbols.add(key);
  }
}

export function markSwingVisualizerTouchedForSymbol(symbol: string): void {
  const key = normalizeSymbol(symbol);
  if (key && !isExcludedSymbol(key) && !wsHydratedFromDesktop) {
    wsTouchedSwingVisualizerSymbols.add(key);
  }
}

export function markMechanicalTrendTouchedForSymbol(symbol: string): void {
  const key = normalizeSymbol(symbol);
  if (key && !isExcludedSymbol(key) && !wsHydratedFromDesktop) {
    wsTouchedMechanicalTrendSymbols.add(key);
  }
}

export function markTwoDayMechanicalTrendTouchedForSymbol(symbol: string): void {
  const key = normalizeSymbol(symbol);
  if (key && !isExcludedSymbol(key) && !wsHydratedFromDesktop) {
    wsTouchedTwoDayMechanicalTrendSymbols.add(key);
  }
}

export function markThreeDayMechanicalTrendTouchedForSymbol(symbol: string): void {
  const key = normalizeSymbol(symbol);
  if (key && !isExcludedSymbol(key) && !wsHydratedFromDesktop) {
    wsTouchedThreeDayMechanicalTrendSymbols.add(key);
  }
}

export function markSwingBalanceTouchedForSymbol(symbol: string): void {
  const key = normalizeSymbol(symbol);
  if (key && !isExcludedSymbol(key) && !wsHydratedFromDesktop) {
    wsTouchedSwingBalanceSymbols.add(key);
  }
}

export function markHarmonicResistanceTouchedForSymbol(symbol: string): void {
  const key = normalizeSymbol(symbol);
  if (key && !isExcludedSymbol(key) && !wsHydratedFromDesktop) {
    wsTouchedHarmonicResistanceSymbols.add(key);
  }
}

export function markAxisRulersTouchedForSymbol(symbol: string): void {
  const key = normalizeSymbol(symbol);
  if (key && !isExcludedSymbol(key) && !wsHydratedFromDesktop) {
    wsTouchedAxisRulersSymbols.add(key);
  }
}

export function isWorkspaceResetInSession(symbol: string): boolean {
  const key = normalizeSymbol(symbol);
  return Boolean(key && wsSessionResetSymbols.has(key));
}

export function clearWorkspaceResetFlag(symbol: string): void {
  const key = normalizeSymbol(symbol);
  if (key) wsSessionResetSymbols.delete(key);
}

export function hasWorkspacesHydratedFromDisk(): boolean {
  return wsHydratedFromDesktop;
}
const wsHydrationListeners = new Set<() => void>();
let chartModeBySymbolCache: Record<string, ChartDisplayMode> = {};

function loadChartModeLocalStorage(): void {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") return;
  try {
    const raw = window.localStorage.getItem(CHART_MODE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [sym, mode] of Object.entries(parsed)) {
        const key = normalizeSymbol(sym);
        if (isExcludedSymbol(key)) continue;
        const clean = sanitizeChartMode(mode);
        if (clean !== "CANDLESTICK") {
          chartModeBySymbolCache[key] = clean;
        }
      }
    }
  } catch {
    // Ignore corrupt storage
  }
}

function writeChartModeLocalStorage(): void {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") return;
  try {
    window.localStorage.setItem(CHART_MODE_STORAGE_KEY, JSON.stringify(chartModeBySymbolCache));
  } catch {
    // Ignore quota errors
  }
}

let wsFlushDebounceTimer: number | null = null;
let wsFlushPromise: Promise<void> | null = null;

/**
 * Synchronous workspace snapshot getter for PyWebView native window-closing flush (Beta P1-4).
 */
export function getWorkspacesExportPayload(): {
  bySymbol: Record<string, ScriptWorkspaceSnapshot>;
  chartModeBySymbol: Record<string, ChartDisplayMode>;
} {
  return {
    bySymbol: readAllWorkspaces(),
    chartModeBySymbol: { ...chartModeBySymbolCache },
  };
}

/**
 * Resets in-memory workspace cache & hydration latch and re-hydrates from desktop disk.
 * Called after vault restore so stale pre-restore cache never overwrites restored JSONs (Beta P1-3).
 */
export async function rehydrateWorkspacesFromDesktopDisk(): Promise<void> {
  if (wsFlushDebounceTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(wsFlushDebounceTimer);
    wsFlushDebounceTimer = null;
  }
  workspacesCache = null;
  chartModeBySymbolCache = {};
  wsHydratedFromDesktop = false;
  wsIsHydrating = false;
  wsDirtySymbols.clear();
  wsClearedSymbols.clear();
  wsDirtyChartModeSymbols.clear();
  await hydrateWorkspacesFromDesktopDisk();
}

export function flushWorkspacesNow(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (wsFlushDebounceTimer !== null) {
    window.clearTimeout(wsFlushDebounceTimer);
    wsFlushDebounceTimer = null;
  }
  if (!wsHydratedFromDesktop) {
    if (!wsIsHydrating) {
      void hydrateWorkspacesFromDesktopDisk();
    }
    return Promise.resolve();
  }
  const saver = (window as any)?.pywebview?.api?.save_script_workspaces;
  if (typeof saver !== "function") return Promise.resolve();
  if (wsWriteInFlight) {
    wsPendingWrite = true;
    return wsFlushPromise ?? Promise.resolve();
  }
  wsWriteInFlight = true;
  wsPendingWrite = false;
  const payload = getWorkspacesExportPayload();
  const p = Promise.resolve(saver(payload))
    .catch(() => {
      // Non-fatal in browser/dev mode
    })
    .finally(() => {
      wsWriteInFlight = false;
      wsFlushPromise = null;
      if (wsPendingWrite) {
        void flushWorkspacesNow();
      }
    });
  wsFlushPromise = p;
  return p;
}

function flushWorkspacesToDesktopDisk(): void {
  if (typeof window === "undefined") return;
  if (!wsHydratedFromDesktop) {
    if (!wsIsHydrating) {
      void hydrateWorkspacesFromDesktopDisk();
    }
    return;
  }
  // Short 40ms coalesce window + wsWriteInFlight serializer ensures edits hit disk
  // almost immediately (well before clicking window 'X') without redundant rapid-fire writes.
  if (wsFlushDebounceTimer !== null) {
    window.clearTimeout(wsFlushDebounceTimer);
  }
  wsFlushDebounceTimer = window.setTimeout(() => {
    wsFlushDebounceTimer = null;
    void flushWorkspacesNow();
  }, 40);
}

async function hydrateWorkspacesFromDesktopDisk(): Promise<void> {
  if (wsHydratedFromDesktop || wsIsHydrating || typeof window === "undefined") return;
  const loader = (window as any)?.pywebview?.api?.load_script_workspaces;
  if (typeof loader !== "function") return;
  wsIsHydrating = true;
  try {
    const res = await loader();
    if (res && res.success) {
      const localMap = readAllWorkspaces();
      const mergedWorkspaces: Record<string, ScriptWorkspaceSnapshot> = {};
      if (res.bySymbol && typeof res.bySymbol === "object") {
        for (const [sym, snap] of Object.entries(res.bySymbol)) {
          const key = normalizeSymbol(sym);
          if (isExcludedSymbol(key) || !snap || typeof snap !== "object") continue;
          mergedWorkspaces[key] = {
            ...(snap as ScriptWorkspaceSnapshot),
            symbol: key,
            chartMode: sanitizeChartMode((snap as ScriptWorkspaceSnapshot).chartMode),
            xAxisTimeMode: sanitizeXAxisTimeMode((snap as ScriptWorkspaceSnapshot).xAxisTimeMode),
            importantDateToggles: sanitizeImportantDateToggles((snap as ScriptWorkspaceSnapshot).importantDateToggles),
            transparentOverlay: sanitizeTransparentOverlayConfig((snap as ScriptWorkspaceSnapshot).transparentOverlay),
            master360Circle: sanitizeMaster360CircleConfig((snap as ScriptWorkspaceSnapshot).master360Circle),
            measurementScaleMode: sanitizeMeasurementScaleMode((snap as ScriptWorkspaceSnapshot).measurementScaleMode),
            showTopAxis: (snap as ScriptWorkspaceSnapshot).showTopAxis !== false,
            showBottomAxis: (snap as ScriptWorkspaceSnapshot).showBottomAxis !== false,
            showLeftAxis: (snap as ScriptWorkspaceSnapshot).showLeftAxis !== false,
            showRightAxis: (snap as ScriptWorkspaceSnapshot).showRightAxis !== false,
            isAxisTransparent: (snap as ScriptWorkspaceSnapshot).isAxisTransparent === true,
          };
        }
      }
      for (const clearedSym of wsClearedSymbols) {
        delete mergedWorkspaces[clearedSym];
      }
      for (const dirtySym of wsDirtySymbols) {
        if (wsClearedSymbols.has(dirtySym)) continue;
        if (localMap[dirtySym]) {
          const diskBase = mergedWorkspaces[dirtySym];
          if (diskBase) {
            const loc = localMap[dirtySym];
            const diskToggles = sanitizeImportantDateToggles(diskBase.importantDateToggles);
            const locToggles = sanitizeImportantDateToggles(loc.importantDateToggles);
            const diskZones = sanitizeMonthlyZoneToggles(
              diskBase.monthlyZoneToggles,
              diskBase.showMonthlyImportantDays,
              diskBase.monthlyImportantMode
            );
            const locZones = sanitizeMonthlyZoneToggles(
              loc.monthlyZoneToggles,
              loc.showMonthlyImportantDays,
              loc.monthlyImportantMode
            );
            const mergedZones = {
              CORE_10: diskZones.CORE_10 || locZones.CORE_10,
              FIXED_MONTHLY: diskZones.FIXED_MONTHLY || locZones.FIXED_MONTHLY,
              FULL_12_MONTH: diskZones.FULL_12_MONTH || locZones.FULL_12_MONTH,
            };
            const useLocalScale = Boolean(loc.customScaleLocked || loc.scaleLockMode === "CUSTOM" || wsTouchedScaleSymbols.has(dirtySym));
            mergedWorkspaces[dirtySym] = {
              ...diskBase,
              ...loc,
              chartMode:
                wsTouchedChartModeSymbols.has(dirtySym) ||
                wsDirtyChartModeSymbols.has(dirtySym) ||
                sanitizeChartMode(loc.chartMode) !== "CANDLESTICK"
                  ? sanitizeChartMode(loc.chartMode)
                  : sanitizeChartMode(diskBase.chartMode),
              showSwingVisualizer:
                wsTouchedSwingVisualizerSymbols.has(dirtySym) || Boolean(loc.showSwingVisualizer)
                  ? Boolean(loc.showSwingVisualizer)
                  : Boolean(diskBase.showSwingVisualizer),
              showMechanicalTrend1D:
                wsTouchedMechanicalTrendSymbols.has(dirtySym) || loc.showMechanicalTrend1D === true
                  ? loc.showMechanicalTrend1D === true
                  : diskBase.showMechanicalTrend1D === true,
              showMechanicalTrend2D:
                wsTouchedTwoDayMechanicalTrendSymbols.has(dirtySym) || loc.showMechanicalTrend2D === true
                  ? loc.showMechanicalTrend2D === true
                  : diskBase.showMechanicalTrend2D === true,
              showMechanicalTrend3D:
                wsTouchedThreeDayMechanicalTrendSymbols.has(dirtySym) || loc.showMechanicalTrend3D === true
                  ? loc.showMechanicalTrend3D === true
                  : diskBase.showMechanicalTrend3D === true,
              showSwingBalanceLabels:
                wsTouchedSwingBalanceSymbols.has(dirtySym) || loc.showSwingBalanceLabels === true
                  ? loc.showSwingBalanceLabels === true
                  : diskBase.showSwingBalanceLabels === true,
              swingBalanceDisplayMode:
                wsTouchedSwingBalanceSymbols.has(dirtySym) ||
                sanitizeSwingBalanceDisplayMode(loc.swingBalanceDisplayMode) !== "COMPACT"
                  ? sanitizeSwingBalanceDisplayMode(loc.swingBalanceDisplayMode)
                  : sanitizeSwingBalanceDisplayMode(diskBase.swingBalanceDisplayMode),
              showHarmonicResistance:
                wsTouchedHarmonicResistanceSymbols.has(dirtySym) || loc.showHarmonicResistance === true
                  ? loc.showHarmonicResistance === true
                  : diskBase.showHarmonicResistance === true,
              harmonicResistanceConfig:
                wsTouchedHarmonicResistanceSymbols.has(dirtySym) ||
                isHarmonicResistanceConfigNonDefault(loc.harmonicResistanceConfig)
                  ? sanitizeHarmonicResistanceConfig(loc.harmonicResistanceConfig)
                  : sanitizeHarmonicResistanceConfig(diskBase.harmonicResistanceConfig),
              showTopAxis:
                wsTouchedAxisRulersSymbols.has(dirtySym) || loc.showTopAxis === false
                  ? loc.showTopAxis !== false
                  : diskBase.showTopAxis !== false,
              showBottomAxis:
                wsTouchedAxisRulersSymbols.has(dirtySym) || loc.showBottomAxis === false
                  ? loc.showBottomAxis !== false
                  : diskBase.showBottomAxis !== false,
              showLeftAxis:
                wsTouchedAxisRulersSymbols.has(dirtySym) || loc.showLeftAxis === false
                  ? loc.showLeftAxis !== false
                  : diskBase.showLeftAxis !== false,
              showRightAxis:
                wsTouchedAxisRulersSymbols.has(dirtySym) || loc.showRightAxis === false
                  ? loc.showRightAxis !== false
                  : diskBase.showRightAxis !== false,
              isAxisTransparent:
                wsTouchedAxisRulersSymbols.has(dirtySym) || loc.isAxisTransparent === true
                  ? loc.isAxisTransparent === true
                  : diskBase.isAxisTransparent === true,
              pricePerUnit: useLocalScale
                ? clampPersistedScale(loc.pricePerUnit)
                : clampPersistedScale(diskBase.pricePerUnit),
              autoFitY: useLocalScale ? loc.autoFitY : diskBase.autoFitY,
              measurementScaleMode:
                wsTouchedMeasurementScaleSymbols.has(dirtySym) ||
                sanitizeMeasurementScaleMode(loc.measurementScaleMode) !== "PRICE_TIME"
                  ? sanitizeMeasurementScaleMode(loc.measurementScaleMode)
                  : sanitizeMeasurementScaleMode(diskBase.measurementScaleMode),
              customScaleLocked: useLocalScale ? loc.customScaleLocked : diskBase.customScaleLocked,
              scaleLockMode: useLocalScale ? loc.scaleLockMode : diskBase.scaleLockMode,
              customAngles: (() => {
                const diskAngles = sanitizeCustomAnglesList(diskBase.customAngles);
                const locAngles = sanitizeCustomAnglesList(loc.customAngles);
                if (wsClearedAnglesSymbols.has(dirtySym)) return [];
                if (wsTouchedCustomAnglesSymbols.has(dirtySym)) {
                  const localIds = new Set(locAngles.map((a) => a.id));
                  const deletedIds = wsDeletedAngleIdsBySymbol.get(dirtySym);
                  const diskRemainder = diskAngles.filter(
                    (a) => !localIds.has(a.id) && (!deletedIds || !deletedIds.has(a.id))
                  );
                  return [...diskRemainder, ...locAngles];
                }
                return locAngles.length ? locAngles : diskAngles;
              })(),
              tieredSeeds: wsTouchedSeedsSymbols.has(dirtySym)
                ? loc.tieredSeeds || []
                : loc.tieredSeeds?.length
                ? loc.tieredSeeds
                : diskBase.tieredSeeds || [],
              lineDrawings: wsTouchedLineDrawingsSymbols.has(dirtySym)
                ? sanitizeLineDrawingsList(loc.lineDrawings)
                : loc.lineDrawings?.length
                ? sanitizeLineDrawingsList(loc.lineDrawings)
                : sanitizeLineDrawingsList(diskBase.lineDrawings),
              transparentOverlay:
                loc.transparentOverlay?.enabled || wsTouchedOverlaySymbols.has(dirtySym)
                  ? sanitizeTransparentOverlayConfig(loc.transparentOverlay)
                  : sanitizeTransparentOverlayConfig(diskBase.transparentOverlay),
              master360Circle:
                loc.master360Circle?.enabled || wsTouchedMaster360Symbols.has(dirtySym)
                  ? sanitizeMaster360CircleConfig(loc.master360Circle)
                  : sanitizeMaster360CircleConfig(diskBase.master360Circle),
              circleDegreeAnchorDate:
                sanitizeIsoAnchorDate(loc.circleDegreeAnchorDate) ??
                sanitizeIsoAnchorDate(diskBase.circleDegreeAnchorDate),
              importantDateToggles: {
                SEASONAL: diskToggles.SEASONAL || locToggles.SEASONAL,
                ANNIVERSARY: diskToggles.ANNIVERSARY || locToggles.ANNIVERSARY,
                LONG_DURATION: diskToggles.LONG_DURATION || locToggles.LONG_DURATION,
              },
              monthlyZoneToggles: mergedZones,
              showMonthlyImportantDays: Object.values(mergedZones).some(Boolean),
              monthlyImportantLookbackMonths:
                sanitizeMonthlyLookbackMonths(loc.monthlyImportantLookbackMonths) !== 3
                  ? sanitizeMonthlyLookbackMonths(loc.monthlyImportantLookbackMonths)
                  : sanitizeMonthlyLookbackMonths(diskBase.monthlyImportantLookbackMonths),
            };
          } else {
            mergedWorkspaces[dirtySym] = localMap[dirtySym];
          }
        }
      }
      writeAllWorkspaces(mergedWorkspaces);

      const mergedModes: Record<string, ChartDisplayMode> = {};
      if (res.chartModeBySymbol && typeof res.chartModeBySymbol === "object") {
        for (const [sym, mode] of Object.entries(res.chartModeBySymbol)) {
          const key = normalizeSymbol(sym);
          if (isExcludedSymbol(key)) continue;
          const clean = sanitizeChartMode(mode);
          if (clean !== "CANDLESTICK") {
            mergedModes[key] = clean;
          }
        }
      }
      for (const dirtySym of wsDirtyChartModeSymbols) {
        const localMode = chartModeBySymbolCache[dirtySym];
        if (localMode && localMode !== "CANDLESTICK") {
          mergedModes[dirtySym] = localMode;
        } else {
          delete mergedModes[dirtySym];
        }
      }
      chartModeBySymbolCache = mergedModes;
      writeChartModeLocalStorage();

      const hadDirty = wsDirtySymbols.size > 0 || wsClearedSymbols.size > 0 || wsDirtyChartModeSymbols.size > 0;
      wsDirtySymbols.clear();
      wsClearedSymbols.clear();
      wsDirtyChartModeSymbols.clear();
      wsTouchedOverlaySymbols.clear();
      wsTouchedMaster360Symbols.clear();
      wsTouchedScaleSymbols.clear();
      wsTouchedCustomAnglesSymbols.clear();
      wsDeletedAngleIdsBySymbol.clear();
      wsClearedAnglesSymbols.clear();
      wsTouchedSeedsSymbols.clear();
      wsTouchedLineDrawingsSymbols.clear();
      wsTouchedMeasurementScaleSymbols.clear();
      wsTouchedChartModeSymbols.clear();
      wsTouchedSwingVisualizerSymbols.clear();
      wsTouchedMechanicalTrendSymbols.clear();
      wsTouchedTwoDayMechanicalTrendSymbols.clear();
      wsTouchedThreeDayMechanicalTrendSymbols.clear();
      wsTouchedSwingBalanceSymbols.clear();
      wsTouchedHarmonicResistanceSymbols.clear();
      wsTouchedAxisRulersSymbols.clear();
      wsHydratedFromDesktop = true;
      if (hadDirty) {
        flushWorkspacesToDesktopDisk();
      }
      wsHydrationListeners.forEach((cb) => {
        try {
          cb();
        } catch {
          // Ignore listener errors
        }
      });
    }
  } catch {
    // Non-fatal in browser/dev mode
  } finally {
    wsIsHydrating = false;
  }
}

if (typeof window !== "undefined") {
  loadChartModeLocalStorage();
  const tryHydrate = () => {
    void hydrateWorkspacesFromDesktopDisk();
  };
  window.addEventListener("pywebviewready", tryHydrate, { once: true });
  setTimeout(tryHydrate, 300);
  setTimeout(tryHydrate, 1200);
}

export function onWorkspacesHydrated(cb: () => void): () => void {
  wsHydrationListeners.add(cb);
  if (wsHydratedFromDesktop) {
    try {
      cb();
    } catch {
      // Ignore
    }
  }
  return () => {
    wsHydrationListeners.delete(cb);
  };
}

export function getChartModeForSymbol(symbol: string): ChartDisplayMode {
  const key = normalizeSymbol(symbol);
  if (isExcludedSymbol(key)) return "CANDLESTICK";
  return chartModeBySymbolCache[key] || "CANDLESTICK";
}

export function saveChartModeForSymbol(symbol: string, mode: ChartDisplayMode, skipFlush = false): void {
  const key = normalizeSymbol(symbol);
  if (isExcludedSymbol(key)) return;
  const clean = sanitizeChartMode(mode);
  if (clean === "CANDLESTICK") {
    delete chartModeBySymbolCache[key];
  } else {
    chartModeBySymbolCache[key] = clean;
  }
  if (!wsHydratedFromDesktop) {
    wsDirtyChartModeSymbols.add(key);
    wsTouchedChartModeSymbols.add(key);
  }
  // Keep bySymbol[key].chartMode synchronized so reverting to CANDLESTICK persists cleanly (P0-2)
  const all = readAllWorkspaces();
  if (all[key]) {
    const updated: ScriptWorkspaceSnapshot = { ...all[key], chartMode: clean };
    if (!hasMeaningfulScriptWork(updated) && wsHydratedFromDesktop) {
      delete all[key];
    } else {
      all[key] = updated;
      if (!wsHydratedFromDesktop) {
        wsDirtySymbols.add(key);
      }
    }
    writeAllWorkspaces(all);
  }
  writeChartModeLocalStorage();
  if (!skipFlush) {
    flushWorkspacesToDesktopDisk();
  }
}

export function saveScriptWorkspace(symbol: string, snap: ScriptWorkspaceSnapshot): void {
  const key = normalizeSymbol(symbol);
  if (isExcludedSymbol(key)) return;

  const all = readAllWorkspaces();
  const cleanTiered = sanitizeTieredSeedsList(snap.tieredSeeds);
  const cleanLines = sanitizeLineDrawingsList(snap.lineDrawings);
  const cleanScaleMode = sanitizeMeasurementScaleMode(snap.measurementScaleMode);
  const cleanChartMode = sanitizeChartMode(snap.chartMode);
  // Guard unhydrated disk bridges so cold-start workspace toggles never wipe saved disk seeds/lines/chartMode (P0-3)
  if (SeedDiskBridge.hasHydrated() || cleanTiered.length > 0) {
    SeedDiskBridge.saveSeedsForSymbol(key, cleanTiered);
  }
  if (LineDiskBridge.hasHydrated() || cleanLines.length > 0) {
    LineDiskBridge.saveLinesForSymbol(key, cleanLines);
  }
  if (LineDiskBridge.hasHydrated() || cleanScaleMode !== "PRICE_TIME") {
    LineDiskBridge.saveMeasurementScaleForSymbol(key, cleanScaleMode);
  }
  if (wsHydratedFromDesktop || cleanChartMode !== "CANDLESTICK" || wsDirtyChartModeSymbols.has(key)) {
    saveChartModeForSymbol(key, cleanChartMode, true);
  }
  const isLocked =
    Boolean(snap.customScaleLocked) || snap.scaleLockMode === "CUSTOM" || snap.autoFitY === false;
  const cleanMonthlyZones = sanitizeMonthlyZoneToggles(
    snap.monthlyZoneToggles,
    snap.showMonthlyImportantDays,
    snap.monthlyImportantMode
  );
  const { shortTermRanges: _legacySt, customPinnedDates: _legacyCp, ...cleanBaseSnap } = snap as ScriptWorkspaceSnapshot & {
    shortTermRanges?: unknown;
    customPinnedDates?: unknown;
  };
  void _legacySt;
  void _legacyCp;
  const sanitizedSnap: ScriptWorkspaceSnapshot = {
    ...cleanBaseSnap,
    symbol: key,
    savedAt: Date.now(),
    chartMode: cleanChartMode,
    xAxisTimeMode: sanitizeXAxisTimeMode(snap.xAxisTimeMode),
    pricePerUnit: clampPersistedScale(snap.pricePerUnit),
    autoFitY: !isLocked,
    customScaleLocked: isLocked,
    scaleLockMode: isLocked ? "CUSTOM" : "AUTO_FIT",
    tieredSeeds: cleanTiered,
    customAngles: sanitizeCustomAnglesList(snap?.customAngles),
    lineDrawings: cleanLines,
    measurementScaleMode: sanitizeMeasurementScaleMode(snap.measurementScaleMode),
    transparentOverlay: sanitizeTransparentOverlayConfig(snap.transparentOverlay),
    master360Circle: sanitizeMaster360CircleConfig(snap.master360Circle),
    importantDateToggles: sanitizeImportantDateToggles(snap.importantDateToggles),
    circleDegreeAnchorDate: sanitizeIsoAnchorDate(snap.circleDegreeAnchorDate),
    monthlyZoneToggles: cleanMonthlyZones,
    showMonthlyImportantDays: Object.values(cleanMonthlyZones).some(Boolean),
    monthlyImportantLookbackMonths: sanitizeMonthlyLookbackMonths(snap.monthlyImportantLookbackMonths),
    monthlyImportantMode: sanitizeMonthlyImportantMode(snap.monthlyImportantMode),
    showTopAxis: snap.showTopAxis !== false,
    showBottomAxis: snap.showBottomAxis !== false,
    showLeftAxis: snap.showLeftAxis !== false,
    showRightAxis: snap.showRightAxis !== false,
    isAxisTransparent: snap.isAxisTransparent === true,
    lowestSeed: snap.lowestSeed,
    highestSeed: snap.highestSeed,
    customSeeds: snap.customSeeds || [],
  };
  const prevLocalAngles = sanitizeCustomAnglesList(all[key]?.customAngles);
  if (!wsHydratedFromDesktop && wsTouchedCustomAnglesSymbols.has(key)) {
    const nextAngleIds = new Set(sanitizedSnap.customAngles.map((a) => a.id));
    if (prevLocalAngles.length > 0) {
      let delSet = wsDeletedAngleIdsBySymbol.get(key);
      for (const prev of prevLocalAngles) {
        if (!nextAngleIds.has(prev.id)) {
          if (!delSet) {
            delSet = new Set<string>();
            wsDeletedAngleIdsBySymbol.set(key, delSet);
          }
          delSet.add(prev.id);
        }
      }
      if (delSet) {
        for (const id of nextAngleIds) delSet.delete(id);
      }
    }
    if (sanitizedSnap.customAngles.length > 0) {
      wsClearedAnglesSymbols.delete(key);
    } else if (prevLocalAngles.length > 0) {
      wsClearedAnglesSymbols.add(key);
    }
  }
  const meaningful = hasMeaningfulScriptWork(sanitizedSnap);
  if (meaningful) {
    wsSessionResetSymbols.delete(key);
    if (!wsHydratedFromDesktop && all[key]?.transparentOverlay?.enabled !== sanitizedSnap.transparentOverlay.enabled) {
      wsTouchedOverlaySymbols.add(key);
    }
    if (!wsHydratedFromDesktop && all[key]?.master360Circle?.enabled !== sanitizedSnap.master360Circle?.enabled) {
      wsTouchedMaster360Symbols.add(key);
    }
    all[key] = sanitizedSnap;
    wsClearedSymbols.delete(key);
    if (!wsHydratedFromDesktop) {
      wsDirtySymbols.add(key);
    }
    writeAllWorkspaces(all);
    flushWorkspacesToDesktopDisk();
  } else if (wsHydratedFromDesktop) {
    // Untouched script after hydration: never store an empty snapshot so it stays a pristine pure bar graph
    delete all[key];
    writeAllWorkspaces(all);
    flushWorkspacesToDesktopDisk();
  } else if (
    all[key] ||
    wsTouchedScaleSymbols.has(key) ||
    wsTouchedCustomAnglesSymbols.has(key) ||
    wsTouchedSwingVisualizerSymbols.has(key) ||
    wsTouchedMechanicalTrendSymbols.has(key) ||
    wsTouchedTwoDayMechanicalTrendSymbols.has(key) ||
    wsTouchedThreeDayMechanicalTrendSymbols.has(key) ||
    wsTouchedSwingBalanceSymbols.has(key) ||
    wsTouchedHarmonicResistanceSymbols.has(key) ||
    wsTouchedAxisRulersSymbols.has(key)
  ) {
    // Reserve wsClearedSymbols strictly for explicit clearScriptWorkspace so pre-hydration toggles never wipe unseen disk work (P0-4)
    all[key] = sanitizedSnap;
    wsDirtySymbols.add(key);
    writeAllWorkspaces(all);
  }
}

export function loadScriptWorkspace(symbol: string): ScriptWorkspaceSnapshot | null {
  const key = normalizeSymbol(symbol);
  if (isExcludedSymbol(key)) return null;

  const all = readAllWorkspaces();
  const snap = all[key];
  const diskSeeds = SeedDiskBridge.getSeedsForSymbol(key);
  const diskLines = LineDiskBridge.getLinesForSymbol(key);
  const diskScaleMode = LineDiskBridge.getMeasurementScaleForSymbol(key);
  const diskChartMode = getChartModeForSymbol(key);
  if (
    !snap &&
    diskSeeds.length === 0 &&
    diskLines.length === 0 &&
    diskScaleMode === "PRICE_TIME" &&
    diskChartMode === "CANDLESTICK"
  ) {
    return null;
  }

  const cleanTiered = SeedDiskBridge.hasHydrated()
    ? diskSeeds
    : diskSeeds.length > 0
    ? diskSeeds
    : sanitizeTieredSeedsList(snap?.tieredSeeds);
  const cleanLines = LineDiskBridge.hasHydrated()
    ? diskLines
    : diskLines.length > 0
    ? diskLines
    : sanitizeLineDrawingsList(snap?.lineDrawings);
  const cleanScaleMode = LineDiskBridge.hasHydrated()
    ? diskScaleMode
    : diskScaleMode !== "PRICE_TIME"
    ? diskScaleMode
    : sanitizeMeasurementScaleMode(snap?.measurementScaleMode);
  const cleanChartMode: ChartDisplayMode = wsHydratedFromDesktop
    ? diskChartMode
    : diskChartMode !== "CANDLESTICK"
    ? diskChartMode
    : sanitizeChartMode(snap?.chartMode);
  const derivedAnchors = deriveLegacyAnchorsFromTieredSeeds(cleanTiered);
  const rawLockMode = (snap as { scaleLockMode?: string } | null)?.scaleLockMode;
  const isLocked =
    rawLockMode === "VIBRATION_LOCKED" ||
    rawLockMode === "CUSTOM" ||
    Boolean(snap?.customScaleLocked) ||
    snap?.autoFitY === false;
  const migratedScaleLockMode: "AUTO_FIT" | "CUSTOM" = isLocked ? "CUSTOM" : "AUTO_FIT";
  const migratedCustomScaleLocked = isLocked;
  const migratedAutoFitY = !isLocked;
  const safePricePerUnit = clampPersistedScale(snap?.pricePerUnit);

  const sanitized: ScriptWorkspaceSnapshot = {
    ...(snap || {
      symbol: key,
      savedAt: Date.now(),
      timeframe: "1D",
      lowestSeed: null,
      highestSeed: null,
      customSeeds: [],
      customAngles: [],
      lineDrawings: [],
      transparentOverlay: { ...DEFAULT_TRANSPARENT_OVERLAY_CONFIG, enabled: false },
      master360Circle: { ...DEFAULT_MASTER_360_CIRCLE_CONFIG, enabled: false },
      importantDateToggles: {
        SEASONAL: false,
        ANNIVERSARY: false,
        LONG_DURATION: false,
      },
      showSwingVisualizer: false,
      showMechanicalTrend1D: false,
      showMechanicalTrend2D: false,
      showMechanicalTrend3D: false,
      showSwingBalanceLabels: false,
      swingBalanceDisplayMode: "COMPACT",
      showHarmonicResistance: false,
      harmonicResistanceConfig: { ...DEFAULT_HARMONIC_RESISTANCE_CONFIG },
      showTopAxis: true,
      showBottomAxis: true,
      showLeftAxis: true,
      showRightAxis: true,
      isAxisTransparent: false,
      pricePerUnit: 25,
      autoFitY: true,
      customScaleLocked: false,
      scaleLockMode: "AUTO_FIT",
    }),
    chartMode: cleanChartMode,
    showMechanicalTrend1D: snap?.showMechanicalTrend1D === true,
    showMechanicalTrend2D: snap?.showMechanicalTrend2D === true,
    showMechanicalTrend3D: snap?.showMechanicalTrend3D === true,
    showSwingBalanceLabels: snap?.showSwingBalanceLabels === true,
    swingBalanceDisplayMode: sanitizeSwingBalanceDisplayMode(snap?.swingBalanceDisplayMode),
    showHarmonicResistance: snap?.showHarmonicResistance === true,
    harmonicResistanceConfig: sanitizeHarmonicResistanceConfig(snap?.harmonicResistanceConfig),
    showTopAxis: snap?.showTopAxis !== false,
    showBottomAxis: snap?.showBottomAxis !== false,
    showLeftAxis: snap?.showLeftAxis !== false,
    showRightAxis: snap?.showRightAxis !== false,
    isAxisTransparent: snap?.isAxisTransparent === true,
    xAxisTimeMode: sanitizeXAxisTimeMode(snap?.xAxisTimeMode),
    pricePerUnit: safePricePerUnit,
    autoFitY: migratedAutoFitY,
    customScaleLocked: migratedCustomScaleLocked,
    scaleLockMode: migratedScaleLockMode,
    tieredSeeds: cleanTiered,
    customAngles: sanitizeCustomAnglesList(snap?.customAngles),
    lineDrawings: cleanLines,
    measurementScaleMode: cleanScaleMode,
    transparentOverlay: sanitizeTransparentOverlayConfig(snap?.transparentOverlay),
    master360Circle: sanitizeMaster360CircleConfig(snap?.master360Circle),
    importantDateToggles: sanitizeImportantDateToggles(snap?.importantDateToggles),
    circleDegreeAnchorDate: sanitizeIsoAnchorDate(snap?.circleDegreeAnchorDate),
    showMonthlyImportantDays: Object.values(
      sanitizeMonthlyZoneToggles(snap?.monthlyZoneToggles, snap?.showMonthlyImportantDays, snap?.monthlyImportantMode)
    ).some(Boolean),
    monthlyImportantLookbackMonths: sanitizeMonthlyLookbackMonths(snap?.monthlyImportantLookbackMonths),
    monthlyImportantMode: sanitizeMonthlyImportantMode(snap?.monthlyImportantMode),
    monthlyZoneToggles: sanitizeMonthlyZoneToggles(
      snap?.monthlyZoneToggles,
      snap?.showMonthlyImportantDays,
      snap?.monthlyImportantMode
    ),
    lowestSeed: derivedAnchors.lowestSeed,
    highestSeed: derivedAnchors.highestSeed,
    customSeeds: derivedAnchors.customSeeds,
  };
  if (!hasMeaningfulScriptWork(sanitized)) return null;
  return sanitized;
}

/**
 * Deletes ONLY the saved workspace snapshot (including permanent disk seeds)
 * for a single script, leaving all other instruments completely untouched.
 */
export function clearScriptWorkspace(symbol: string): void {
  const key = normalizeSymbol(symbol);
  if (!key) return;
  SeedDiskBridge.saveSeedsForSymbol(key, []);
  LineDiskBridge.saveLinesForSymbol(key, []);
  LineDiskBridge.saveMeasurementScaleForSymbol(key, "PRICE_TIME");
  TimeByDegreesDiskBridge.clearConfigForSymbol(key);
  // Coalesce chartMode + bySymbol reset into a single atomic disk flush (P2-7)
  delete chartModeBySymbolCache[key];
  const all = readAllWorkspaces();
  delete all[key];
  wsSessionResetSymbols.add(key);
  if (!wsHydratedFromDesktop) {
    wsDirtyChartModeSymbols.add(key);
    wsTouchedChartModeSymbols.add(key);
    wsTouchedSwingVisualizerSymbols.add(key);
    wsTouchedMechanicalTrendSymbols.add(key);
    wsTouchedTwoDayMechanicalTrendSymbols.add(key);
    wsTouchedThreeDayMechanicalTrendSymbols.add(key);
    wsTouchedSwingBalanceSymbols.add(key);
    wsTouchedHarmonicResistanceSymbols.add(key);
    wsTouchedAxisRulersSymbols.add(key);
    wsClearedSymbols.add(key);
    wsDirtySymbols.delete(key);
  }
  writeChartModeLocalStorage();
  writeAllWorkspaces(all);
  flushWorkspacesToDesktopDisk();
}
