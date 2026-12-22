import { useEffect, useState } from "react";

export type MenuLabelGroup =
  | "FRONTLINE"
  | "TIMEFRAME"
  | "TOOLS"
  | "LINES"
  | "SEEDS"
  | "OVERLAYS"
  | "SHEETS"
  | "TIME_CYCLES"
  | "TIME_BY_DEGREES"
  | "SCALING";

export interface MenuLabelDefinition {
  key: string;
  group: MenuLabelGroup;
  defaultLabel: string;
  description: string;
}

export const MENU_LABEL_GROUP_TITLES: Record<MenuLabelGroup, string> = {
  FRONTLINE: "Frontline Menu Bar",
  TIMEFRAME: "Timeframe Shelf Components",
  TOOLS: "Tools Shelf Components",
  LINES: "Lines Shelf Components",
  SEEDS: "Seeds Shelf Components",
  OVERLAYS: "Overlays Shelf Components",
  SHEETS: "Transparent Sheet Components",
  TIME_CYCLES: "Time Cycles Components",
  TIME_BY_DEGREES: "Time by Degrees Components",
  SCALING: "Scaling Shelf Components",
};

export const MENU_LABEL_DEFINITIONS: readonly MenuLabelDefinition[] = [
  // Frontline Menu Bar Pills
  { key: "frontline.TIMEFRAME", group: "FRONTLINE", defaultLabel: "TF", description: "Frontline Timeframe menu button" },
  { key: "frontline.TOOLS", group: "FRONTLINE", defaultLabel: "Tools", description: "Frontline Tools menu button" },
  { key: "frontline.LINES", group: "FRONTLINE", defaultLabel: "Lines", description: "Frontline Line Tools menu button" },
  { key: "frontline.SEEDS", group: "FRONTLINE", defaultLabel: "Seeds", description: "Frontline Manual Seeds menu button" },
  { key: "frontline.OVERLAYS", group: "FRONTLINE", defaultLabel: "Overlays", description: "Frontline Overlays menu button" },
  { key: "frontline.SHEETS", group: "FRONTLINE", defaultLabel: "Sheet", description: "Frontline Transparent Sheet menu button" },
  { key: "frontline.TIME_CYCLES", group: "FRONTLINE", defaultLabel: "Cycles", description: "Frontline Time Cycles menu button" },
  { key: "frontline.TIME_BY_DEGREES", group: "FRONTLINE", defaultLabel: "TBD", description: "Frontline Time by Degrees menu button" },
  { key: "frontline.SCALING", group: "FRONTLINE", defaultLabel: "Scale", description: "Frontline Scale prefix (shown beside ₹/sq when customized)" },

  // Timeframe Shelf Components
  { key: "timeframe.HEADER", group: "TIMEFRAME", defaultLabel: "TIMEFRAME", description: "Timeframe shelf header" },
  { key: "timeframe.1D", group: "TIMEFRAME", defaultLabel: "1D", description: "Daily timeframe option" },
  { key: "timeframe.1W", group: "TIMEFRAME", defaultLabel: "1W", description: "Weekly timeframe option" },
  { key: "timeframe.1M", group: "TIMEFRAME", defaultLabel: "1M", description: "Monthly timeframe option" },
  { key: "timeframe.60m", group: "TIMEFRAME", defaultLabel: "1H", description: "1-hour (60m) intraday timeframe option" },
  { key: "timeframe.15m", group: "TIMEFRAME", defaultLabel: "15m", description: "15-minute timeframe option" },
  { key: "timeframe.10m", group: "TIMEFRAME", defaultLabel: "10m", description: "10-minute timeframe option" },
  { key: "timeframe.8m", group: "TIMEFRAME", defaultLabel: "8m", description: "8-minute Gann timeframe option" },
  { key: "timeframe.6m", group: "TIMEFRAME", defaultLabel: "6m", description: "6-minute Gann timeframe option" },
  { key: "timeframe.5m", group: "TIMEFRAME", defaultLabel: "5m", description: "5-minute timeframe option" },
  { key: "timeframe.4m", group: "TIMEFRAME", defaultLabel: "4m", description: "4-minute Gann timeframe option" },
  { key: "timeframe.2m", group: "TIMEFRAME", defaultLabel: "2m", description: "2-minute Gann timeframe option" },
  { key: "timeframe.1m", group: "TIMEFRAME", defaultLabel: "1m", description: "1-minute timeframe option" },

  // Tools Shelf Components
  { key: "tools.sub.DRAWING_ANCHOR", group: "TOOLS", defaultLabel: "(a) Drawing & Anchor Tools", description: "Tools sub-shelf (a) header" },
  { key: "tools.GANN_ANGLES", group: "TOOLS", defaultLabel: "Gann Angles (8*1 – 1*8)", description: "Custom Gann Angles button" },
  { key: "tools.sub.ANALYSIS", group: "TOOLS", defaultLabel: "(b) Analysis Tools", description: "Tools sub-shelf (b) header" },

  // Lines Shelf Components
  { key: "lines.HEADER", group: "LINES", defaultLabel: "LINE TOOLS", description: "Lines shelf title header" },
  { key: "lines.MEASUREMENT_SCALE", group: "LINES", defaultLabel: "MEASUREMENT SCALE", description: "Measurement Scale section header" },
  { key: "lines.SCALE_PRICE", group: "LINES", defaultLabel: "₹ Price", description: "Pure Price (INR) measurement mode button" },
  { key: "lines.SCALE_TIME", group: "LINES", defaultLabel: "⏱ Time", description: "Pure Time measurement mode button" },
  { key: "lines.SCALE_PRICE_TIME", group: "LINES", defaultLabel: "₹+⏱ Both", description: "Price + Time measurement mode button" },
  { key: "lines.TRENDLINE", group: "LINES", defaultLabel: "Standard Trendline", description: "2-point trendline tool" },
  { key: "lines.RAY", group: "LINES", defaultLabel: "Ray", description: "2-point forward ray tool" },
  { key: "lines.EXTENDED", group: "LINES", defaultLabel: "Extended Line", description: "2-point bidirectional extended line tool" },
  { key: "lines.HORIZONTAL", group: "LINES", defaultLabel: "Horizontal Line", description: "Horizontal price line tool" },
  { key: "lines.VERTICAL", group: "LINES", defaultLabel: "Vertical Line", description: "Vertical time line tool" },
  { key: "lines.CROSSHAIR", group: "LINES", defaultLabel: "Precision Crosshair", description: "Precision Crosshair toggle button" },
  { key: "lines.DELETE_SELECTED", group: "LINES", defaultLabel: "Delete Selected", description: "Delete selected line button" },
  { key: "lines.DELETE_ALL", group: "LINES", defaultLabel: "Delete All", description: "Delete all lines in active lane button" },

  // Seeds Shelf Components
  { key: "seeds.HEADER", group: "SEEDS", defaultLabel: "3-TIER MANUAL SEEDS", description: "Seeds panel title header" },

  // Overlays Shelf Components
  { key: "overlays.sec.CHART_MODE", group: "OVERLAYS", defaultLabel: "CHART DISPLAY MODE", description: "Chart Display Mode section header" },
  { key: "overlays.mode.HYBRID_CANDLE_SWING", group: "OVERLAYS", defaultLabel: "Hybrid", description: "Hybrid Chart Display Mode button" },
  { key: "overlays.mode.CANDLESTICK", group: "OVERLAYS", defaultLabel: "Candlesticks", description: "Candlesticks Chart Display Mode button" },
  { key: "overlays.mode.OHLC_BAR", group: "OVERLAYS", defaultLabel: "OHLC Bars", description: "OHLC Bars Chart Display Mode button" },
  { key: "overlays.mode.SWING_STEP", group: "OVERLAYS", defaultLabel: "Swing Steps", description: "Swing Steps Chart Display Mode button" },
  { key: "overlays.sec.GANN_OVERLAYS", group: "OVERLAYS", defaultLabel: "GANN & CHART OVERLAYS", description: "Gann & Chart Overlays section header" },
  { key: "overlays.module.toggle-gann-swings-v2", group: "OVERLAYS", defaultLabel: "3-Day Swings", description: "Gann 3-Day Mechanical Swing Visualizer toggle" },
  { key: "overlays.sec.TREND_LINE", group: "OVERLAYS", defaultLabel: "Trend line", description: "Trend line section header in Overlays shelf" },
  { key: "overlays.trend.MECHANICAL_1D", group: "OVERLAYS", defaultLabel: "1-Day Mechanical Trend", description: "W.D. Gann 1-Day Mechanical Trend Line toggle" },
  { key: "overlays.trend.MECHANICAL_2D", group: "OVERLAYS", defaultLabel: "2-Day Mechanical Trend", description: "W.D. Gann 2-Day Mechanical Trend Line toggle" },
  { key: "overlays.trend.MECHANICAL_3D", group: "OVERLAYS", defaultLabel: "3-Day Mechanical Trend", description: "W.D. Gann 3-Day Mechanical Trend Line toggle" },
  { key: "overlays.trend.SWING_BALANCE", group: "OVERLAYS", defaultLabel: "Swing Balance (Time & ₹)", description: "W.D. Gann Swing Balancing Time + Price Points overlay toggle" },
  { key: "overlays.levels.RESISTANCE_SUPPORT", group: "OVERLAYS", defaultLabel: "Resistance & Support Line", description: "W.D. Gann Harmonic & Multiple Base Resistance & Support Line toggle" },
  { key: "overlays.DELETE_ALL", group: "OVERLAYS", defaultLabel: "Delete All Overlays", description: "Delete All Overlays button" },
  { key: "overlays.sec.AXIS_RULERS", group: "OVERLAYS", defaultLabel: "AXIS RULERS", description: "Axis Rulers section header" },
  { key: "overlays.axis.TOP", group: "OVERLAYS", defaultLabel: "Top", description: "Top Axis Ruler toggle" },
  { key: "overlays.axis.BTM", group: "OVERLAYS", defaultLabel: "Btm", description: "Bottom Axis Ruler toggle" },
  { key: "overlays.axis.LEFT", group: "OVERLAYS", defaultLabel: "Left", description: "Left Axis Ruler toggle" },
  { key: "overlays.axis.RIGHT", group: "OVERLAYS", defaultLabel: "Right", description: "Right Axis Ruler toggle" },
  { key: "overlays.axis.SOLID", group: "OVERLAYS", defaultLabel: "Solid Axes", description: "Solid Axes state label" },
  { key: "overlays.axis.TRANSPARENT", group: "OVERLAYS", defaultLabel: "Transparent Axes", description: "Transparent Axes state label" },

  // Transparent Sheet Components
  { key: "sheets.sec.GENERAL", group: "SHEETS", defaultLabel: "GENERAL OVERLAY SHEETS", description: "General Overlay Sheets section header" },
  { key: "sheets.SQ52", group: "SHEETS", defaultLabel: "Square of 52", description: "Square of 52 sheet toggle" },
  { key: "sheets.SQ90", group: "SHEETS", defaultLabel: "Square of 90", description: "Square of 90 sheet toggle" },
  { key: "sheets.SQ144", group: "SHEETS", defaultLabel: "Square of 144", description: "Square of 144 sheet toggle" },
  { key: "sheets.CIRCLE360", group: "SHEETS", defaultLabel: "Circle of 360", description: "Circle of 360 sheet toggle" },
  { key: "sheets.sec.PERMANENT", group: "SHEETS", defaultLabel: "PERMANENT CHART (N×N)", description: "Permanent Chart section header" },
  { key: "sheets.PERM_8", group: "SHEETS", defaultLabel: "8", description: "Permanent Chart 8×8 toggle" },
  { key: "sheets.PERM_9", group: "SHEETS", defaultLabel: "9", description: "Permanent Chart 9×9 toggle" },
  { key: "sheets.PERM_10", group: "SHEETS", defaultLabel: "10", description: "Permanent Chart 10×10 toggle" },
  { key: "sheets.PERM_12", group: "SHEETS", defaultLabel: "12", description: "Permanent Chart 12×12 toggle" },
  { key: "sheets.PERM_16", group: "SHEETS", defaultLabel: "16", description: "Permanent Chart 16×16 toggle" },
  { key: "sheets.PERM_19", group: "SHEETS", defaultLabel: "19", description: "Permanent Chart 19×19 toggle" },
  { key: "sheets.sec.MASTER360", group: "SHEETS", defaultLabel: "MASTER 360° CIRCLE CHART", description: "Master 360 Circle section header" },
  { key: "sheets.MASTER360", group: "SHEETS", defaultLabel: "Master Chart 360 Circle", description: "Master Chart 360 Circle toggle" },
  { key: "sheets.DELETE_OVERLAY", group: "SHEETS", defaultLabel: "Delete Overlay Sheet", description: "Delete active General/Permanent overlay sheet button" },
  { key: "sheets.DELETE_MASTER360", group: "SHEETS", defaultLabel: "Delete Master 360 Circle", description: "Delete active Master 360 Circle button" },
  { key: "sheets.DELETE_ALL", group: "SHEETS", defaultLabel: "Delete All Overlay Sheets", description: "Delete all active overlay sheets button" },

  // Time Cycles Components
  { key: "cycles.sec.XAXIS_MODE", group: "TIME_CYCLES", defaultLabel: "X-AXIS TIME DISPLAY", description: "X-Axis Time Display section header" },
  { key: "cycles.xaxis.T_PLUS_ONLY", group: "TIME_CYCLES", defaultLabel: "T+no Only", description: "X-Axis T+no Only display mode" },
  { key: "cycles.xaxis.CALENDAR_DATES", group: "TIME_CYCLES", defaultLabel: "Calendar", description: "X-Axis Calendar display mode" },
  { key: "cycles.sec.MASTER_TABLE", group: "TIME_CYCLES", defaultLabel: "TIME-CYCLE MASTER TABLE", description: "Time-Cycle Master Table section header" },
  { key: "cycles.cat.SEASONAL", group: "TIME_CYCLES", defaultLabel: "Solar Cardinal Dates", description: "Solar Cardinal Dates toggle row" },
  { key: "cycles.cat.LONG_DURATION", group: "TIME_CYCLES", defaultLabel: "Circle Degree Dates (° & 1/8)", description: "Circle Degree Dates toggle row" },
  { key: "cycles.cat.ANNIVERSARY", group: "TIME_CYCLES", defaultLabel: "Seed & Instrument Anniversaries", description: "Seed & Instrument Anniversaries toggle row" },
  { key: "cycles.sec.MONTHLY_IMPORTANT", group: "TIME_CYCLES", defaultLabel: "MONTHLY TIME PERIOD ZONE (1D)", description: "Monthly Time Period Zone section header" },
  { key: "cycles.monthly.CORE_10", group: "TIME_CYCLES", defaultLabel: "Core 10 Seasonal", description: "Core 10 Seasonal shaded push button" },
  { key: "cycles.monthly.FIXED_MONTHLY", group: "TIME_CYCLES", defaultLabel: "Monthly 1–15–EOM", description: "Monthly 1-15-EOM shaded push button" },
  { key: "cycles.monthly.FULL_12_MONTH", group: "TIME_CYCLES", defaultLabel: "Complete 12-Mo Table", description: "Complete 12-Month Table shaded push button" },

  // Time by Degrees Components (Standalone)
  { key: "tbd.HEADER", group: "TIME_BY_DEGREES", defaultLabel: "TIME BY DEGREES (SOLAR 360°)", description: "Time by Degrees popover header" },

  // Scaling Components
  { key: "scaling.sec.HARMONIC", group: "SCALING", defaultLabel: "SCALING (₹ / 1/8\" SQ)", description: "Harmonic Scales section header" },
  { key: "scaling.sec.AUTOFIT", group: "SCALING", defaultLabel: "SCALE LOCK MODE", description: "Scale Lock Mode section header" },
  { key: "scaling.AUTO_FIT_Y", group: "SCALING", defaultLabel: "Auto-Fit", description: "Auto-Fit Y toggle" },
  { key: "scaling.CENTER_NOW", group: "SCALING", defaultLabel: "Center Candles", description: "Center Visible Candles button" },
  { key: "scaling.sec.ZOOM", group: "SCALING", defaultLabel: "ISOTROPIC ZOOM & FRAMING", description: "Isotropic Zoom section header" },
];

