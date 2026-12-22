import { RefObject } from "react";
import { useGridState, ActiveToolbarPanel } from "../../store/useGridState";
import { clearScriptWorkspace } from "../../utils/scriptWorkspacePersistence";
import {
  LineToolType,
  ActiveLineDrawTool,
  MeasurementScaleMode,
  getDefaultLineColor,
  getLineToolLabel,
  isLineVisibleOnTimeframe,
} from "../line-tools";
import { MenuBarUISupport } from "./MenuBarUISupport";

export type FrontlineShelfId =
  | "TIMEFRAME"
  | "TOOLS"
  | "LINES"
  | "SEEDS"
  | "OVERLAYS"
  | "SHEETS"
  | "TIME_CYCLES"
  | "TIME_BY_DEGREES"
  | "SCALING";

export interface LineToolMenuItem {
  id: LineToolType;
  icon: string;
  label: string;
  shortLabel: string;
  color: string;
  activeBg: string;
  desc: string;
}

export const LINE_TOOL_MENU_ITEMS: readonly LineToolMenuItem[] = [
  {
    id: "TRENDLINE",
    icon: "╱",
    label: getLineToolLabel("TRENDLINE"),
    shortLabel: "Trendline",
    color: getDefaultLineColor("TRENDLINE"),
    activeBg: "#CCFBF1",
    desc: "2-point finite trendline segment in Quadrant I (price >= 0)",
  },
  {
    id: "RAY",
    icon: "↗",
    label: getLineToolLabel("RAY"),
    shortLabel: "Ray",
    color: getDefaultLineColor("RAY"),
    activeBg: "#EDE9FE",
    desc: "2-point ray starting at Anchor A and projecting forward through B in Quadrant I (price >= 0)",
  },
  {
    id: "EXTENDED",
    icon: "⤢",
    label: getLineToolLabel("EXTENDED"),
    shortLabel: "Extended",
    color: getDefaultLineColor("EXTENDED"),
    activeBg: "#FFEDD5",
    desc: "2-point line extended both backward and forward across Quadrant I (price >= 0)",
  },
  {
    id: "HORIZONTAL",
    icon: "─",
    label: getLineToolLabel("HORIZONTAL"),
    shortLabel: "Horizontal",
    color: getDefaultLineColor("HORIZONTAL"),
    activeBg: "#DBEAFE",
    desc: "1-click horizontal price line across Quadrant I (price >= 0)",
  },
  {
    id: "VERTICAL",
    icon: "│",
    label: getLineToolLabel("VERTICAL"),
    shortLabel: "Vertical",
    color: getDefaultLineColor("VERTICAL"),
    activeBg: "#FEF3C7",
    desc: "1-click vertical time line across Quadrant I (+x >= 0)",
  },
];

export type ToolsSubShelfId = "DRAWING_ANCHOR" | "ANALYSIS";

export interface FrontlineShelfSpec {
  id: FrontlineShelfId;
  icon: string;
  label: string;
  title: string;
  accentColor: string;
  activeBg: string;
}

export interface ToolsSubShelfSpec {
  id: ToolsSubShelfId;
  icon: string;
  label: string;
  desc: string;
}

/**
 * Tier 1 (Frontline Tools) declarative metadata for Shelf Mode.
 */
