import { TieredSeed } from "./SeedTypes";
import { isAllowedIndianInstrument, sanitizeTieredSeedsList } from "./SeedEngine";

const LOCAL_SEEDS_BY_SYMBOL_KEY = "gann_tiered_seeds_by_symbol_v1";
const CROSS_SECTOR_HISTORIC_KEY = "gann_historic_seeds_cross_sector_v1";

type HydrationCallback = (bySymbol: Record<string, TieredSeed[]>) => void;

/**
 * Permanent Disk + localStorage Mirror for 3-Tier Manual Seeds.
 * - Gates all desktop disk writes until hydration completes (zero pre-hydration multi-symbol clobber).
 * - Coalesces/serializes concurrent writes so PyWebView worker threads never race.
 * - Cleans up pywebviewready listeners & fallback timers immediately after hydration.
 * - Reconciles crossSectorHistoric from authoritative bySymbol on hydration.
 */
class SeedDiskBridgeClass {
  private bySymbol: Record<string, TieredSeed[]> = {};
  private crossSectorHistoric: Record<string, TieredSeed[]> = {};
  private hasHydratedFromDesktop = false;
  private isHydrating = false;
  private dirtySymbols = new Set<string>();
  private clearedSymbols = new Set<string>();
  private deletedIdsBySymbol = new Map<string, Set<string>>();
  private hydrationListeners = new Set<HydrationCallback>();
  private writeInFlight = false;
  private pendingWrite = false;
  private fallbackTimers: ReturnType<typeof setTimeout>[] = [];
  private readyHandler: (() => void) | null = null;
  private tryHydrateFn: (() => Promise<void>) | null = null;

  constructor() {
    this.loadFromLocalStorage();
    this.setupDesktopHydration();
  }

  private normalizeSymbol(symbol: string): string {
    return (symbol || "").trim().toUpperCase();
  }

