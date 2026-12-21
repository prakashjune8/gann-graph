import { create } from "zustand";
import { Point2D, GridCoord } from "../types/gann";

/**
 * Isolated high-frequency cursor store (Phase C).
 * Keeps 60–120Hz mousemove cursor coordinates out of useGridState so toolbar,
 * overlays, and HUD components never re-evaluate ~150+ selectors per mouse event.
 */
interface CursorState {
  cursorScreen: Point2D;
  cursorWorld: Point2D;
  cursorGrid: GridCoord;
  setCursor: (screen: Point2D, world: Point2D, grid: GridCoord) => void;
}

export const useCursorStore = create<CursorState>((set) => ({
  cursorScreen: { x: 0, y: 0 },
  cursorWorld: { x: 0, y: 0 },
  cursorGrid: { col: 0, row: 0 },
  setCursor: (cursorScreen, cursorWorld, cursorGrid) =>
    set({ cursorScreen, cursorWorld, cursorGrid }),
}));