export const FRONTLINE_SHELF_SPECS: FrontlineShelfSpec[] = [
  {
    id: "TIMEFRAME",
    icon: "⏱",
    label: "TF",
    title: "Timeframe Shelf: Switch Chart Timeframe (1M, 1W, 1D, 1H, 15m, 10m, 8m, 6m, 5m, 4m, 2m, 1m & Custom)",
    accentColor: "#1B5E20",
    activeBg: "#E8F5E9",
  },
  {
    id: "TOOLS",
    icon: "🛠",
    label: "Tools",
    title: "Tools Draw-Down Shelf: (a) Drawing & Anchor, (b) Analysis Tools",
    accentColor: "#1B5E20",
    activeBg: "#E8F5E9",
  },
  {
    id: "LINES",
    icon: "╱",
    label: "Lines",
    title: "Independent Line Tools: Standard Trendline, Ray, Extended Line, Horizontal Line, Vertical Line & Precision Crosshair (Quadrant I)",
    accentColor: "#0F766E",
    activeBg: "#CCFBF1",
  },
  {
    id: "SEEDS",
    icon: "📍",
    label: "Seeds",
    title: "3-Tier Manual Seeds: Historic (1M→1D), Intermediate (1W→1D) & Intraday (→1m) with dynamic per-TF visibility",
    accentColor: "#1B5E20",
    activeBg: "#E8F5E9",
  },
  {
    id: "OVERLAYS",
    icon: "🗂",
    label: "Overlays",
    title: "Overlays Shelf: Hybrid, Candlesticks, OHLC Bars, Swing Steps, 3-Day Swings & Axis Rulers",
    accentColor: "#1B5E20",
    activeBg: "#E8F5E9",
  },
  {
    id: "SHEETS",
    icon: "🪟",
    label: "Transparent Sheet",
    title: "Transparent Sheet Shelf: General Overlays (52/90/144/Circle 360), Permanent Charts (8–19), Master 360° Circle Chart, Tiling & Opacity",
    accentColor: "#0F766E",
    activeBg: "#CCFBF1",
  },
  {
    id: "TIME_CYCLES",
    icon: "🗓",
    label: "Time Period",
    title: "Time Period Shelf: Master Time-Cycle Table, Day-Range Shading & Two-Mode Custom Dates",
    accentColor: "#6D28D9",
    activeBg: "#F3E8FF",
  },
  {
    id: "TIME_BY_DEGREES",
    icon: "☉",
    label: "TBD",
    title: "Time by Degrees (Standalone): Solar Ecliptic 360° & 1-Day=1° Time Projections from Birth or Swing Anchors",
    accentColor: "#0369A1",
    activeBg: "#E0F2FE",
  },
  {
    id: "SCALING",
    icon: "⚖️",
    label: "Scaling",
    title: "Scaling Shelf: Gann Harmonic Scales, Custom ₹/sq Lock, Auto-Fit & Isotropic Zoom",
    accentColor: "#1B5E20",
    activeBg: "#E8F5E9",
  },
];

/**
 * Tier 2 (Draw-Down Sub-Shelves under Tools):
 * (a) Drawing & Anchor Tools, (b) Analysis Tools.
 */
export const TOOLS_SUBSHELF_SPECS: ToolsSubShelfSpec[] = [
  {
    id: "DRAWING_ANCHOR",
    icon: "✏️",
    label: "Drawing & Anchor",
    desc: "Custom Gann Angles (8*1–1*8)",
  },
  {
    id: "ANALYSIS",
    icon: "📊",
    label: "Analysis Tools",
    desc: "Modular Analysis Actions, Auto-Fit Slice & Vault Series Helpers",
  },
];

const DROPDOWN_SHELVES = new Set<ActiveToolbarPanel>([
  "TIMEFRAME",
  "TOOLS",
  "LINES",
  "SEEDS",
  "OVERLAYS",
  "SHEETS",
  "TIME_CYCLES",
  "TIME_BY_DEGREES",
  "SCALING",
]);

/**
 * Dedicated Menu Bar Controller — Single Source of Truth for the Two-Tier Shelf Mode UI.
 *
 * Centralizes:
 * - Tier 1 (Frontline) -> Tier 2 (Draw-Down Shelf) state transitions
 * - Strict mutual auto-close across all shelves, modals, and tool drawers
 * - Global outside-click & Escape dismissal without mutating seeds, overlays, or Undo stack
 * - Cross-tool Undo execution
 */
class MenuBarControllerClass {
  /** Dedicated UI Support Team attached directly to the controller. */
  public readonly ui = MenuBarUISupport;
  private toastDismissTimer: ReturnType<typeof setTimeout> | null = null;

  private showActionToast(text: string): void {
    const store = useGridState.getState();
    store.setVaultSyncBadge({
      visible: true,
      text,
      timestamp: Date.now(),
    });
    if (this.toastDismissTimer !== null) {
      clearTimeout(this.toastDismissTimer);
    }
    this.toastDismissTimer = setTimeout(() => {
      const curr = useGridState.getState().vaultSyncBadge;
      if (curr.visible && curr.text === text) {
        useGridState.getState().setVaultSyncBadge({
          visible: false,
          text: "",
          timestamp: Date.now(),
        });
      }
      this.toastDismissTimer = null;
    }, 2400);
  }

