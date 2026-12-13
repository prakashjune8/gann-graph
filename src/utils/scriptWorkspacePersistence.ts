import { ManualSeedPoint, CustomSeedPoint } from "../types/gann";
import { CustomGannAngle } from "../modules/custom-angles";
import {
  ImportantDateCategory,
  ShortTermRangeId,
  CustomPinnedDate,
} from "../modules/time-cycles";
import { TransparentOverlayConfig } from "../modules/transparent-overlay";
import { Master360CircleConfig } from "../modules/master-360-circle";
import {
  IndependentLineDrawing,
  LineDiskBridge,
  MeasurementScaleMode,
  sanitizeLineDrawingsList,
  sanitizeMeasurementScaleMode,
} from "../modules/line-tools";
import {
  TieredSeed,
  SeedDiskBridge,
  BULLION_BLOCKLIST_RE,
  sanitizeTieredSeedsList,
  deriveLegacyAnchorsFromTieredSeeds,
} from "../modules/manual-seeds";
import { isBullionOrExcluded } from "./indianInstrumentFilter";

function clampPersistedScale(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 25;
  return Math.min(10000, Math.max(0.01, Math.round(num * 10000) / 10000));
}

function isExcludedSymbol(symbol: string): boolean {
  return !symbol || BULLION_BLOCKLIST_RE.test(symbol) || isBullionOrExcluded(symbol);
}

const STORAGE_KEY = "gann_script_workspaces_v1";

export interface ScriptWorkspaceSnapshot {
  symbol: string;
  savedAt: number;
  timeframe: string;
  lowestSeed: ManualSeedPoint | null;
  highestSeed: ManualSeedPoint | null;
  customSeeds: CustomSeedPoint[];
  tieredSeeds?: TieredSeed[];
  customAngles: CustomGannAngle[];
  customPinnedDates: CustomPinnedDate[];
  lineDrawings?: IndependentLineDrawing[];
  measurementScaleMode?: MeasurementScaleMode;
  transparentOverlay: TransparentOverlayConfig;
  master360Circle?: Master360CircleConfig;
  importantDateToggles: Record<ImportantDateCategory, boolean>;
  shortTermRanges: Record<ShortTermRangeId, boolean>;
  showPatterns: boolean;
  showVolumeBars: boolean;
  showGannRay: boolean;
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
  if (snap.customPinnedDates && snap.customPinnedDates.length > 0) return true;
  if (snap.lineDrawings && snap.lineDrawings.length > 0) return true;
  if (snap.measurementScaleMode && snap.measurementScaleMode !== "PRICE_TIME") return true;
  if (snap.transparentOverlay?.enabled) return true;
  if (snap.master360Circle?.enabled) return true;
  if (snap.showPatterns || snap.showVolumeBars || snap.showGannRay) return true;
  if (snap.customScaleLocked || snap.scaleLockMode !== "AUTO_FIT") return true;
  if (snap.timeframe && snap.timeframe !== "1D") return true;
  if (Object.values(snap.importantDateToggles || {}).some(Boolean)) return true;
  if (Object.values(snap.shortTermRanges || {}).some(Boolean)) return true;
  return false;
}

function readAllWorkspaces(): Record<string, ScriptWorkspaceSnapshot> {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return parsed as Record<string, ScriptWorkspaceSnapshot>;
    }
  } catch {
    // Ignore corrupt storage
  }
  return {};
}

function writeAllWorkspaces(map: Record<string, ScriptWorkspaceSnapshot>): void {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota / storage errors
  }
}

export function saveScriptWorkspace(symbol: string, snap: ScriptWorkspaceSnapshot): void {
  const key = normalizeSymbol(symbol);
  if (isExcludedSymbol(key)) return;

  const all = readAllWorkspaces();
  const cleanTiered = sanitizeTieredSeedsList(snap.tieredSeeds);
  const cleanLines = sanitizeLineDrawingsList(snap.lineDrawings);
  const cleanScaleMode = sanitizeMeasurementScaleMode(snap.measurementScaleMode);
  SeedDiskBridge.saveSeedsForSymbol(key, cleanTiered);
  LineDiskBridge.saveLinesForSymbol(key, cleanLines);
  LineDiskBridge.saveMeasurementScaleForSymbol(key, cleanScaleMode);
  const isLocked =
    Boolean(snap.customScaleLocked) || snap.scaleLockMode === "CUSTOM" || snap.autoFitY === false;
  const sanitizedSnap: ScriptWorkspaceSnapshot = {
    ...snap,
    symbol: key,
    savedAt: Date.now(),
    pricePerUnit: clampPersistedScale(snap.pricePerUnit),
    autoFitY: !isLocked,
    customScaleLocked: isLocked,
    scaleLockMode: isLocked ? "CUSTOM" : "AUTO_FIT",
    tieredSeeds: cleanTiered,
    lineDrawings: cleanLines,
    measurementScaleMode: sanitizeMeasurementScaleMode(snap.measurementScaleMode),
    lowestSeed: snap.lowestSeed,
    highestSeed: snap.highestSeed,
    customSeeds: snap.customSeeds || [],
  };
  if (hasMeaningfulScriptWork(sanitizedSnap)) {
    all[key] = sanitizedSnap;
  } else {
    // Untouched script: never store an empty snapshot so it stays a pristine pure bar graph
    delete all[key];
  }
  writeAllWorkspaces(all);
}

export function loadScriptWorkspace(symbol: string): ScriptWorkspaceSnapshot | null {
  const key = normalizeSymbol(symbol);
  if (isExcludedSymbol(key)) return null;

  const all = readAllWorkspaces();
  const snap = all[key];
  const diskSeeds = SeedDiskBridge.getSeedsForSymbol(key);
  const diskLines = LineDiskBridge.getLinesForSymbol(key);
  const diskScaleMode = LineDiskBridge.getMeasurementScaleForSymbol(key);
  if (!snap && diskSeeds.length === 0 && diskLines.length === 0 && diskScaleMode === "PRICE_TIME") return null;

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
      customPinnedDates: [],
      lineDrawings: [],
      transparentOverlay: {
        enabled: false,
        mode: "GENERAL",
        generalType: "SQ90",
        permanentSize: 12,
        opacity: 0.35,
        priceMultiplier: 1,
        timeRepeat: 1,
        priceRepeat: 1,
        showSixteenths: false,
        circleSqrtLevels: true,
        anchorMode: "AUTO_SEED",
      },
      importantDateToggles: {
        SHORT_TERM: false,
        SEASONAL: false,
        INTERMEDIATE_SEASONAL: false,
        ANNIVERSARY: false,
        LONG_DURATION: false,
        CUSTOM_PINNED: false,
      },
      shortTermRanges: { D7_14: false, D21_28: false, D28_34: false },
      showPatterns: false,
      showVolumeBars: false,
      showGannRay: false,
      pricePerUnit: 25,
      autoFitY: true,
      customScaleLocked: false,
      scaleLockMode: "AUTO_FIT",
    }),
    pricePerUnit: safePricePerUnit,
    autoFitY: migratedAutoFitY,
    customScaleLocked: migratedCustomScaleLocked,
    scaleLockMode: migratedScaleLockMode,
    tieredSeeds: cleanTiered,
    lineDrawings: cleanLines,
    measurementScaleMode: cleanScaleMode,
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
  const all = readAllWorkspaces();
  if (key in all) {
    delete all[key];
    writeAllWorkspaces(all);
  }
}
