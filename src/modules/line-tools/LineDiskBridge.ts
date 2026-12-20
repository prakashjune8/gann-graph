import { IndependentLineDrawing, sanitizeLineDrawingsList } from "./LineToolsEngine";
import { MeasurementScaleMode, sanitizeMeasurementScaleMode } from "./CoordinateReadoutFormatter";
import { isPermittedIndianInstrument } from "../../utils/indianInstrumentFilter";

const LOCAL_LINES_BY_SYMBOL_KEY = "gann_line_drawings_by_symbol_v1";
const LOCAL_SCALE_MODE_BY_SYMBOL_KEY = "gann_measurement_scale_by_symbol_v1";

type HydrationCallback = (bySymbol: Record<string, IndependentLineDrawing[]>) => void;

/**
 * Permanent Disk + localStorage Mirror for Independent Line Drawings.
 * - Gates all desktop disk writes until hydration completes (zero pre-hydration multi-symbol clobber).
 * - Coalesces/serializes concurrent writes so PyWebView worker threads never race.
 * - Persists to D:\GannMarketVault\line_drawings.json (or %LOCALAPPDATA%\GannDraftingDesk) via desktop_app.py.
 * - Enforces strict Indian market & bullion exclusion.
 */
class LineDiskBridgeClass {
  private bySymbol: Record<string, IndependentLineDrawing[]> = {};
  private measurementScaleBySymbol: Record<string, MeasurementScaleMode> = {};
  private hasHydratedFromDesktop = false;
  private isHydrating = false;
  private dirtySymbols = new Set<string>();
  private clearedSymbols = new Set<string>();
  private deletedIdsBySymbol = new Map<string, Set<string>>();
  private dirtyScaleSymbols = new Set<string>();
  private hydrationListeners = new Set<HydrationCallback>();
  private writeInFlight = false;
  private pendingWrite = false;
  private fallbackTimers: ReturnType<typeof setTimeout>[] = [];
  private readyHandler: (() => void) | null = null;

  constructor() {
    this.loadFromLocalStorage();
    this.setupDesktopHydration();
  }

  private normalizeSymbol(symbol: string): string {
    return (symbol || "").trim().toUpperCase();
  }

