/**
 * Shared Top-Right HUD Clearance Geometry (Phase D).
 * Single source of truth for the fixed 1/8-inch (x, y) corner readout box dimensions
 * so canvas labels, lines, and crosshair readouts never collide with the HUD.
 */
export interface HudRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const TOP_RIGHT_HUD_WIDTH = 328;
export const TOP_RIGHT_HUD_SINGLE_HEIGHT = 48;
export const TOP_RIGHT_HUD_STACKED_HEIGHT = 86;

export function getTopRightHudRect(
  viewportWidth: number,
  showTopAxis: boolean,
  showRightAxis: boolean,
  hasStackedOverlayCard = false
): HudRect {
  const rightOffset = showRightAxis ? 96 : 16;
  const topOffset = showTopAxis ? 34 : 8;
  const h = hasStackedOverlayCard ? TOP_RIGHT_HUD_STACKED_HEIGHT : TOP_RIGHT_HUD_SINGLE_HEIGHT;
  return {
    x: Math.max(0, viewportWidth - rightOffset - TOP_RIGHT_HUD_WIDTH),
    y: topOffset,
    w: TOP_RIGHT_HUD_WIDTH,
    h,
  };
}
