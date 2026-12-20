export {
  GANN_ANGLE_COLOR_MAP,
  STEEP_ANGLE_KEYS,
  BALANCE_ANGLE_KEYS,
  SLOW_ANGLE_KEYS,
  ALL_PRESET_ANGLE_KEYS,
  CUSTOM_RATIO_FALLBACK_COLOR,
  WEAK_MAGNET_RADIUS_PX,
  ANGLE_HIT_RADIUS_PX,
  makeRatioKey,
  formatAngleLabel,
  getAngleColor,
  parseRatioSpec,
  clampAngleScale,
  sanitizeCustomAngle,
  sanitizeCustomAnglesList,
  resolveAngleDisplayCol,
  computeCustomAngleEndpoint,
  resolveAngleAnchorPreview,
  hitTestCustomAngles,
} from "./CustomAngleEngine";

export { CustomAnglePanel } from "./CustomAnglePanel";

export type {
  SteepAngleKey,
  BalanceAngleKey,
  SlowAngleKey,
  PresetAngleKey,
  AngleRatioSpec,
  CustomAngleTrend,
  AngleSnapMode,
  AngleLatchType,
  CustomGannAngle,
  AngleAnchorPreview,
  AngleHitResult,
} from "./CustomAngleEngine";