const CONTROL_ZERO_WIDTH_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\uFEFF]+/g;

export function getMaxLabelLengthForKey(key: string): number {
  return key.startsWith("frontline.") ? 24 : 48;
}

export function sanitizeMenuLabel(key: string, raw: string): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw.replace(CONTROL_ZERO_WIDTH_RE, "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  return cleaned.slice(0, getMaxLabelLengthForKey(key));
}

const STORAGE_KEY = "gann_custom_menu_labels_v1";
const DEFAULT_MAP: Record<string, string> = Object.fromEntries(
  MENU_LABEL_DEFINITIONS.map((d) => [d.key, d.defaultLabel])
);

type Listener = () => void;

class MenuLabelRegistryClass {
  private overrides: Record<string, string> = {};
  private listeners = new Set<Listener>();
  private hasHydratedFromDesktop = false;
  private hasLocalMutation = false;
  private deletedKeys = new Set<string>();
  private wasResetAll = false;

  constructor() {
    this.overrides = this.loadFromStorage();
    this.setupDesktopBridgeSync();
  }

  private sanitizeMap(raw: unknown): Record<string, string> {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === "string") {
        const val = sanitizeMenuLabel(k, v);
        if (val.length > 0) {
          clean[k] = val;
        }
      }
    }
    return clean;
  }

  private loadFromStorage(): Record<string, string> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      return this.sanitizeMap(JSON.parse(raw));
    } catch {
      // ignore storage read errors
    }
    return {};
  }

  private saveToLocalStorage(): void {
    try {
      if (Object.keys(this.overrides).length === 0) {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.overrides));
      }
    } catch {
      // ignore storage write errors
    }
  }

  private saveToDesktopBridge(): void {
    if (typeof window === "undefined") return;
    const saver = window.pywebview?.api?.save_menu_labels;
    if (typeof saver === "function") {
      void saver({ ...this.overrides }).catch(() => {
        // ignore desktop bridge save errors
      });
    }
  }

  private setupDesktopBridgeSync(): void {
    if (typeof window === "undefined") return;

    const tryHydrate = async () => {
      if (this.hasHydratedFromDesktop) return;
      const loader = window.pywebview?.api?.load_menu_labels;
      if (typeof loader !== "function") return;
      this.hasHydratedFromDesktop = true;
      try {
        const res = await loader();
        if (res && res.success && res.labels) {
          const diskLabels = this.sanitizeMap(res.labels);
          if (this.hasLocalMutation) {
            if (this.wasResetAll) {
              // User explicitly reset all labels before hydration — keep only post-reset edits (P1-6)
              this.overrides = { ...this.overrides };
            } else {
              const filteredDisk: Record<string, string> = {};
              for (const [dk, dv] of Object.entries(diskLabels)) {
                if (!this.deletedKeys.has(dk)) {
                  filteredDisk[dk] = dv;
                }
              }
              this.overrides = { ...filteredDisk, ...this.overrides };
            }
            this.deletedKeys.clear();
            this.wasResetAll = false;
            this.saveToLocalStorage();
            this.saveToDesktopBridge();
          } else if (Object.keys(diskLabels).length === 0 && Object.keys(this.overrides).length > 0) {
            // Migrate pre-existing localStorage labels up to fresh disk JSON (P2-3)
            this.saveToDesktopBridge();
          } else {
            this.overrides = diskLabels;
            this.saveToLocalStorage();
          }
          this.emit();
        }
      } catch {
        this.hasHydratedFromDesktop = false;
      }
    };

    // 1. Immediate attempt if pywebview is already injected
    void tryHydrate();

    // 2. Listen for PyWebView readiness event (tryHydrate merges & saves any local mutations safely — Phase A)
    window.addEventListener("pywebviewready", () => {
      void tryHydrate();
    });

    // 3. Fallback retries in case pywebviewready fired before module registration
    setTimeout(() => void tryHydrate(), 300);
    setTimeout(() => void tryHydrate(), 1200);
  }

  private persist(): void {
    this.hasLocalMutation = true;
    this.saveToLocalStorage();
    this.saveToDesktopBridge();
  }

  private emit(): void {
    for (const l of this.listeners) {
      l();
    }
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getDefaultLabel(key: string, fallback?: string): string {
    return DEFAULT_MAP[key] ?? fallback ?? key;
  }

  public getLabel(key: string, fallback?: string): string {
    const custom = this.overrides[key];
    if (custom && custom.trim().length > 0) return custom;
    return this.getDefaultLabel(key, fallback);
  }

  public hasCustomLabel(key: string): boolean {
    return typeof this.overrides[key] === "string" && this.overrides[key].trim().length > 0;
  }

  public getAllOverrides(): Record<string, string> {
    return { ...this.overrides };
  }

  public getCustomCount(): number {
    return Object.keys(this.overrides).length;
  }

  /**
   * Commits a confirmed rename. If the new label matches the default label, clears the override.
   * Never touches chart Undo/Redo history.
   */
  public setLabel(key: string, nextLabel: string, fallbackDefault?: string): boolean {
    const trimmed = sanitizeMenuLabel(key, nextLabel);
    if (!trimmed) return false;
    const def = this.getDefaultLabel(key, fallbackDefault);
    if (trimmed === def) {
      if (!(key in this.overrides)) return false;
      delete this.overrides[key];
      if (!this.hasHydratedFromDesktop) this.deletedKeys.add(key);
    } else {
      if (this.overrides[key] === trimmed) return false;
      this.overrides[key] = trimmed;
      this.deletedKeys.delete(key);
    }
    this.persist();
    this.emit();
    return true;
  }

  public resetLabel(key: string): boolean {
    if (!(key in this.overrides)) return false;
    delete this.overrides[key];
    if (!this.hasHydratedFromDesktop) this.deletedKeys.add(key);
    this.persist();
    this.emit();
    return true;
  }

  public resetAll(): boolean {
    if (Object.keys(this.overrides).length === 0) return false;
    this.overrides = {};
    if (!this.hasHydratedFromDesktop) {
      this.wasResetAll = true;
      this.deletedKeys.clear();
    }
    this.persist();
    this.emit();
    return true;
  }
}

export const MenuLabelRegistry = new MenuLabelRegistryClass();

/**
 * React hook subscribing to custom menu & component label overrides.
 */
export function useMenuLabels() {
  const [, setVersion] = useState(0);

  useEffect(() => {
    return MenuLabelRegistry.subscribe(() => setVersion((v) => v + 1));
  }, []);

  return {
    getLabel: (key: string, fallback?: string) => MenuLabelRegistry.getLabel(key, fallback),
    getDefaultLabel: (key: string, fallback?: string) => MenuLabelRegistry.getDefaultLabel(key, fallback),
    hasCustomLabel: (key: string) => MenuLabelRegistry.hasCustomLabel(key),
    customCount: MenuLabelRegistry.getCustomCount(),
    overrides: MenuLabelRegistry.getAllOverrides(),
  };
}
