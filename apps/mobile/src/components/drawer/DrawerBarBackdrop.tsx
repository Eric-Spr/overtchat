import { BlurView } from "expo-blur";
import type { ComponentRef, RefObject } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useTheme } from "@/lib/theme";

/** How far the list fades out above the bar when it cannot be blurred. */
const FADE = 24;

/** Same rule as the sheet backdrop: Android blurs efficiently only from Android 12. */
const CAN_BLUR =
  Platform.OS === "ios" ||
  (Platform.OS === "android" && typeof Platform.Version === "number" && Platform.Version >= 31);

/** The list under the bar, wrapped in a `BlurTargetView`. */
export type DrawerBlurTarget = RefObject<ComponentRef<typeof View> | null>;

/**
 * Behind the floating start bar. Where the device can blur and the list is a
 * blur target, rows scrolling underneath show through frosted; otherwise the
 * sidebar's own colour, with the list fading into it just above.
 */
export function DrawerBarBackdrop({ blurTarget }: { blurTarget?: DrawerBlurTarget }) {
  const { colors, scheme } = useTheme();
  if (CAN_BLUR && blurTarget) {
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <BlurView
          blurTarget={blurTarget}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={scheme === "dark" ? 40 : 30}
          tint={scheme === "dark" ? "dark" : "light"}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.card, opacity: 0.55 }]}
        />
        <View
          style={[styles.edge, { backgroundColor: colors.border }]}
        />
      </View>
    );
  }
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height={FADE} style={styles.fade}>
        <Defs>
          <LinearGradient id="drawerBarFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.card} stopOpacity={0} />
            <Stop offset="1" stopColor={colors.card} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height={FADE} fill="url(#drawerBarFade)" />
      </Svg>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.card }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  fade: { position: "absolute", top: -FADE, left: 0, right: 0 },
  edge: { position: "absolute", top: 0, left: 0, right: 0, height: StyleSheet.hairlineWidth },
});
