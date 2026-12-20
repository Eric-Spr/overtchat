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
      `    super.onConfigurationChanged(newConfig)\n    ${UI_SCALE}.afterConfigurationChanged(this)`,
    );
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
