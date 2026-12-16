import { isBullionOrExcluded } from "../../utils/indianInstrumentFilter";
import {
  TimeByDegreesConfig,
  TbdEphemerisCacheMeta,
  DEFAULT_TIME_BY_DEGREES_CONFIG,
  DEFAULT_TBD_ANGLES,
  DEFAULT_IST_SAMPLE_OFFSET_UTC_MS,
  getTbdBirthPresetForSymbol,
  sanitizeTimeByDegreesConfig,
  generateDailyIstEphemerisTable,
  setOfflineSolarEphemerisTable,
} from "./TimeByDegreesEngine";

const TBD_STORAGE_KEY = "gann_time_by_degrees_v1";
const MAX_SINGLE_EXTEND_YEARS = 25;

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
    sampleOffsetUtcMs?: number;
  }) => Promise<TbdEphemerisCacheMeta & { success?: boolean; message?: string }>;
  clear_tbd_ephemeris_cache?: () => Promise<TbdEphemerisCacheMeta & { success?: boolean; message?: string }>;
  import_tbd_ephemeris_file?: () => Promise<
    TbdEphemerisCacheMeta & { success?: boolean; cancelled?: boolean; message?: string }
  >;
}

function getPyApi(): PyWebViewTbdApi | null {
  if (typeof window === "undefined") return null;
  const api = (window as unknown as { pywebview?: { api?: PyWebViewTbdApi } }).pywebview?.api;
  return api ?? null;
}

function normalizeSymbol(symbol: string): string {
  return (symbol || "").trim().toUpperCase();
}

