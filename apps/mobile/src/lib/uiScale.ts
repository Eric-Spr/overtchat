import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

type NativeUiScale = {
  getScale(): number;
  setScaleAndRestart(percent: number): boolean;
};

/** The interface sizes Settings offers, in percent; 100 is the system's. */
export const UI_SCALE_STEPS = [80, 90, 100, 110, 120, 130, 140, 150] as const;
export type UiScalePercent = (typeof UI_SCALE_STEPS)[number];

// Android only (modules/ui-scale). iOS sets a text size per app in Control
// Center. A build from before the module has no setting.
const native =
  Platform.OS === "android"
    ? requireOptionalNativeModule<NativeUiScale>("OvertChatUiScale")
    : null;

function isStep(value: unknown): value is UiScalePercent {
  return UI_SCALE_STEPS.includes(value as UiScalePercent);
}

export function uiScaleSupported(): boolean {
  return native != null;
}

/** The size the app runs at. */
export function currentUiScale(): UiScalePercent {
  const percent = native?.getScale();
  return isStep(percent) ? percent : 100;
}

/**
 * Saves a size and restarts the app with it. Returns only when that failed,
 * with false; the app keeps its current size.
 */
export function applyUiScale(percent: UiScalePercent): boolean {
  if (!native || !isStep(percent)) return false;
  return native.setScaleAndRestart(percent);
}
