import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { addApplicationScale, addActivityScale } = require(
  "../plugins/withAndroidUiScale.js",
) as {
  addApplicationScale: (source: string) => string;
  addActivityScale: (source: string) => string;
};
const { addRotationRule } = require(
  "../plugins/withAndroidTabletRotation.js",
) as { addRotationRule: (source: string) => string };

// The parts of Expo's templates the plugin relies on.
const MAIN_APPLICATION = `package com.overtchat.mobile

import android.app.Application

class MainApplication : Application(), ReactApplication {

  override fun onCreate() {
    super.onCreate()
  }
}
`;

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

const UI_SCALE = "expo.modules.uiscale.UiScale";

describe("the Android interface size plugin", () => {
  it("gives the application the scaled context", () => {
    const patched = addApplicationScale(MAIN_APPLICATION);
    expect(patched).toContain("override fun attachBaseContext(base: android.content.Context)");
    expect(patched).toContain(`super.attachBaseContext(${UI_SCALE}.wrap(base))`);
  });

  it("gives the activity the scaled context and corrects React Native's metrics before it starts", () => {
    const patched = addActivityScale(MAIN_ACTIVITY);
    expect(patched).toContain(`super.attachBaseContext(${UI_SCALE}.wrap(newBase))`);
    expect(patched).toContain(
      `    ${UI_SCALE}.syncReactNative(this)\n    super.onCreate(null)`,
    );
    expect(patched).toContain(
      `    super.onCreate(null)\n    ${UI_SCALE}.keepReactNativeInSync(this)\n  }`,
    );
    expect(patched).toContain(
      `    super.onConfigurationChanged(newConfig)\n    ${UI_SCALE}.afterConfigurationChanged(this)`,
    );
  });

  // React Native reads the display again while `super.onCreate` creates its
  // surface, which put the physical density back: touches were converted with
  // another density than the layout, and presses missed their buttons.
  it("corrects React Native's metrics again once the surface exists, after the rotation rule", () => {
    const patched = addActivityScale(addRotationRule(MAIN_ACTIVITY));
    expect(patched.match(/keepReactNativeInSync\(this\)/g)).toHaveLength(1);
    expect(patched).toContain(
      [
        "    applyOrientationForScreenSize()",
        `    ${UI_SCALE}.syncReactNative(this)`,
        "    super.onCreate(null)",
        `    ${UI_SCALE}.keepReactNativeInSync(this)`,
        "  }",
      ].join("\n"),
    );
  });

  // The activity's resources follow the interface size, so measured with
  // them a tablet at 140% looked like a phone and was locked to portrait.
  // modules/ui-scale also scales the system's display metrics, for libraries
  // that convert with them; only the system's configuration stays physical.
  it("leaves the tablet check to the system's configuration, which the interface size does not change", () => {
    const patched = addActivityScale(addRotationRule(MAIN_ACTIVITY));
    const rule = patched.slice(
      patched.indexOf("private fun applyOrientationForScreenSize"),
      patched.indexOf("override fun onConfigurationChanged"),
    );
    expect(rule).toContain("android.content.res.Resources.getSystem().configuration");
    expect(rule).not.toMatch(/\bresources\.(displayMetrics|configuration)/);
    expect(rule).not.toContain("displayMetrics");
  });

  it("joins the tablet rotation plugin's configuration handler, which runs first", () => {
    const patched = addActivityScale(addRotationRule(MAIN_ACTIVITY));
    expect(patched.match(/fun onConfigurationChanged\(/g)).toHaveLength(1);
    expect(patched).toContain(
      `    super.onConfigurationChanged(newConfig)\n    ${UI_SCALE}.afterConfigurationChanged(this)\n    applyOrientationForScreenSize()`,
    );
    // The opposite order would give the activity two handlers; the rotation
    // plugin refuses it, so app.json must list this plugin first.
    expect(() => addRotationRule(addActivityScale(MAIN_ACTIVITY))).toThrow(
      /withAndroidTabletRotation/,
    );
  });

  it("changes nothing the second time", () => {
    const application = addApplicationScale(MAIN_APPLICATION);
    expect(addApplicationScale(application)).toBe(application);
    const activity = addActivityScale(addRotationRule(MAIN_ACTIVITY));
    expect(addActivityScale(activity)).toBe(activity);
  });

  it("fails the build when the templates have changed shape", () => {
    expect(() =>
      addApplicationScale(MAIN_APPLICATION.replace("Application(), ReactApplication", "Application()")),
    ).toThrow(/withAndroidUiScale/);
    expect(() =>
      addApplicationScale(
        MAIN_APPLICATION.replace(
          "  override fun onCreate()",
          "  override fun attachBaseContext(base: Context) {}\n  override fun onCreate()",
        ),
      ),
    ).toThrow(/withAndroidUiScale/);
    expect(() =>
      addActivityScale(MAIN_ACTIVITY.replace("super.onCreate(null)", "")),
    ).toThrow(/withAndroidUiScale/);
    expect(() =>
      addActivityScale(
        MAIN_ACTIVITY.replace(
          "  override fun getMainComponentName",
          "  override fun onConfigurationChanged(config: Configuration) {}\n  override fun getMainComponentName",
        ),
      ),
    ).toThrow(/withAndroidUiScale/);
  });
});
