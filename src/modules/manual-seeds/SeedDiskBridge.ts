import { TieredSeed } from "./SeedTypes";
import { isAllowedIndianInstrument, sanitizeTieredSeedsList } from "./SeedEngine";

const LOCAL_SEEDS_BY_SYMBOL_KEY = "gann_tiered_seeds_by_symbol_v1";
const CROSS_SECTOR_HISTORIC_KEY = "gann_historic_seeds_cross_sector_v1";

type HydrationCallback = (bySymbol: Record<string, TieredSeed[]>) => void;

/**
 * Permanent Disk + localStorage Mirror for 3-Tier Manual Seeds.
 * Persists per-script tieredSeeds AND shared cross-sector Historic seeds to
 * D:\GannMarketVault\tiered_seeds.json via window.pywebview.api so seeds
 * survive PyInstaller --onefile (_MEIxxxxx) restarts reliably.
 */
class SeedDiskBridgeClass {
  private bySymbol: Record<string, TieredSeed[]> = {};
  private crossSectorHistoric: Record<string, TieredSeed[]> = {};
  private hasHydratedFromDesktop = false;
  private dirtySymbols = new Set<string>();
  private hydrationListeners = new Set<HydrationCallback>();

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
      const rawBySym = window.localStorage.getItem(LOCAL_SEEDS_BY_SYMBOL_KEY);
      if (rawBySym) {
        const parsed = JSON.parse(rawBySym);
        if (parsed && typeof parsed === "object") {
          for (const [sym, list] of Object.entries(parsed)) {
            if (isAllowedIndianInstrument(sym)) {
              const clean = sanitizeTieredSeedsList(list as TieredSeed[]);
              if (clean.length > 0) this.bySymbol[this.normalizeSymbol(sym)] = clean;
            }
          }
        }
      }
      const rawCross = window.localStorage.getItem(CROSS_SECTOR_HISTORIC_KEY);
      if (rawCross) {
        const parsed = JSON.parse(rawCross);
        if (parsed && typeof parsed === "object") {
          for (const [sym, list] of Object.entries(parsed)) {
            if (isAllowedIndianInstrument(sym)) {
              const clean = sanitizeTieredSeedsList(list as TieredSeed[]).filter(
                (s) => s.tier === "HISTORIC"
              );
              if (clean.length > 0) this.crossSectorHistoric[this.normalizeSymbol(sym)] = clean;
            }
          }
        }
      }
    } catch {
      // ignore corrupt storage
    }
  }

  private writeLocalStorage(): void {
    if (typeof window === "undefined" || typeof window.localStorage === "undefined") return;
    try {
      window.localStorage.setItem(LOCAL_SEEDS_BY_SYMBOL_KEY, JSON.stringify(this.bySymbol));
      window.localStorage.setItem(
        CROSS_SECTOR_HISTORIC_KEY,
        JSON.stringify(this.crossSectorHistoric)
      );
    } catch {
      // ignore quota errors
    }
  }

  private writeDesktopDisk(): void {
    if (typeof window === "undefined") return;
    const saver = window.pywebview?.api?.save_tiered_seeds;
    if (typeof saver === "function") {
      void saver({
        bySymbol: { ...this.bySymbol },
        crossSectorHistoric: { ...this.crossSectorHistoric },
      }).catch(() => {
        // ignore bridge write errors
      });
    }
  }

  private setupDesktopHydration(): void {
    if (typeof window === "undefined") return;

    const tryHydrate = async () => {
      if (this.hasHydratedFromDesktop) return;
      const loader = window.pywebview?.api?.load_tiered_seeds;
      if (typeof loader !== "function") return;
      this.hasHydratedFromDesktop = true;
      try {
        const res = await loader();
        if (res && res.success) {
          const diskBySym: Record<string, TieredSeed[]> = {};
          if (res.bySymbol && typeof res.bySymbol === "object") {
            for (const [sym, list] of Object.entries(res.bySymbol)) {
              if (!isAllowedIndianInstrument(sym)) continue;
              const clean = sanitizeTieredSeedsList(list as TieredSeed[]);
              if (clean.length > 0) diskBySym[this.normalizeSymbol(sym)] = clean;
            }
          }
          const diskCross: Record<string, TieredSeed[]> = {};
          if (res.crossSectorHistoric && typeof res.crossSectorHistoric === "object") {
            for (const [sym, list] of Object.entries(res.crossSectorHistoric)) {
              if (!isAllowedIndianInstrument(sym)) continue;
              const clean = sanitizeTieredSeedsList(list as TieredSeed[]).filter(
                (s) => s.tier === "HISTORIC"
              );
              if (clean.length > 0) diskCross[this.normalizeSymbol(sym)] = clean;
            }
          }

          // Merge disk data underneath any symbols already mutated in this session
          const mergedBySym: Record<string, TieredSeed[]> = { ...diskBySym };
          for (const sym of this.dirtySymbols) {
            if (this.bySymbol[sym]) mergedBySym[sym] = this.bySymbol[sym];
            else delete mergedBySym[sym];
          }
          const mergedCross: Record<string, TieredSeed[]> = { ...diskCross };
          for (const sym of this.dirtySymbols) {
            if (this.crossSectorHistoric[sym]) mergedCross[sym] = this.crossSectorHistoric[sym];
            else delete mergedCross[sym];
          }

          this.bySymbol = mergedBySym;
          this.crossSectorHistoric = mergedCross;
          this.writeLocalStorage();

          if (this.dirtySymbols.size > 0) {
            this.writeDesktopDisk();
          }
          for (const cb of this.hydrationListeners) {
            try {
              cb({ ...this.bySymbol });
            } catch {
              // ignore callback errors
            }
          }
        }
      } catch {
        this.hasHydratedFromDesktop = false;
      }
    };

    void tryHydrate();
    window.addEventListener("pywebviewready", () => {
      void tryHydrate();
      if (this.dirtySymbols.size > 0) {
        this.writeDesktopDisk();
      }
    });
    setTimeout(() => void tryHydrate(), 350);
    setTimeout(() => void tryHydrate(), 1400);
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

  public getSeedsForSymbol(symbol: string): TieredSeed[] {
    const key = this.normalizeSymbol(symbol);
    if (!key || !isAllowedIndianInstrument(key)) return [];
    return this.bySymbol[key] ? [...this.bySymbol[key]] : [];
  }

  /**
   * Immediately persists a symbol's 3-tier seeds AND mirrors Historic seeds
   * into the cross-sector reference table (strictly excluding gold/silver/bullion).
   */
  public saveSeedsForSymbol(symbol: string, seeds: readonly TieredSeed[]): void {
    const key = this.normalizeSymbol(symbol);
    if (!key || !isAllowedIndianInstrument(key)) return;

    const clean = sanitizeTieredSeedsList([...seeds]);
    this.dirtySymbols.add(key);

    if (clean.length > 0) {
      this.bySymbol[key] = clean;
    } else {
      delete this.bySymbol[key];
    }

    const historicOnly = clean.filter((s) => s.tier === "HISTORIC");
    if (historicOnly.length > 0) {
      this.crossSectorHistoric[key] = historicOnly;
    } else {
      delete this.crossSectorHistoric[key];
    }

    this.writeLocalStorage();
    this.writeDesktopDisk();
  }

  public getCrossSectorHistoricReferences(excludeSymbol: string): TieredSeed[] {
    const ex = this.normalizeSymbol(excludeSymbol);
    const out: TieredSeed[] = [];
    for (const [sym, list] of Object.entries(this.crossSectorHistoric)) {
      if (sym === ex || !isAllowedIndianInstrument(sym) || !Array.isArray(list)) continue;
      for (const s of list) {
        if (s && s.tier === "HISTORIC") {
          out.push({ ...s, originSymbol: sym });
        }
      }
    }
    return out;
  }
}

export const SeedDiskBridge = new SeedDiskBridgeClass();
