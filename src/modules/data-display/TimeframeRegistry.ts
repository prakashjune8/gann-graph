import { useEffect, useState } from "react";
import { DisplayTimeframe } from "./DisplayTypes";
import { getTimeframeMinutes, normalizeTimeframe } from "../../utils/indianInstrumentFilter";

export const DEFAULT_INTRADAY_INTERVALS: readonly DisplayTimeframe[] = [
  "60m",
  "15m",
  "10m",
  "8m",
  "6m",
  "5m",
  "4m",
  "2m",
  "1m",
];

const STORAGE_KEY = "gann_custom_timeframes_v1";

export interface TimeframeRegistrySnapshot {
  customIntervals: DisplayTimeframe[];
  hiddenPresets: DisplayTimeframe[];
}

type Listener = () => void;

function parseUserIntervalInput(raw: string): DisplayTimeframe | null {
  const trimmed = (raw || "").trim();
  if (!trimmed) return null;

  // Strictly reject uppercase "M" (e.g. "1M", "3M" = HTF Monthly) so HTF vs INTRADAY lanes never collide (P1-9)
  if (/^\d+\s*M$/.test(trimmed)) return null;

  // Accept "3", "3m", "3min", "30m", "2h", "2H", "2hr" (case-sensitive on 'm' vs 'M')
  const m = trimmed.match(/^(\d+)\s*(m|min|mins|h|H|hr|hrs|HR|HRS)?$/);
  if (m) {
    const val = parseInt(m[1], 10);
    const unit = (m[2] || "m").toLowerCase();
    const totalMin = unit.startsWith("h") ? val * 60 : val;
    if (Number.isFinite(totalMin) && totalMin >= 1 && totalMin < 1440) {
      return `${totalMin}m` as DisplayTimeframe;
    }
    return null;
  }

  const norm = normalizeTimeframe(trimmed);
  if (norm) {
    const mins = getTimeframeMinutes(norm);
    if (mins !== null && mins >= 1 && mins < 1440) {
      return norm as DisplayTimeframe;
    }
  }
  return null;
}

export function formatIntervalDisplayLabel(tf: string): string {
  const mins = getTimeframeMinutes(tf);
  if (mins !== null && mins >= 60 && mins < 1440 && mins % 60 === 0) {
    return `${mins / 60}H`;
  }
  return tf;
}

class TimeframeRegistryClass {
  private customIntervals: DisplayTimeframe[] = [];
  private hiddenPresets: DisplayTimeframe[] = [];
  private listeners = new Set<Listener>();
  private hasHydratedFromDesktop = false;
  private hasLocalMutation = false;

  constructor() {
    this.loadFromStorage();
    this.setupDesktopBridgeSync();
  }

  private sanitizeList(raw: unknown): DisplayTimeframe[] {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: DisplayTimeframe[] = [];
    for (const item of raw) {
      if (typeof item !== "string") continue;
      const parsed = parseUserIntervalInput(item);
      if (parsed && !seen.has(parsed)) {
        seen.add(parsed);
        out.push(parsed);
      }
    }
    return out;
  }

