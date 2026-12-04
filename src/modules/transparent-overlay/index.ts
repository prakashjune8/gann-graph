export {
  GENERAL_SHEET_SPECS,
  OVERLAY_RAY_OPTIONS,
  DEFAULT_TRANSPARENT_OVERLAY_CONFIG,
  DEFAULT_CUSTOM_OVERLAY_PRESETS,
  loadSavedOverlayPresets,
  persistOverlayPresets,
  clampOverlayOpacity,
  resolveOverlayAnchor,
  renderTransparentOverlaySheet,
} from "./TransparentOverlayEngine";

export type {
  OverlaySheetMode,
  GeneralSheetType,
  OverlaySubdivision,
  OverlayAnchorSource,
  OverlayDirection,
  CustomOverlayPreset,
  TransparentOverlayConfig,
} from "./TransparentOverlayEngine";
