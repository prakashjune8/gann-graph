/**
 * Persistent User-Customizable Registry for Transparent Sheet Overlay Buttons:
 * 1. General Overlay Sheets (default: Square of 52, 90, 144, Circle of 360 + user custom Squares N×N)
 * 2. Permanent Chart (N×N) buttons (default: 8, 9, 10, 12, 16, 19 + user custom N×N)
 *
 * Mirrors to localStorage + D:\GannMarketVault\custom_overlay_sheets.json via desktop_app.py
 * so added/deleted buttons survive PyInstaller --onefile .exe restarts.
 */

export interface GeneralSheetItem {
  id: string;
  label: string;
  shortLabel: string;
  units: number;
  desc: string;
  isCustom?: boolean;
}

export const DEFAULT_GENERAL_SHEETS: GeneralSheetItem[] = [
  {
    id: "SQ52",
    label: "Square of 52",
    shortLabel: "Sq 52",
    units: 52,
    desc: "52×52 Weekly/Annual Gann Master Square (8ths, 1/3 & 2/3, 1×1/2×1/4×1 diagonals)",
  },
  {
    id: "SQ90",
    label: "Square of 90",
    shortLabel: "Sq 90",
    units: 90,
    desc: "90×90 Quarterly/Daily Master Square (8ths, 1/3 & 2/3, 45°/90° balance)",
  },
  {
    id: "SQ144",
    label: "Square of 144",
    shortLabel: "Sq 144",
    units: 144,
    desc: "144×144 Gann Master Square (12² major campaign geometry)",
  },
  {
    id: "CIRCLE360",
    label: "Circle of 360",
    shortLabel: "Circle 360",
    units: 360,
    desc: "360° Inscribed Harmonic Wheel (30°, 45°, 60°, 90°, 120°, 180° spokes & rings)",
  },
];

export const DEFAULT_PERMANENT_SIZES: number[] = [8, 9, 10, 12, 16, 19];

const LOCAL_STORAGE_KEY = "gann_custom_overlay_sheets_v1";

export interface OverlaySheetRegistryState {
  generalSheets: GeneralSheetItem[];
  permanentSizes: number[];
}

function sanitizeGeneralSheetItem(raw: unknown): GeneralSheetItem | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" ? r.id.trim().toUpperCase() : "";
  const units = typeof r.units === "number" ? Math.round(r.units) : parseInt(String(r.units ?? ""), 10);
  if (!id || !Number.isFinite(units) || units < 4 || units > 1000) return null;

  const builtIn = DEFAULT_GENERAL_SHEETS.find((d) => d.id === id);
  if (builtIn) return { ...builtIn };

  const label =
    typeof r.label === "string" && r.label.trim().length > 0
      ? r.label.trim().slice(0, 32)
      : `Square of ${units}`;
  const shortLabel =
    typeof r.shortLabel === "string" && r.shortLabel.trim().length > 0
      ? r.shortLabel.trim().slice(0, 16)
      : `Sq ${units}`;
  const desc =
    typeof r.desc === "string" && r.desc.trim().length > 0
      ? r.desc.trim()
      : `${units}×${units} Custom Gann Master Square (8ths, 1/3 & 2/3, 1×1/2×1/4×1 diagonals)`;
  return { id, label, shortLabel, units, desc, isCustom: true };
}