function normalizeCacheMeta(raw?: Partial<TbdEphemerisCacheMeta> | null): TbdEphemerisCacheMeta {
  const validSources: TbdEphemerisCacheMeta["source"][] = [
    "ANALYTICAL_BUILTIN",
    "OFFLINE_CACHE",
    "IMPORTED_HORIZONS",
    "MIXED_CACHE_AND_HORIZONS",
  ];
  const src =
    raw?.source && validSources.includes(raw.source as TbdEphemerisCacheMeta["source"])
      ? (raw.source as TbdEphemerisCacheMeta["source"])
      : raw?.available
      ? "OFFLINE_CACHE"
      : "ANALYTICAL_BUILTIN";
  const missingYears = Array.isArray(raw?.missingYears)
    ? raw!.missingYears.filter((y) => Number.isInteger(y))
    : [];
  return {
    available: Boolean(raw?.available),
    startYear: Number(raw?.startYear) || 0,
    endYear: Number(raw?.endYear) || 0,
    rowCount: Number(raw?.rowCount) || 0,
    source: src,
    lastUpdated: raw?.lastUpdated || null,
    path: raw?.path,
    sampleOffsetUtcMs:
      typeof raw?.sampleOffsetUtcMs === "number" &&
      Number.isFinite(raw.sampleOffsetUtcMs) &&
      raw.sampleOffsetUtcMs >= 0 &&
      raw.sampleOffsetUtcMs < 86_400_000
        ? raw.sampleOffsetUtcMs
        : DEFAULT_IST_SAMPLE_OFFSET_UTC_MS,
    missingYears,
    isContiguous: raw?.isContiguous !== undefined ? Boolean(raw.isContiguous) : missingYears.length === 0,
  };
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
  private ephemerisRevision = 0;
  private ephemerisListeners = new Set<(rev: number, meta: TbdEphemerisCacheMeta) => void>();
  private webMemoryRows: Record<string, number> = {};
  private cacheMeta: TbdEphemerisCacheMeta = normalizeCacheMeta(null);

  public hasHydrated(): boolean {
    return this.hydrated;
  }

  public isUserTouched(symbol: string): boolean {
    return this.userTouchedSymbols.has(normalizeSymbol(symbol));
  }

  public getCacheMeta(): TbdEphemerisCacheMeta {
    return {
      ...this.cacheMeta,
      missingYears: [...(this.cacheMeta.missingYears || [])],
    };
  }

  public getEphemerisRevision(): number {
    return this.ephemerisRevision;
  }

  public onEphemerisChange(cb: (rev: number, meta: TbdEphemerisCacheMeta) => void): () => void {
    this.ephemerisListeners.add(cb);
    return () => {
      this.ephemerisListeners.delete(cb);
    };
  }

  private notifyEphemerisChange(): void {
    this.ephemerisRevision += 1;
    const snap = this.getCacheMeta();
    this.ephemerisListeners.forEach((cb) => {
      try {
        cb(this.ephemerisRevision, snap);
      } catch {
        // Ignore listener errors
      }
    });
  }

  public async refreshEphemerisMeta(): Promise<TbdEphemerisCacheMeta> {
    const api = getPyApi();
    if (!api?.get_tbd_ephemeris_meta) {
      return this.getCacheMeta();
    }
    try {
      const meta = await api.get_tbd_ephemeris_meta();
      if (meta && meta.success) {
        this.cacheMeta = normalizeCacheMeta(meta);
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

  private async loadAndHydrateEphemerisRows(): Promise<boolean> {
    const api = getPyApi();
    if (!api?.load_tbd_ephemeris_cache) return false;
    try {
      const cacheRes = await api.load_tbd_ephemeris_cache();
      if (!cacheRes?.success) return false;
      const meta = normalizeCacheMeta(cacheRes.meta);
      this.cacheMeta = meta;
      if (cacheRes.rows && typeof cacheRes.rows === "object" && Object.keys(cacheRes.rows).length > 0) {
        setOfflineSolarEphemerisTable(cacheRes.rows, meta.sampleOffsetUtcMs);
      } else {
        setOfflineSolarEphemerisTable(null);
      }
      this.notifyEphemerisChange();
      return true;
    } catch {
      return false;
    }
  }

  public async hydrateFromDisk(): Promise<void> {
    if (this.hydrated || this.hydrating) return;
    const api = getPyApi();
    if (!api?.load_tbd_configs) return;
    this.hydrating = true;
    try {
      // Hydrate offline ephemeris table FIRST so initial TBD markers use cached rows immediately (P0-4)
      if (api.load_tbd_ephemeris_cache) {
        await this.loadAndHydrateEphemerisRows();
      } else if (api.get_tbd_ephemeris_meta) {
        const meta = await api.get_tbd_ephemeris_meta();
        if (meta && meta.success) {
          this.cacheMeta = normalizeCacheMeta(meta);
        }
      }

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
        if (this.userTouchedSymbols.size > 0) {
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
   * or custom start/end year generation locally (capped at 25 yrs/call; zero silent auto-downloads).
   */
  public async extendOfflineEphemerisRange(
    startYear: number,
    endYear: number
  ): Promise<{ success: boolean; meta: TbdEphemerisCacheMeta; message: string }> {
    const sY = Math.max(1850, Math.min(2150, Math.round(startYear)));
    const eY = Math.max(sY, Math.min(2150, Math.round(endYear)));
    if (eY - sY + 1 > MAX_SINGLE_EXTEND_YEARS) {
      return {
        success: false,
        meta: this.getCacheMeta(),
        message: `Please extend at most ${MAX_SINGLE_EXTEND_YEARS} years per step (requested ${eY - sY + 1} yrs).`,
      };
    }
    const rows = generateDailyIstEphemerisTable(sY, eY);
    const api = getPyApi();
    if (!api?.save_tbd_ephemeris_cache) {
      // Non-PyWebView browser memory fallback (P1-7)
      for (const r of rows) {
        this.webMemoryRows[r.date] = r.lambdaDeg;
      }
      setOfflineSolarEphemerisTable(this.webMemoryRows, DEFAULT_IST_SAMPLE_OFFSET_UTC_MS);
      const dates = Object.keys(this.webMemoryRows).sort();
      const years = Array.from(new Set(dates.map((d) => Number(d.slice(0, 4))))).sort((a, b) => a - b);
      const minY = years[0] || sY;
      const maxY = years[years.length - 1] || eY;
      const yearSet = new Set(years);
      const missingYears: number[] = [];
      for (let y = minY; y <= maxY; y++) {
        if (!yearSet.has(y)) missingYears.push(y);
      }
      this.cacheMeta = normalizeCacheMeta({
        available: dates.length > 0,
        startYear: minY,
        endYear: maxY,
        rowCount: dates.length,
        source: "OFFLINE_CACHE",
        lastUpdated: new Date().toISOString().slice(0, 16).replace("T", " "),
        sampleOffsetUtcMs: DEFAULT_IST_SAMPLE_OFFSET_UTC_MS,
        missingYears,
        isContiguous: missingYears.length === 0,
      });
      this.notifyEphemerisChange();
      return {
        success: true,
        meta: this.getCacheMeta(),
        message: `Cached ${dates.length} daily IST points (${minY}–${maxY}) in browser memory.`,
      };
    }
    try {
      const res = await api.save_tbd_ephemeris_cache({
        rows,
        merge: true,
        source: "OFFLINE_CACHE",
        sampleOffsetUtcMs: DEFAULT_IST_SAMPLE_OFFSET_UTC_MS,
      });
      if (!res?.success) {
        return {
          success: false,
          meta: this.getCacheMeta(),
          message: res?.message || "Failed to save offline ephemeris cache.",
        };
      }
      const reloaded = await this.loadAndHydrateEphemerisRows();
      if (!reloaded) {
        this.cacheMeta = normalizeCacheMeta(res);
        return {
          success: false,
          meta: this.getCacheMeta(),
          message: "Saved cache to disk, but failed to reload into memory — please retry.",
        };
      }
      return {
        success: true,
        meta: this.getCacheMeta(),
        message: `Saved offline cache ${this.cacheMeta.startYear}–${this.cacheMeta.endYear} (${this.cacheMeta.rowCount} daily IST rows).`,
      };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err ?? "Unknown bridge error");
      return {
        success: false,
        meta: this.getCacheMeta(),
        message: `Failed to extend offline ephemeris cache: ${detail}`,
      };
    }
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
    try {
      const res = await api.import_tbd_ephemeris_file();
      if (res?.cancelled) {
        return { success: false, cancelled: true, meta: this.getCacheMeta(), message: "Import cancelled." };
      }
      if (!res?.success) {
        return {
          success: false,
          meta: this.getCacheMeta(),
          message: res?.message || "Import failed.",
        };
      }
      const reloaded = await this.loadAndHydrateEphemerisRows();
      if (!reloaded) {
        this.cacheMeta = normalizeCacheMeta(res);
        return {
          success: false,
          meta: this.getCacheMeta(),
          message: "Imported file to disk, but failed to reload into memory — please retry.",
        };
      }
      return {
        success: true,
        meta: this.getCacheMeta(),
        message: `Imported ${this.cacheMeta.rowCount} daily rows (${this.cacheMeta.startYear}–${this.cacheMeta.endYear}).`,
      };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err ?? "Unknown bridge error");
      return {
        success: false,
        meta: this.getCacheMeta(),
        message: `Import failed: ${detail}`,
      };
    }
  }

  public async clearOfflineEphemerisCache(): Promise<{
    success: boolean;
    meta: TbdEphemerisCacheMeta;
    message: string;
  }> {
    const api = getPyApi();
    this.webMemoryRows = {};
    if (!api?.clear_tbd_ephemeris_cache) {
      setOfflineSolarEphemerisTable(null);
      this.cacheMeta = normalizeCacheMeta(null);
      this.notifyEphemerisChange();
      return {
        success: true,
        meta: this.getCacheMeta(),
        message: "Cleared offline ephemeris cache; reverted to built-in Meeus Ch. 25.",
      };
    }
    try {
      const res = await api.clear_tbd_ephemeris_cache();
      if (!res?.success) {
        return {
          success: false,
          meta: this.getCacheMeta(),
          message: res?.message || "Failed to clear offline ephemeris cache.",
        };
      }
      setOfflineSolarEphemerisTable(null);
      this.cacheMeta = normalizeCacheMeta(res);
      this.notifyEphemerisChange();
      return {
        success: true,
        meta: this.getCacheMeta(),
        message: "Cleared offline ephemeris cache; reverted to built-in Meeus Ch. 25.",
      };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err ?? "Unknown bridge error");
      return {
        success: false,
        meta: this.getCacheMeta(),
        message: `Failed to clear cache: ${detail}`,
      };
    }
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