  private loadFromLocalStorage(): void {
    if (typeof window === "undefined" || typeof window.localStorage === "undefined") return;
    try {
      const raw = window.localStorage.getItem(LOCAL_LINES_BY_SYMBOL_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          for (const [sym, list] of Object.entries(parsed)) {
            if (!isPermittedIndianInstrument(sym)) continue;
            const clean = sanitizeLineDrawingsList(list);
            if (clean.length > 0) {
              this.bySymbol[this.normalizeSymbol(sym)] = clean;
            }
          }
        }
      }
      const rawScale = window.localStorage.getItem(LOCAL_SCALE_MODE_BY_SYMBOL_KEY);
      if (rawScale) {
        const parsedScale = JSON.parse(rawScale);
        if (parsedScale && typeof parsedScale === "object" && !Array.isArray(parsedScale)) {
          for (const [sym, mode] of Object.entries(parsedScale)) {
            if (!isPermittedIndianInstrument(sym)) continue;
            const cleanMode = sanitizeMeasurementScaleMode(mode);
            if (cleanMode !== "PRICE_TIME") {
              this.measurementScaleBySymbol[this.normalizeSymbol(sym)] = cleanMode;
            }
          }
        }
      }
    } catch {
      // Ignore corrupt storage
    }
  }

  private writeLocalStorage(): void {
    if (typeof window === "undefined" || typeof window.localStorage === "undefined") return;
    try {
      window.localStorage.setItem(LOCAL_LINES_BY_SYMBOL_KEY, JSON.stringify(this.bySymbol));
      window.localStorage.setItem(
        LOCAL_SCALE_MODE_BY_SYMBOL_KEY,
        JSON.stringify(this.measurementScaleBySymbol)
      );
    } catch {
      // Ignore quota errors
    }
  }

  private cleanupHydrationHooks(): void {
    if (typeof window !== "undefined" && this.readyHandler) {
      window.removeEventListener("pywebviewready", this.readyHandler);
      this.readyHandler = null;
    }
    for (const t of this.fallbackTimers) {
      clearTimeout(t);
    }
    this.fallbackTimers = [];
  }

  private flushDesktopDiskSerialized(): void {
    if (typeof window === "undefined") return;
    if (!this.hasHydratedFromDesktop) {
      // Lazy retry if pywebview API became available after initial fallback timers (P1-6)
      if (typeof (window as any)?.pywebview?.api?.load_line_drawings === "function") {
        void this.hydrateFromDesktopDisk();
      }
      return;
    }
    const saver = (window as any)?.pywebview?.api?.save_line_drawings;
    if (typeof saver !== "function") return;

    if (this.writeInFlight) {
      this.pendingWrite = true;
      return;
    }

    this.writeInFlight = true;
    this.pendingWrite = false;

    const payload = {
      bySymbol: { ...this.bySymbol },
      measurementScaleBySymbol: { ...this.measurementScaleBySymbol },
    };
    void saver(payload)
      .catch(() => {
        // Non-fatal in browser/dev mode
      })
      .finally(() => {
        this.writeInFlight = false;
        if (this.pendingWrite) {
          this.flushDesktopDiskSerialized();
        }
      });
  }

  private async hydrateFromDesktopDisk(): Promise<void> {
    if (this.hasHydratedFromDesktop || this.isHydrating || typeof window === "undefined") return;
    const loader = (window as any)?.pywebview?.api?.load_line_drawings;
    if (typeof loader !== "function") return;

    this.isHydrating = true;
    try {
      const res = await loader();
      if (res && res.success) {
        // Both primary and .bak corrupt: keep the localStorage mirror authoritative and re-seed disk from it (P2-6)
        const diskUnrecoverable = res.corruptRecoveryFailed === true;
        if (diskUnrecoverable) {
          for (const k of Object.keys(this.bySymbol)) this.dirtySymbols.add(k);
          for (const k of Object.keys(this.measurementScaleBySymbol)) this.dirtyScaleSymbols.add(k);
        }
        if (!diskUnrecoverable && res.bySymbol && typeof res.bySymbol === "object") {
          const merged: Record<string, IndependentLineDrawing[]> = {};
          for (const [sym, list] of Object.entries(res.bySymbol)) {
            if (!isPermittedIndianInstrument(sym)) continue;
            const clean = sanitizeLineDrawingsList(list);
            if (clean.length > 0) {
              merged[this.normalizeSymbol(sym)] = clean;
            }
          }
          // Preserve any local mutations made before hydration settled (additive merge with ID tombstones — P0-3)
          for (const dirtySym of this.dirtySymbols) {
            if (this.clearedSymbols.has(dirtySym)) {
              delete merged[dirtySym];
            } else if (this.bySymbol[dirtySym] && this.bySymbol[dirtySym].length > 0) {
              const localList = this.bySymbol[dirtySym];
              const localIds = new Set(localList.map((l) => l.id));
              const deletedIds = this.deletedIdsBySymbol.get(dirtySym);
              const diskRemainder = (merged[dirtySym] || []).filter(
                (l) => !localIds.has(l.id) && (!deletedIds || !deletedIds.has(l.id))
              );
              merged[dirtySym] = [...diskRemainder, ...localList];
            } else {
              delete merged[dirtySym];
            }
          }
          this.clearedSymbols.clear();
          this.deletedIdsBySymbol.clear();
          this.bySymbol = merged;
        }
        if (!diskUnrecoverable && res.measurementScaleBySymbol && typeof res.measurementScaleBySymbol === "object") {
          const mergedScale: Record<string, MeasurementScaleMode> = {};
          for (const [sym, mode] of Object.entries(res.measurementScaleBySymbol)) {
            if (!isPermittedIndianInstrument(sym)) continue;
            const cleanMode = sanitizeMeasurementScaleMode(mode);
            if (cleanMode !== "PRICE_TIME") {
              mergedScale[this.normalizeSymbol(sym)] = cleanMode;
            }
          }
          for (const dirtySym of this.dirtyScaleSymbols) {
            const localMode = this.measurementScaleBySymbol[dirtySym];
            if (localMode && localMode !== "PRICE_TIME") {
              mergedScale[dirtySym] = localMode;
            } else {
              delete mergedScale[dirtySym];
            }
          }
          this.measurementScaleBySymbol = mergedScale;
        }
        this.writeLocalStorage();
        // Only mark hydrated and flush when disk read actually succeeded (P1-6)
        this.hasHydratedFromDesktop = true;
        this.cleanupHydrationHooks();
        if (this.dirtySymbols.size > 0 || this.dirtyScaleSymbols.size > 0) {
          this.dirtySymbols.clear();
          this.dirtyScaleSymbols.clear();
          this.flushDesktopDiskSerialized();
        }
        for (const cb of this.hydrationListeners) {
          try {
            cb({ ...this.bySymbol });
          } catch {
            // Ignore callback errors
          }
        }
      }
    } catch {
      // Non-fatal
    } finally {
      this.isHydrating = false;
    }
  }

  private setupDesktopHydration(): void {
    if (typeof window === "undefined") return;
    const tryHydrate = () => {
      void this.hydrateFromDesktopDisk();
    };
    if ((window as any)?.pywebview?.api?.load_line_drawings) {
      tryHydrate();
    } else {
      this.readyHandler = tryHydrate;
      window.addEventListener("pywebviewready", tryHydrate, { once: true });
      this.fallbackTimers.push(setTimeout(tryHydrate, 400));
      this.fallbackTimers.push(setTimeout(tryHydrate, 1500));
    }
  }

  public hasHydrated(): boolean {
    return this.hasHydratedFromDesktop;
  }

  public onHydrated(cb: HydrationCallback): () => void {
    this.hydrationListeners.add(cb);
    if (this.hasHydratedFromDesktop) {
      cb({ ...this.bySymbol });
    }
    return () => {
      this.hydrationListeners.delete(cb);
    };
  }

  public getLinesForSymbol(symbol: string): IndependentLineDrawing[] {
    const key = this.normalizeSymbol(symbol);
    if (!key || !isPermittedIndianInstrument(key)) return [];
    const list = this.bySymbol[key];
    return list ? list.map((l) => ({ ...l })) : [];
  }

  public markLineDeleted(symbol: string, lineId: string): void {
    const key = this.normalizeSymbol(symbol);
    if (!key || !lineId || !isPermittedIndianInstrument(key)) return;
    if (!this.hasHydratedFromDesktop) {
      let set = this.deletedIdsBySymbol.get(key);
      if (!set) {
        set = new Set<string>();
        this.deletedIdsBySymbol.set(key, set);
      }
      set.add(lineId);
      this.dirtySymbols.add(key);
    }
  }

  public saveLinesForSymbol(symbol: string, lines: readonly IndependentLineDrawing[]): void {
    const key = this.normalizeSymbol(symbol);
    if (!key || !isPermittedIndianInstrument(key)) return;
    const clean = sanitizeLineDrawingsList(lines);
    if (clean.length > 0) {
      this.bySymbol[key] = clean;
      this.clearedSymbols.delete(key);
      const deletedSet = this.deletedIdsBySymbol.get(key);
      if (deletedSet) {
        for (const l of clean) {
          deletedSet.delete(l.id);
        }
      }
    } else {
      delete this.bySymbol[key];
      if (!this.hasHydratedFromDesktop) {
        this.clearedSymbols.add(key);
      }
    }
    this.writeLocalStorage();
    if (!this.hasHydratedFromDesktop) {
      this.dirtySymbols.add(key);
      if (typeof window !== "undefined" && typeof (window as any)?.pywebview?.api?.load_line_drawings === "function") {
        void this.hydrateFromDesktopDisk();
      }
    } else {
      this.flushDesktopDiskSerialized();
    }
  }

  public getMeasurementScaleForSymbol(symbol: string): MeasurementScaleMode {
    const key = this.normalizeSymbol(symbol);
    if (!key || !isPermittedIndianInstrument(key)) return "PRICE_TIME";
    return sanitizeMeasurementScaleMode(this.measurementScaleBySymbol[key]);
  }

  public saveMeasurementScaleForSymbol(symbol: string, mode: MeasurementScaleMode): void {
    const key = this.normalizeSymbol(symbol);
    if (!key || !isPermittedIndianInstrument(key)) return;
    const clean = sanitizeMeasurementScaleMode(mode);
    if (clean !== "PRICE_TIME") {
      this.measurementScaleBySymbol[key] = clean;
    } else {
      delete this.measurementScaleBySymbol[key];
    }
    this.writeLocalStorage();
    if (!this.hasHydratedFromDesktop) {
      this.dirtyScaleSymbols.add(key);
      if (typeof window !== "undefined" && typeof (window as any)?.pywebview?.api?.load_line_drawings === "function") {
        void this.hydrateFromDesktopDisk();
      }
    } else {
      this.flushDesktopDiskSerialized();
    }
  }
}

export const LineDiskBridge = new LineDiskBridgeClass();
