import { isBullionOrExcluded } from "../../utils/indianInstrumentFilter";
import {
  TimeByDegreesConfig,
  TbdEphemerisCacheMeta,
  DEFAULT_TIME_BY_DEGREES_CONFIG,
  DEFAULT_TBD_ANGLES,
  getTbdBirthPresetForSymbol,
  sanitizeTimeByDegreesConfig,
  generateDailyIstEphemerisTable,
  setOfflineSolarEphemerisTable,
} from "./TimeByDegreesEngine";

const TBD_STORAGE_KEY = "gann_time_by_degrees_v1";

interface PyWebViewTbdApi {
  load_tbd_configs?: () => Promise<{ success?: boolean; bySymbol?: Record<string, unknown> }>;
  save_tbd_configs?: (payload: { bySymbol: Record<string, TimeByDegreesConfig> }) => Promise<{ success?: boolean }>;
  get_tbd_ephemeris_meta?: () => Promise<TbdEphemerisCacheMeta & { success?: boolean }>;
  load_tbd_ephemeris_cache?: (startYear?: number, endYear?: number) => Promise<{
    success?: boolean;
    rows?: Record<string, number>;
    meta?: TbdEphemerisCacheMeta;
  }>;
  save_tbd_ephemeris_cache?: (payload: {
    rows: { date: string; lambdaDeg: number }[];
    merge?: boolean;
    source?: string;
  }) => Promise<TbdEphemerisCacheMeta & { success?: boolean; message?: string }>;
  import_tbd_ephemeris_file?: () => Promise<TbdEphemerisCacheMeta & { success?: boolean; cancelled?: boolean; message?: string }>;
}

function getPyApi(): PyWebViewTbdApi | null {
  if (typeof window === "undefined") return null;
  const api = (window as unknown as { pywebview?: { api?: PyWebViewTbdApi } }).pywebview?.api;
  return api ?? null;
}

function normalizeSymbol(symbol: string): string {
  return (symbol || "").trim().toUpperCase();
}

function readLocalConfigs(): Record<string, TimeByDegreesConfig> {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(TBD_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, TimeByDegreesConfig> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const sym = normalizeSymbol(k);
      if (!sym || isBullionOrExcluded(sym)) continue;
      out[sym] = sanitizeTimeByDegreesConfig(v);
    }
    return out;
  } catch {
    return {};
  }
}