  public showToast(text: string): void {
    this.showActionToast(text);
  }

  public getActivePanel(): ActiveToolbarPanel {
    return useGridState.getState().activeToolbarPanel;
  }

  public isFrontlineOpen(shelf: FrontlineShelfId): boolean {
    return useGridState.getState().activeToolbarPanel === shelf;
  }

  /**
   * Toggles a Frontline shelf. Opening a new shelf automatically closes any previously open
   * shelf, modal (SutraScale), or side drawer (Custom Angles).
   */
  public toggleFrontline(shelf: FrontlineShelfId): void {
    useGridState.getState().toggleToolbarPanel(shelf);
  }

  /**
   * Opens any specific panel/modal/drawer exclusively, closing all others.
   */
  public openPanel(panel: ActiveToolbarPanel): void {
    useGridState.getState().setActiveToolbarPanel(panel);
  }

  /**
   * Closes all open shelves, modals, and tool drawers without mutating chart state or Undo history.
   */
  public closeAll(): void {
    useGridState.getState().closeAllToolbarPanels();
  }

  /**
   * Toggle the Resistance & Support Line overlay without mutating Undo/Redo history.
   */
  public toggleHarmonicResistance(forceState?: boolean): void {
    const store = useGridState.getState();
    const next = typeof forceState === "boolean" ? forceState : !store.showHarmonicResistance;
    store.setShowHarmonicResistance(next);
    this.showActionToast(
      next ? "📏 Resistance & Support Line active" : "📏 Resistance & Support Line OFF"
    );
  }

  /**
   * Arm the chart Magnet Anchor Picker for Resistance & Support Line and close open dropdowns.
   */
  public armHarmonicResistancePicker(): void {
    const store = useGridState.getState();
    if (!store.showHarmonicResistance) {
      store.setShowHarmonicResistance(true);
    }
    store.setHarmonicResistancePickArmed(true);
    store.closeAllToolbarPanels();
    this.showActionToast("🧲 Pick Anchor: click any High/Low or Trend vertex (Esc to cancel)");
  }

  /**
   * Independent Line Tools Controller Actions (Standard Trendline, Horizontal Line, Vertical Line).
   * Arming/disarming never pollutes Undo/Redo; adding/removing/clearing lines is recorded in Undo/Redo.
   */
  public getActiveLineTool(): ActiveLineDrawTool {
    return useGridState.getState().activeLineTool;
  }

  public toggleLineTool(tool: LineToolType): void {
    const store = useGridState.getState();
    const next: ActiveLineDrawTool = store.activeLineTool === tool ? "NONE" : tool;
    store.setActiveLineTool(next);
  }

  /**
   * Selects a Measurement Scale mode (Pure Price ₹, Pure Time, or Price + Time) and
   * immediately arms a measurement line tool so clicking on the chart draws right away:
   * - If no line tool is armed ("NONE"), arms "TRENDLINE" (2-point measurement line)
   *   and closes the Lines dropdown.
   * - If a line tool is already armed, keeps it armed in the new mode and closes the dropdown.
   * Never mutates Undo/Redo history.
   */
  public selectMeasurementScale(mode: MeasurementScaleMode): void {
    const store = useGridState.getState();
    store.setMeasurementScaleMode(mode);
    const modeLabel =
      mode === "PRICE"
        ? "Pure Price (₹)"
        : mode === "TIME"
        ? "Pure Time"
        : "Price + Time";
    if (store.activeLineTool === "NONE") {
      const competingToolActive =
        store.isAngleDrawMode ||
        Boolean(store.activeTieredSeedPick) ||
        store.activeSeedTool !== "NONE" ||
        Boolean(store.activeCustomSeedPick);
      if (competingToolActive) {
        // Scale applies to Line Tools only; never hijack an armed Angle/Seed tool
        this.showActionToast(`📏 ${modeLabel} saved for Line Tools`);
        return;
      }
      store.setActiveLineTool("TRENDLINE");
      this.showActionToast(`📏 ${modeLabel} — Click 2 points on chart to draw`);
    } else {
      store.closeAllToolbarPanels();
      const armed = store.activeLineTool;
      if (armed === "HORIZONTAL") {
        this.showActionToast(`📏 ${modeLabel} saved (Horizontal Line always shows its ₹ axis)`);
      } else if (armed === "VERTICAL") {
        this.showActionToast(`📏 ${modeLabel} saved (Vertical Line always shows its Time axis)`);
      } else {
        this.showActionToast(`📏 ${modeLabel} active for ${getLineToolLabel(armed)}`);
      }
    }
  }