  private rebuildCrossSectorFromBySymbol(): void {
    const nextCross: Record<string, TieredSeed[]> = {};
    for (const [sym, list] of Object.entries(this.bySymbol)) {
      if (!isAllowedIndianInstrument(sym)) continue;
      // Only mirror native Historic seeds (never re-export imported foreign seeds — stops ping-pong echo P1-10)
      const historic = list.filter(
        (s) => s.tier === "HISTORIC" && (!s.originSymbol || this.normalizeSymbol(s.originSymbol) === sym)
      );
      if (historic.length > 0) {
        nextCross[sym] = historic;
      }
    }
    this.crossSectorHistoric = nextCross;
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
      this.rebuildCrossSectorFromBySymbol();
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

  /**
   * Serialized, coalesced desktop disk write — strictly gated until hydration settles
   * so pre-hydration mutations on 1 symbol never overwrite other symbols on disk.
   */
  private flushDesktopDiskSerialized(): void {
    if (typeof window === "undefined") return;
    if (!this.hasHydratedFromDesktop) {
      // Retry hydration lazily if earlier pywebviewready/timer hooks missed (prevents permanent write lockout — P1-6)
      if (!this.isHydrating && this.tryHydrateFn) {
        void this.tryHydrateFn();
      }
      return;
    }
    const saver = window.pywebview?.api?.save_tiered_seeds;
    if (typeof saver !== "function") return;

    if (this.writeInFlight) {
      this.pendingWrite = true;
      return;
    }

    this.writeInFlight = true;
    this.pendingWrite = false;

    const payload = {
      bySymbol: { ...this.bySymbol },
      crossSectorHistoric: { ...this.crossSectorHistoric },
    };

    void saver(payload)
      .catch(() => {
        // ignore transient bridge write errors
      })
      .finally(() => {
        this.writeInFlight = false;
        if (this.pendingWrite) {
          this.pendingWrite = false;
          this.flushDesktopDiskSerialized();
        }
      });
  }

  private setupDesktopHydration(): void {
    if (typeof window === "undefined") return;

    const tryHydrate = async () => {
      if (this.hasHydratedFromDesktop || this.isHydrating) return;
      const loader = window.pywebview?.api?.load_tiered_seeds;
      if (typeof loader !== "function") return;

      this.isHydrating = true;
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

          // Merge disk data underneath any symbols already mutated in this session (respects clearedSymbols & partial deletedIds tombstones — P1-6)
          const mergedBySym: Record<string, TieredSeed[]> = { ...diskBySym };
          for (const sym of this.dirtySymbols) {
            if (this.clearedSymbols.has(sym)) {
              delete mergedBySym[sym];
            } else if (this.bySymbol[sym] && this.bySymbol[sym].length > 0) {
              const localList = this.bySymbol[sym];
              const localIds = new Set(localList.map((s) => s.id));
              const deletedIds = this.deletedIdsBySymbol.get(sym);
              const diskRemainder = (diskBySym[sym] || []).filter(
                (s) => !localIds.has(s.id) && (!deletedIds || !deletedIds.has(s.id))
              );
              mergedBySym[sym] = [...diskRemainder, ...localList];
            } else {
              delete mergedBySym[sym];
            }
          }
          const hadDirty = this.dirtySymbols.size > 0;
          this.dirtySymbols.clear();
          this.clearedSymbols.clear();
          this.deletedIdsBySymbol.clear();

          this.bySymbol = mergedBySym;
          // Reconcile crossSectorHistoric cleanly from authoritative bySymbol
          this.rebuildCrossSectorFromBySymbol();
          this.hasHydratedFromDesktop = true;
          this.cleanupHydrationHooks();
          this.writeLocalStorage();

          if (hadDirty) {
            this.flushDesktopDiskSerialized();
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
        // Allow future retry if bridge failed transiently
      } finally {
        this.isHydrating = false;
      }
    };

    this.tryHydrateFn = tryHydrate;
    void tryHydrate();

    this.readyHandler = () => {
      this.tryHydrateFn = tryHydrate;
    void tryHydrate();
    };
    window.addEventListener("pywebviewready", this.readyHandler);

    this.fallbackTimers.push(setTimeout(() => void tryHydrate(), 350));
    this.fallbackTimers.push(setTimeout(() => void tryHydrate(), 1400));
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
    if (!this.hasHydratedFromDesktop) {
      this.dirtySymbols.add(key);
      // Record per-ID tombstones for any previously known local seed removed before hydration (P1-6)
      const prevList = this.bySymbol[key] || [];
      if (prevList.length > 0) {
        const nextIds = new Set(clean.map((s) => s.id));
        let tombstones = this.deletedIdsBySymbol.get(key);
        for (const prev of prevList) {
          if (!nextIds.has(prev.id)) {
            if (!tombstones) {
              tombstones = new Set<string>();
              this.deletedIdsBySymbol.set(key, tombstones);
            }
            tombstones.add(prev.id);
          }
        }
        if (tombstones) {
          for (const id of nextIds) tombstones.delete(id);
        }
      }
    }

    if (clean.length > 0) {
      this.bySymbol[key] = clean;
      this.clearedSymbols.delete(key);
    } else {
      delete this.bySymbol[key];
      if (!this.hasHydratedFromDesktop) {
        this.clearedSymbols.add(key);
      }
    }

    this.rebuildCrossSectorFromBySymbol();
    this.writeLocalStorage();
    this.flushDesktopDiskSerialized();
  }

  public getCrossSectorHistoricReferences(excludeSymbol: string): TieredSeed[] {
    const ex = this.normalizeSymbol(excludeSymbol);
    const out: TieredSeed[] = [];
    for (const [sym, list] of Object.entries(this.crossSectorHistoric)) {
      const normSym = this.normalizeSymbol(sym);
      if (normSym === ex || !isAllowedIndianInstrument(normSym) || !Array.isArray(list)) continue;
      for (const s of list) {
        if (s && s.tier === "HISTORIC") {
          out.push({ ...s, originSymbol: normSym });
        }
      }
    }
    return out;
  }
}

export const SeedDiskBridge = new SeedDiskBridgeClass();