function writeLocalConfigs(map: Record<string, TimeByDegreesConfig>): void {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") return;
  try {
    window.localStorage.setItem(TBD_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

class TimeByDegreesDiskBridgeClass {
  private hydrated = false;
  private hydrating = false;
  private writeInFlight = false;
  private pendingWrite = false;
  private bySymbol: Record<string, TimeByDegreesConfig> = readLocalConfigs();
  private userTouchedSymbols = new Set<string>();
  private hydrationListeners = new Set<() => void>();
  private cacheMeta: TbdEphemerisCacheMeta = {
    available: false,
    startYear: 0,
    endYear: 0,
    rowCount: 0,
    source: "ANALYTICAL_BUILTIN",
    lastUpdated: null,
  };

  public hasHydrated(): boolean {
    return this.hydrated;
  }

  public isUserTouched(symbol: string): boolean {
    return this.userTouchedSymbols.has(normalizeSymbol(symbol));
  }

  public getCacheMeta(): TbdEphemerisCacheMeta {
    return { ...this.cacheMeta };
  }

  public async refreshEphemerisMeta(): Promise<TbdEphemerisCacheMeta> {
    const api = getPyApi();
    if (!api?.get_tbd_ephemeris_meta) {
      return this.getCacheMeta();
    }
    try {
      const meta = await api.get_tbd_ephemeris_meta();
      if (meta && meta.success) {
        this.cacheMeta = {
          available: Boolean(meta.available),
          startYear: Number(meta.startYear) || 0,
          endYear: Number(meta.endYear) || 0,
          rowCount: Number(meta.rowCount) || 0,
          source: meta.source || "ANALYTICAL_BUILTIN",
          lastUpdated: meta.lastUpdated || null,
          path: meta.path,
        };
      }
    } catch {
      // Fall back to cached meta
    }
    return this.getCacheMeta();
  }

  public onHydrated(cb: () => void): () => void {
    this.hydrationListeners.add(cb);
    if (this.hydrated) {
      try {
        cb();
      } catch {
        // Ignore listener error
      }
    }
    return () => {
      this.hydrationListeners.delete(cb);
    };
  }

  public getConfigForSymbol(symbol: string): TimeByDegreesConfig | null {
    const key = normalizeSymbol(symbol);
    if (!key || isBullionOrExcluded(key)) return null;
    const cfg = this.bySymbol[key];
    return cfg ? sanitizeTimeByDegreesConfig(cfg) : null;
  }

  public saveConfigForSymbol(symbol: string, cfg: TimeByDegreesConfig, markTouched = true): void {
    const key = normalizeSymbol(symbol);
    if (!key || isBullionOrExcluded(key)) return;
    if (markTouched) {
      this.userTouchedSymbols.add(key);
    }
    const clean = sanitizeTimeByDegreesConfig(cfg);
    const presetBirth = getTbdBirthPresetForSymbol(key)?.birthDate ?? null;
    const hasCustomBirth = Boolean(clean.birthDate) && clean.birthDate !== presetBirth;
    const hasCustomAngles =
      clean.angleTier !== "FULL_GANN" ||
      clean.angles.length !== DEFAULT_TBD_ANGLES.length ||
      clean.angles.some((a, idx) => Math.abs(a - DEFAULT_TBD_ANGLES[idx]) > 1e-4);
    // Keep untouched default-disabled configs out of storage so first-time scripts stay pure bar graph
    const isMeaningful =
      clean.enabled ||
      hasCustomBirth ||
      clean.useFirstTradeDate ||
      Boolean(clean.swingDate) ||
      Boolean(clean.linkedSeedId) ||
      clean.circleMode !== "ELLIPTICAL_SOLAR" ||
      clean.lookAheadYears !== 1 ||
      !clean.repeatCurrentWindow ||
      hasCustomAngles;
    if (isMeaningful) {
      this.bySymbol[key] = clean;
    } else if (this.hydrated || markTouched) {
      delete this.bySymbol[key];
    }
    writeLocalConfigs(this.bySymbol);
    if (this.hydrated) {
      this.flushToDisk();
    } else {
      void this.hydrateFromDisk();
    }
  }

  public clearConfigForSymbol(symbol: string): void {
    const key = normalizeSymbol(symbol);
    if (!key || isBullionOrExcluded(key)) return;
    this.userTouchedSymbols.add(key);
    delete this.bySymbol[key];
    writeLocalConfigs(this.bySymbol);
    if (this.hydrated) {
      this.flushToDisk();
    } else {
      void this.hydrateFromDisk();
    }
  }

  private async loadAndHydrateEphemerisRows(): Promise<void> {
    const api = getPyApi();
    if (!api?.load_tbd_ephemeris_cache) return;
    try {
      const cacheRes = await api.load_tbd_ephemeris_cache();
      if (cacheRes?.success && cacheRes.rows && typeof cacheRes.rows === "object") {
        setOfflineSolarEphemerisTable(cacheRes.rows);
      }
      if (cacheRes?.meta) {
        this.cacheMeta = {
          available: Boolean(cacheRes.meta.available),
          startYear: Number(cacheRes.meta.startYear) || 0,
          endYear: Number(cacheRes.meta.endYear) || 0,
          rowCount: Number(cacheRes.meta.rowCount) || 0,
          source: cacheRes.meta.source || "ANALYTICAL_BUILTIN",
          lastUpdated: cacheRes.meta.lastUpdated || null,
          path: cacheRes.meta.path,
        };
      }
    } catch {
      // Fall back to analytical built-in floor
    }
  }

  public async hydrateFromDisk(): Promise<void> {
    if (this.hydrated || this.hydrating) return;
    const api = getPyApi();
    if (!api?.load_tbd_configs) return;
    this.hydrating = true;
    try {
      const res = await api.load_tbd_configs();
      if (res?.success) {
        const merged: Record<string, TimeByDegreesConfig> = {};
        if (res.bySymbol && typeof res.bySymbol === "object") {
          for (const [k, v] of Object.entries(res.bySymbol)) {
            const sym = normalizeSymbol(k);
            if (!sym || isBullionOrExcluded(sym)) continue;
            merged[sym] = sanitizeTimeByDegreesConfig(v);
          }
        }
        // Preserve any symbol the user explicitly edited before hydration completed
        for (const touchedSym of this.userTouchedSymbols) {
          if (this.bySymbol[touchedSym]) {
            merged[touchedSym] = this.bySymbol[touchedSym];
          } else {
            delete merged[touchedSym];
          }
        }
        this.bySymbol = merged;
        writeLocalConfigs(this.bySymbol);
        this.hydrated = true;
        const hadTouched = this.userTouchedSymbols.size > 0;
        if (hadTouched) {
          this.flushToDisk();
        }
        this.hydrationListeners.forEach((cb) => {
          try {
            cb();
          } catch {
            // Ignore listener errors
          }
        });
        this.userTouchedSymbols.clear();
      }
      if (api.load_tbd_ephemeris_cache) {
        await this.loadAndHydrateEphemerisRows();
      } else if (api.get_tbd_ephemeris_meta) {
        const meta = await api.get_tbd_ephemeris_meta();
        if (meta && meta.success) {
          this.cacheMeta = {
            available: Boolean(meta.available),
            startYear: Number(meta.startYear) || 0,
            endYear: Number(meta.endYear) || 0,
            rowCount: Number(meta.rowCount) || 0,
            source: meta.source || "ANALYTICAL_BUILTIN",
            lastUpdated: meta.lastUpdated || null,
            path: meta.path,
          };
        }
      }
    } catch {
      // Fall back to analytical built-in floor
    } finally {
      this.hydrating = false;
    }
  }

  private flushToDisk(): void {
    if (!this.hydrated) {
      void this.hydrateFromDisk();
      return;
    }
    const api = getPyApi();
    if (!api?.save_tbd_configs) return;
    if (this.writeInFlight) {
      this.pendingWrite = true;
      return;
    }
    this.writeInFlight = true;
    api
      .save_tbd_configs({ bySymbol: { ...this.bySymbol } })
      .catch(() => {})
      .finally(() => {
        this.writeInFlight = false;
        if (this.pendingWrite) {
          this.pendingWrite = false;
          this.flushToDisk();
        }
      });
  }

  /**
   * 2.2 Manual "Extend / Import Ephemeris Range" — defaults to a 1-year extension step
   * or custom start/end year generation locally (zero silent background auto-downloads).
   */
  public async extendOfflineEphemerisRange(
    startYear: number,
    endYear: number
  ): Promise<{ success: boolean; meta: TbdEphemerisCacheMeta; message: string }> {
    const sY = Math.max(1850, Math.min(2150, Math.round(startYear)));
    const eY = Math.max(sY, Math.min(2150, Math.round(endYear)));
    const rows = generateDailyIstEphemerisTable(sY, eY);
    const api = getPyApi();
    if (!api?.save_tbd_ephemeris_cache) {
      this.cacheMeta = {
        available: true,
        startYear: this.cacheMeta.startYear ? Math.min(this.cacheMeta.startYear, sY) : sY,
        endYear: Math.max(this.cacheMeta.endYear, eY),
        rowCount: rows.length,
        source: "ANALYTICAL_BUILTIN",
        lastUpdated: new Date().toISOString().slice(0, 16).replace("T", " "),
      };
      return {
        success: true,
        meta: this.getCacheMeta(),
        message: `Generated ${rows.length} daily IST points (${sY}–${eY}) in analytical floor.`,
      };
    }
    const res = await api.save_tbd_ephemeris_cache({
      rows,
      merge: true,
      source: "OFFLINE_CACHE",
    });
    if (res?.success) {
      await this.loadAndHydrateEphemerisRows();
      this.cacheMeta = {
        available: true,
        startYear: res.startYear,
        endYear: res.endYear,
        rowCount: res.rowCount,
        source: res.source || "OFFLINE_CACHE",
        lastUpdated: res.lastUpdated || null,
        path: res.path,
      };
      return {
        success: true,
        meta: this.getCacheMeta(),
        message: `Saved offline cache ${res.startYear}–${res.endYear} (${res.rowCount} daily IST rows).`,
      };
    }
    return {
      success: false,
      meta: this.getCacheMeta(),
      message: res?.message || "Failed to save offline ephemeris cache.",
    };
  }

  public async importLocalEphemerisFile(): Promise<{
    success: boolean;
    cancelled?: boolean;
    meta: TbdEphemerisCacheMeta;
    message: string;
  }> {
    const api = getPyApi();
    if (!api?.import_tbd_ephemeris_file) {
      return {
        success: false,
        meta: this.getCacheMeta(),
        message: "Desktop file import dialog is available inside Gann_Drafting_Desk_v1.exe.",
      };
    }
    const res = await api.import_tbd_ephemeris_file();
    if (res?.cancelled) {
      return { success: false, cancelled: true, meta: this.getCacheMeta(), message: "Import cancelled." };
    }
    if (res?.success) {
      await this.loadAndHydrateEphemerisRows();
      this.cacheMeta = {
        available: true,
        startYear: res.startYear,
        endYear: res.endYear,
        rowCount: res.rowCount,
        source: res.source || "IMPORTED_HORIZONS",
        lastUpdated: res.lastUpdated || null,
        path: res.path,
      };
      return {
        success: true,
        meta: this.getCacheMeta(),
        message: `Imported ${res.rowCount} daily IST rows (${res.startYear}–${res.endYear}).`,
      };
    }
    return {
      success: false,
      meta: this.getCacheMeta(),
      message: res?.message || "Import failed.",
    };
  }
}

export const TimeByDegreesDiskBridge = new TimeByDegreesDiskBridgeClass();
export { DEFAULT_TIME_BY_DEGREES_CONFIG, DEFAULT_TBD_ANGLES };

// Auto-hydrate once PyWebView bridge is ready with staggered fallbacks for slow _MEIxxxxx starts
if (typeof window !== "undefined") {
  window.addEventListener(
    "pywebviewready",
    () => {
      void TimeByDegreesDiskBridge.hydrateFromDisk();
    },
    { once: true }
  );
  setTimeout(() => void TimeByDegreesDiskBridge.hydrateFromDisk(), 300);
  setTimeout(() => void TimeByDegreesDiskBridge.hydrateFromDisk(), 1200);
  setTimeout(() => void TimeByDegreesDiskBridge.hydrateFromDisk(), 2500);
}