  private loadFromStorage(): void {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        this.customIntervals = this.sanitizeList(parsed.customIntervals);
        this.hiddenPresets = this.sanitizeList(parsed.hiddenPresets).filter((tf) =>
          (DEFAULT_INTRADAY_INTERVALS as readonly string[]).includes(tf)
        );
      }
    } catch {
      // Ignore storage read errors
    }
  }

  private saveToStorage(): void {
    if (typeof window === "undefined") return;
    try {
      const payload: TimeframeRegistrySnapshot = {
        customIntervals: [...this.customIntervals],
        hiddenPresets: [...this.hiddenPresets],
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage write errors
    }
  }

  private writeInFlight = false;
  private pendingWrite = false;
  private isHydrating = false;
  private fallbackTimers: ReturnType<typeof setTimeout>[] = [];
  private readyHandler: (() => void) | null = null;

  private cleanupHydrationHooks(): void {
    if (typeof window !== "undefined" && this.readyHandler) {
      window.removeEventListener("pywebviewready", this.readyHandler);
      this.readyHandler = null;
    }
    for (const t of this.fallbackTimers) clearTimeout(t);
    this.fallbackTimers = [];
  }

  private async saveToDesktopDisk(): Promise<void> {
    if (typeof window === "undefined") return;
    if (!this.hasHydratedFromDesktop) {
      if (typeof (window as any)?.pywebview?.api?.load_custom_timeframes === "function") {
        void this.hydrateFromDesktopDisk();
      }
      return;
    }
    const api = (window as any)?.pywebview?.api;
    if (!api || typeof api.save_custom_timeframes !== "function") return;
    if (this.writeInFlight) {
      this.pendingWrite = true;
      return;
    }
    this.writeInFlight = true;
    this.pendingWrite = false;
    try {
      await api.save_custom_timeframes({
        customIntervals: [...this.customIntervals],
        hiddenPresets: [...this.hiddenPresets],
      });
    } catch (err) {
      console.warn("[TimeframeRegistry] save_custom_timeframes failed:", err);
    } finally {
      this.writeInFlight = false;
      if (this.pendingWrite) {
        void this.saveToDesktopDisk();
      }
    }
  }

  private async hydrateFromDesktopDisk(): Promise<void> {
    if (this.hasHydratedFromDesktop || this.isHydrating || typeof window === "undefined") return;
    const api = (window as any)?.pywebview?.api;
    if (!api || typeof api.load_custom_timeframes !== "function") return;
    this.isHydrating = true;
    try {
      const res = await api.load_custom_timeframes();
      if (res && res.success) {
        this.hasHydratedFromDesktop = true;
        this.cleanupHydrationHooks();
        // If no file exists on disk yet, preserve & push existing localStorage custom timeframes instead of wiping them (Beta P1-5)
        if (res.hasSaved === false) {
          if (this.customIntervals.length > 0 || this.hiddenPresets.length > 0 || this.hasLocalMutation) {
            void this.saveToDesktopDisk();
          }
          return;
        }
        const diskCustom = this.sanitizeList(res.customIntervals);
        const diskHidden = this.sanitizeList(res.hiddenPresets).filter((tf) =>
          (DEFAULT_INTRADAY_INTERVALS as readonly string[]).includes(tf)
        );
        if (this.hasLocalMutation) {
          // Merge disk + pre-hydration local mutations instead of discarding prior disk intervals
          const mergedCustom = this.sanitizeList([...diskCustom, ...this.customIntervals]);
          const mergedHidden = this.sanitizeList([...diskHidden, ...this.hiddenPresets]).filter((tf) =>
            (DEFAULT_INTRADAY_INTERVALS as readonly string[]).includes(tf)
          );
          this.customIntervals = mergedCustom;
          this.hiddenPresets = mergedHidden;
          this.saveToStorage();
          this.notify();
          void this.saveToDesktopDisk();
          return;
        }
        const changed =
          JSON.stringify(diskCustom) !== JSON.stringify(this.customIntervals) ||
          JSON.stringify(diskHidden) !== JSON.stringify(this.hiddenPresets);
        if (changed) {
          this.customIntervals = diskCustom;
          this.hiddenPresets = diskHidden;
          this.saveToStorage();
          this.notify();
        }
      }
    } catch (err) {
      console.warn("[TimeframeRegistry] load_custom_timeframes failed:", err);
    } finally {
      this.isHydrating = false;
    }
  }

  private setupDesktopBridgeSync(): void {
    if (typeof window === "undefined") return;
    const tryHydrate = () => {
      void this.hydrateFromDesktopDisk();
    };
    if ((window as any)?.pywebview?.api?.load_custom_timeframes) {
      tryHydrate();
    } else {
      this.readyHandler = tryHydrate;
      window.addEventListener("pywebviewready", tryHydrate, { once: true });
      this.fallbackTimers.push(setTimeout(tryHydrate, 300));
      this.fallbackTimers.push(setTimeout(tryHydrate, 1200));
    }
  }

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getIntradayIntervals(): DisplayTimeframe[] {
    const hiddenSet = new Set<string>(this.hiddenPresets);
    const merged = new Set<DisplayTimeframe>();
    for (const tf of DEFAULT_INTRADAY_INTERVALS) {
      if (!hiddenSet.has(tf)) {
        merged.add(tf);
      }
    }
    for (const tf of this.customIntervals) {
      merged.add(tf);
    }
    return Array.from(merged).sort((a, b) => {
      const ma = getTimeframeMinutes(a) ?? 0;
      const mb = getTimeframeMinutes(b) ?? 0;
      return mb - ma; // Descending: e.g. 2H, 1H, 30m, 15m, 12m, 10m, 8m, 6m, 5m, 4m, 3m, 2m, 1m
    });
  }

  public isCustomInterval(tf: string): boolean {
    return (this.customIntervals as string[]).includes(tf);
  }

  public hasHiddenPresets(): boolean {
    return this.hiddenPresets.length > 0;
  }

  public addInterval(rawInput: string): { ok: boolean; timeframe?: DisplayTimeframe; error?: string } {
    const parsed = parseUserIntervalInput(rawInput);
    if (!parsed) {
      return { ok: false, error: "Enter 1m–1439m or 1H–23H (e.g. 3m, 12m, 30m, 2H)" };
    }

    const isDefault = (DEFAULT_INTRADAY_INTERVALS as readonly string[]).includes(parsed);
    const currentList = this.getIntradayIntervals();
    if ((currentList as string[]).includes(parsed)) {
      return { ok: false, timeframe: parsed, error: `${formatIntervalDisplayLabel(parsed)} is already in the list` };
    }

    this.hasLocalMutation = true;
    if (isDefault) {
      // Restore previously deleted default preset
      this.hiddenPresets = this.hiddenPresets.filter((item) => item !== parsed);
    } else {
      this.customIntervals = [...this.customIntervals, parsed];
    }

    this.saveToStorage();
    void this.saveToDesktopDisk();
    this.notify();
    return { ok: true, timeframe: parsed };
  }

  public deleteInterval(tf: string): { ok: boolean; error?: string } {
    const norm = normalizeTimeframe(tf) || tf;
    if (norm === "1M" || norm === "1W" || norm === "1D") {
      return { ok: false, error: "Core HTF timeframes (1M, 1W, 1D) cannot be deleted." };
    }

    const isDefault = (DEFAULT_INTRADAY_INTERVALS as readonly string[]).includes(norm);
    this.hasLocalMutation = true;

    if (isDefault) {
      if (!(this.hiddenPresets as string[]).includes(norm)) {
        this.hiddenPresets = [...this.hiddenPresets, norm as DisplayTimeframe];
      }
    } else {
      this.customIntervals = this.customIntervals.filter((item) => item !== norm);
    }

    this.saveToStorage();
    void this.saveToDesktopDisk();
    this.notify();
    return { ok: true };
  }

  public resetDefaultPresets(): void {
    this.hasLocalMutation = true;
    this.hiddenPresets = [];
    this.saveToStorage();
    void this.saveToDesktopDisk();
    this.notify();
  }
}

export const TimeframeRegistry = new TimeframeRegistryClass();

export function useIntradayIntervals(): {
  intervals: DisplayTimeframe[];
  hasHiddenPresets: boolean;
  isCustomInterval: (tf: string) => boolean;
} {
  const [, setVersion] = useState(0);

  useEffect(() => {
    return TimeframeRegistry.subscribe(() => {
      setVersion((v) => v + 1);
    });
  }, []);

  return {
    intervals: TimeframeRegistry.getIntradayIntervals(),
    hasHiddenPresets: TimeframeRegistry.hasHiddenPresets(),
    isCustomInterval: (tf: string) => TimeframeRegistry.isCustomInterval(tf),
  };
}
