import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { getConfig } from "expo/config";
import { AndroidConfig, compileModsAsync } from "expo/config-plugins";
import { describe, expect, it } from "vitest";

const { addRotationRule } = createRequire(import.meta.url)(
  "../plugins/withAndroidTabletRotation.js",
) as { addRotationRule: (source: string) => string };

// The parts of Expo's MainActivity.kt template the plugin relies on.
const MAIN_ACTIVITY = `package com.overtchat.mobile

import android.os.Build
import android.os.Bundle

import com.facebook.react.ReactActivity

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }

  override fun getMainComponentName(): String = "main"
}
`;

describe("the Android tablet rotation plugin", () => {
  it("lets Android size the launch window before the phone-only portrait lock", async () => {
    const projectRoot = fileURLToPath(new URL("..", import.meta.url));
    const { exp } = getConfig(projectRoot, { isModdedConfig: true });
    // Prebuild registers Expo's orientation mod after the app's plugins.
    const result = await compileModsAsync(
      AndroidConfig.Orientation.withOrientation(exp),
      {
        projectRoot,
        platforms: ["android"],
        introspect: true,
        ignoreExistingNativeFiles: true,
      },
    );
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(
      result._internal?.modResults.android.manifest,
    );
    expect(activity.$["android:screenOrientation"]).toBe("unspecified");
    expect(result.orientation).toBe("portrait");
  });

  it("decides the orientation before the activity is created", () => {
    const patched = addRotationRule(MAIN_ACTIVITY);
    expect(patched).toContain(
      "    applyOrientationForScreenSize()\n    super.onCreate(null)",
    );
    expect(patched).toContain("private fun applyOrientationForScreenSize()");
    expect(patched).toContain(
      "android.content.res.Resources.getSystem().configuration.smallestScreenWidthDp",
    );
    expect(patched).not.toContain("maximumWindowMetrics");
    expect(patched).toContain("override fun onConfigurationChanged(");
  });

  it("changes nothing the second time", () => {
    const patched = addRotationRule(MAIN_ACTIVITY);
    expect(addRotationRule(patched)).toBe(patched);
  });

  it("fails the build when the template has changed shape", () => {
    expect(() =>
      addRotationRule(MAIN_ACTIVITY.replace("super.onCreate(null)", "")),
    ).toThrow(/MainActivity\.kt/);
    expect(() =>
      addRotationRule(
        MAIN_ACTIVITY.replace(
          "  override fun getMainComponentName",
          "  override fun onConfigurationChanged(c: android.content.res.Configuration) {}\n\n  override fun getMainComponentName",
        ),
      ),
    ).toThrow(/MainActivity\.kt/);
  });
});