function sanitizePermanentSizes(raw: unknown): number[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<number>();
  const out: number[] = [];
  for (const item of raw) {
    let n: number;
    if (typeof item === "number") {
      if (!Number.isInteger(item)) continue;
      n = item;
    } else {
      const str = String(item ?? "").trim();
      if (!/^\d+$/.test(str)) continue;
      n = parseInt(str, 10);
    }
    if (!Number.isFinite(n) || n < 4 || n > 500 || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out.sort((a, b) => a - b);
}

class OverlaySheetRegistryClass {
  private generalSheets: GeneralSheetItem[] = DEFAULT_GENERAL_SHEETS.map((d) => ({ ...d }));
  private permanentSizes: number[] = [...DEFAULT_PERMANENT_SIZES];
  private listeners = new Set<() => void>();
  private hasHydratedFromDesktop = false;
  private isHydrating = false;
  // Per-lane pre-hydration delta tracking (P0-2: never wipe saved disk sheets on pre-hydration mutation)
  private pendingAddedPerm = new Set<number>();
  private pendingDeletedPerm = new Set<number>();
  private pendingResetPerm = false;
  private pendingAddedGen = new Map<string, GeneralSheetItem>();
  private pendingDeletedGen = new Set<string>();
  private pendingResetGen = false;
  private writeInFlight = false;
  private pendingWrite = false;

  constructor() {
    this.loadFromLocalStorage();
    this.setupDesktopHydration();
  }

  private emit(): void {
    this.listeners.forEach((cb) => {
      try {
        cb();
      } catch {
        // Ignore listener errors
      }
    });
  }

  public subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  public getState(): OverlaySheetRegistryState {
    return {
      generalSheets: this.generalSheets,
      permanentSizes: this.permanentSizes,
    };
  }

  public getGeneralSheetById(id: string): GeneralSheetItem | undefined {
    const clean = (id || "").trim().toUpperCase();
    return this.generalSheets.find((g) => g.id === clean);
  }

  public isGeneralCustomized(): boolean {
    if (this.generalSheets.length !== DEFAULT_GENERAL_SHEETS.length) return true;
    return this.generalSheets.some((g, i) => g.id !== DEFAULT_GENERAL_SHEETS[i].id);
  }

  public isPermanentCustomized(): boolean {
    if (this.permanentSizes.length !== DEFAULT_PERMANENT_SIZES.length) return true;
    return this.permanentSizes.some((n, i) => n !== DEFAULT_PERMANENT_SIZES[i]);
  }

  public addGeneralSheet(rawInput: string): { ok: boolean; item?: GeneralSheetItem; error?: string } {
    const trimmed = (rawInput || "").trim();
    if (!trimmed) return { ok: false, error: "Enter a square size (e.g. 72, 120, 240)" };

    const strictMatch = trimmed.match(/^(?:sq(?:uare)?\s*(?:of\s*)?|circle\s*(?:of\s*)?)?(\d+)$/i);
    if (!strictMatch) {
      return { ok: false, error: "Enter a whole number 4–1000 (e.g. 72, Sq 120, Circle 360)" };
    }
    const units = parseInt(strictMatch[1], 10);
    if (!Number.isFinite(units) || units < 4 || units > 1000) {
      return { ok: false, error: "Square size must be between 4 and 1000" };
    }

    const id = units === 360 && /circle/i.test(trimmed) ? "CIRCLE360" : `SQ${units}`;
    const existing = this.generalSheets.find((g) => g.id === id);
    if (existing) {
      return { ok: true, item: existing };
    }

    const builtIn = DEFAULT_GENERAL_SHEETS.find((d) => d.id === id);
    const nextItem: GeneralSheetItem = builtIn
      ? { ...builtIn }
      : {
          id,
          label: `Square of ${units}`,
          shortLabel: `Sq ${units}`,
          units,
          desc: `${units}×${units} Custom Gann Master Square (8ths, 1/3 & 2/3, 1×1/2×1/4×1 diagonals)`,
          isCustom: true,
        };

    this.generalSheets = [...this.generalSheets, nextItem];
    if (!this.hasHydratedFromDesktop) {
      this.pendingAddedGen.set(nextItem.id, nextItem);
      this.pendingDeletedGen.delete(nextItem.id);
    }
    this.persist();
    this.emit();
    return { ok: true, item: nextItem };
  }

  public deleteGeneralSheet(id: string): void {
    const clean = (id || "").trim().toUpperCase();
    const next = this.generalSheets.filter((g) => g.id !== clean);
    if (next.length === this.generalSheets.length) return;
    this.generalSheets = next;
    if (!this.hasHydratedFromDesktop) {
      this.pendingDeletedGen.add(clean);
      this.pendingAddedGen.delete(clean);
    }
    this.persist();
    this.emit();
  }

  public resetGeneralSheets(): void {
    this.generalSheets = DEFAULT_GENERAL_SHEETS.map((d) => ({ ...d }));
    if (!this.hasHydratedFromDesktop) {
      this.pendingResetGen = true;
      this.pendingAddedGen.clear();
      this.pendingDeletedGen.clear();
    }
    this.persist();
    this.emit();
  }

  public addPermanentSize(rawInput: string | number): { ok: boolean; size?: number; error?: string } {
    let n: number;
    if (typeof rawInput === "number") {
      if (!Number.isInteger(rawInput)) {
        return { ok: false, error: "Enter a whole integer N between 4 and 500 (e.g. 24)" };
      }
      n = rawInput;
    } else {
      const trimmed = String(rawInput ?? "").trim();
      if (!/^\d+$/.test(trimmed)) {
        return { ok: false, error: "Enter a whole integer N between 4 and 500 (e.g. 24)" };
      }
      n = parseInt(trimmed, 10);
    }
    if (!Number.isFinite(n) || n < 4 || n > 500) {
      return { ok: false, error: "Enter N between 4 and 500 (e.g. 24)" };
    }
    if (this.permanentSizes.includes(n)) {
      return { ok: true, size: n };
    }
    this.permanentSizes = [...this.permanentSizes, n].sort((a, b) => a - b);
    if (!this.hasHydratedFromDesktop) {
      this.pendingAddedPerm.add(n);
      this.pendingDeletedPerm.delete(n);
    }
    this.persist();
    this.emit();
    return { ok: true, size: n };
  }

  public deletePermanentSize(size: number): void {
    const next = this.permanentSizes.filter((n) => n !== size);
    if (next.length === this.permanentSizes.length) return;
    this.permanentSizes = next;
    if (!this.hasHydratedFromDesktop) {
      this.pendingDeletedPerm.add(size);
      this.pendingAddedPerm.delete(size);
    }
    this.persist();
    this.emit();
  }

  public resetPermanentSizes(): void {
    this.permanentSizes = [...DEFAULT_PERMANENT_SIZES];
    if (!this.hasHydratedFromDesktop) {
      this.pendingResetPerm = true;
      this.pendingAddedPerm.clear();
      this.pendingDeletedPerm.clear();
    }
    this.persist();
    this.emit();
  }

  private loadFromLocalStorage(): void {
    if (typeof window === "undefined" || typeof window.localStorage === "undefined") return;
    try {
      const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        if (Array.isArray(parsed.generalSheets)) {
          const seen = new Set<string>();
          const cleanGen: GeneralSheetItem[] = [];
          for (const item of parsed.generalSheets) {
            const c = sanitizeGeneralSheetItem(item);
            if (c && !seen.has(c.id)) {
              seen.add(c.id);
              cleanGen.push(c);
            }
          }
          this.generalSheets = cleanGen;
        }
        const cleanPerm = sanitizePermanentSizes(parsed.permanentSizes);
        if (cleanPerm !== null) {
          this.permanentSizes = cleanPerm;
        }
      }
    } catch {
      // Ignore corrupt storage
    }
  }

  private writeLocalStorage(): void {
    if (typeof window === "undefined" || typeof window.localStorage === "undefined") return;
    try {
      window.localStorage.setItem(
        LOCAL_STORAGE_KEY,
        JSON.stringify({
          generalSheets: this.generalSheets,
          permanentSizes: this.permanentSizes,
        })
      );
    } catch {
      // Ignore quota errors
    }
  }

  private persist(): void {
    if (!this.hasHydratedFromDesktop && !this.isHydrating) {
      void this.hydrateFromDesktopDisk();
    }
    this.writeLocalStorage();
    this.flushDesktopDiskSerialized();
  }

  private flushDesktopDiskSerialized(): void {
    if (!this.hasHydratedFromDesktop || typeof window === "undefined") return;
    const saver = (window as any)?.pywebview?.api?.save_custom_overlay_sheets;
    if (typeof saver !== "function") return;
    if (this.writeInFlight) {
      this.pendingWrite = true;
      return;
    }
    this.writeInFlight = true;
    this.pendingWrite = false;
    const payload = {
      generalSheets: this.generalSheets,
      permanentSizes: this.permanentSizes,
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
    const loader = (window as any)?.pywebview?.api?.load_custom_overlay_sheets;
    if (typeof loader !== "function") return;
    this.isHydrating = true;
    try {
      const res = await loader();
      if (res && res.success) {
        const hadLocalMutations =
          this.pendingResetPerm ||
          this.pendingAddedPerm.size > 0 ||
          this.pendingDeletedPerm.size > 0 ||
          this.pendingResetGen ||
          this.pendingAddedGen.size > 0 ||
          this.pendingDeletedGen.size > 0;

        if (res.hasSaved) {
          if (!this.pendingResetGen && Array.isArray(res.generalSheets)) {
            const byId = new Map<string, GeneralSheetItem>();
            for (const item of res.generalSheets) {
              const c = sanitizeGeneralSheetItem(item);
              if (c && !byId.has(c.id)) byId.set(c.id, c);
            }
            for (const id of this.pendingDeletedGen) byId.delete(id);
            for (const [id, item] of this.pendingAddedGen) byId.set(id, item);
            this.generalSheets = Array.from(byId.values());
          }
          if (!this.pendingResetPerm) {
            const diskPerm = sanitizePermanentSizes(res.permanentSizes);
            if (diskPerm !== null) {
              const merged = new Set<number>(diskPerm);
              for (const n of this.pendingAddedPerm) merged.add(n);
              for (const n of this.pendingDeletedPerm) merged.delete(n);
              this.permanentSizes = Array.from(merged).sort((a, b) => a - b);
            }
          }
          this.writeLocalStorage();
          this.emit();
        }
        this.pendingAddedPerm.clear();
        this.pendingDeletedPerm.clear();
        this.pendingResetPerm = false;
        this.pendingAddedGen.clear();
        this.pendingDeletedGen.clear();
        this.pendingResetGen = false;
        this.hasHydratedFromDesktop = true;
        if (hadLocalMutations) {
          this.flushDesktopDiskSerialized();
        }
      }
    } catch {
      // Non-fatal in browser/dev mode
    } finally {
      this.isHydrating = false;
    }
  }

  private setupDesktopHydration(): void {
    if (typeof window === "undefined") return;
    const tryHydrate = () => {
      void this.hydrateFromDesktopDisk();
    };
    window.addEventListener("pywebviewready", tryHydrate, { once: true });
    setTimeout(tryHydrate, 300);
    setTimeout(tryHydrate, 1200);
  }
}

export const OverlaySheetRegistry = new OverlaySheetRegistryClass();
