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
 * Points per CSS pixel in a WebView. Android's WebView keeps the display's
 * density when the app runs at another size, so a page reports its height in
 * smaller units than the app's points. 1 when both densities agree.
 */
export function webViewPointsPerCssPixel(
  webPixelRatio: unknown,
  appPixelRatio: number,
): number {
  if (
    typeof webPixelRatio !== "number" ||
    !Number.isFinite(webPixelRatio) ||
    webPixelRatio <= 0 ||
    !(appPixelRatio > 0)
  )
    return 1;
  const ratio = webPixelRatio / appPixelRatio;
  return Math.abs(ratio - 1) < 0.01 ? 1 : ratio;
}

/**
 * Saves a size and restarts the app with it. Returns only when that failed,
 * with false; the app keeps its current size.
 */
export function applyUiScale(percent: UiScalePercent): boolean {
  if (!native || !isStep(percent)) return false;
  return native.setScaleAndRestart(percent);
}