  public disarmLineTool(): void {
    useGridState.getState().setActiveLineTool("NONE");
  }

  public removeSelectedLine(): void {
    const store = useGridState.getState();
    if (!store.selectedLineId) return;
    store.deleteLineDrawing(store.selectedLineId);
    this.showActionToast("🗑 Removed selected line");
  }

  public clearAllLines(): void {
    const store = useGridState.getState();
    const activeTf = store.timePerUnit || "1D";
    const count = store.lineDrawings.filter((l) => isLineVisibleOnTimeframe(l, activeTf)).length;
    if (count === 0) return;
    store.clearAllLineDrawings();
    this.closeAll();
    this.showActionToast(`🧹 Cleared ${count} line${count > 1 ? "s" : ""}`);
  }

  /**
   * Executes transactional Undo (Ctrl+Z) from the Frontline bar and surfaces a toast confirmation.
   */
  public executeUndo(): string | null {
    this.closeAll();
    const store = useGridState.getState();
    const undone = store.undoLastChange();
    if (undone) {
      this.showActionToast(`↩ Undid: ${undone}`);
    }
    return undone;
  }

  /**
   * Executes transactional Redo (Ctrl+Y / Ctrl+Shift+Z) from the Frontline bar and surfaces a toast confirmation.
   */
  public executeRedo(): string | null {
    this.closeAll();
    const store = useGridState.getState();
    const redone = store.redoLastChange();
    if (redone) {
      this.showActionToast(`↪ Redid: ${redone}`);
    }
    return redone;
  }

  /**
   * Resets ONLY the currently active script back to a pristine pure bar graph
   * (all tools, overlays, time cycles, angles, and seeds OFF) and removes only
   * that script's saved workspace without touching any other instrument.
   */
  public resetActiveScriptToPureBarGraph(symbol: string): void {
    const cleanSym = (symbol || "NIFTY 50").trim();
    clearScriptWorkspace(cleanSym);
    const store = useGridState.getState();
    const activeSym = (store.activeSymbol || "NIFTY 50").trim().toUpperCase();
    if (cleanSym.toUpperCase() === activeSym) {
      store.resetWorkspaceToPureBarGraph();
      store.fitViewportToActiveCandles();
    }
    this.showActionToast(`🧼 Reset ${cleanSym} to Pure Bar Graph`);
  }

  /**
   * Attaches centralized outside-click and Escape dismissal listeners for the active shelf.
   * Returns a cleanup function for React useEffect.
   */
  public attachDismissListeners(
    containerRef: RefObject<HTMLElement | null>
  ): () => void {
    const handleOutsideClick = (e: MouseEvent) => {
      const active = useGridState.getState().activeToolbarPanel;
      if (active === "NONE") return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest?.("[data-rename-dialog]")) return;
      if (
        DROPDOWN_SHELVES.has(active) &&
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        this.closeAll();
      }
    };

    const handleEsc = (e: KeyboardEvent) => {
      const store = useGridState.getState();
      const active = store.activeToolbarPanel;
      if (active === "NONE") return;
      if (document.querySelector('[role="dialog"][aria-modal="true"], [data-rename-dialog]')) return;
      // Let inline <input>/<textarea> inside an open shelf or CustomAnglePanel handle Escape first (P0-6, P1-9)
      const focused = document.activeElement as HTMLElement | null;
      if (
        focused &&
        (focused.tagName === "INPUT" || focused.tagName === "TEXTAREA") &&
        (containerRef.current?.contains(focused) || Boolean(focused.closest?.("[data-angle-panel]")))
      ) {
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        // 2-step Esc for CustomAnglePanel: disarm Draw Mode first, close panel on second Esc (P0-6)
        if (active === "ANGLES" && store.isAngleDrawMode) {
          store.setAngleDrawMode(false);
          return;
        }
        this.closeAll();
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleEsc, true);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleEsc, true);
    };
  }
}

export const MenuBarController = new MenuBarControllerClass();
