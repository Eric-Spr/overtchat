const { withMainActivity, withMainApplication } = require("expo/config-plugins");

// The interface size in Settings › Appearance scales the whole app on Android
// by changing the density it runs at (modules/ui-scale). The density has to be
// in place before anything is drawn or measured, so the application and the
// activity take their context from UiScale.wrap, and React Native's display
// metrics are corrected before the activity starts, once `super.onCreate` has
// created the surface (which reads the display again), after every layout and
// after every configuration change. At 100% every call returns without
// changing anything.
//
// Expo runs the MainActivity edits of the plugin listed last first. This
// plugin is listed before withAndroidTabletRotation, so it finds that plugin's
// onConfigurationChanged and adds its call to it.

const UI_SCALE = "expo.modules.uiscale.UiScale";

const APPLICATION_CONTEXT = `
  // Added by plugins/withAndroidUiScale.js: the interface size chosen in the
  // app's settings.
  override fun attachBaseContext(base: android.content.Context) {
    super.attachBaseContext(${UI_SCALE}.wrap(base))
  }
`;

const ACTIVITY_CONTEXT = `
  // Added by plugins/withAndroidUiScale.js: the interface size chosen in the
  // app's settings.
  override fun attachBaseContext(newBase: android.content.Context) {
    super.attachBaseContext(${UI_SCALE}.wrap(newBase))
  }
`;

const ACTIVITY_CONFIGURATION = `
  // Added by plugins/withAndroidUiScale.js.
  override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
    super.onConfigurationChanged(newConfig)
    ${UI_SCALE}.afterConfigurationChanged(this)
  }
`;

const APPLICATION_START =
  /class MainApplication\s*:\s*Application\(\)\s*,\s*ReactApplication\s*\{\n/;
const ACTIVITY_START = /class MainActivity\s*:\s*ReactActivity\(\)\s*\{\n/;
const SUPER_ON_CREATE_LINE = /^([ \t]*)super\.onCreate\([^\n]*\)\n/m;
const SUPER_ON_CONFIGURATION_CHANGED =
  /^([ \t]*)super\.onConfigurationChanged\((\w+)\)\n/m;

function shapeError(file, plugin = "withAndroidUiScale") {
  return new Error(
    `${plugin}: ${file} no longer has the shape this plugin edits. Update plugins/withAndroidUiScale.js.`,
  );
}

/** Adds the scaled context to MainApplication.kt. */
function addApplicationScale(source) {
  if (source.includes(`${UI_SCALE}.wrap`)) return source;
  if (!APPLICATION_START.test(source) || /fun attachBaseContext\(/.test(source))
    throw shapeError("MainApplication.kt");
  return source.replace(
    APPLICATION_START,
    (line) => `${line}${APPLICATION_CONTEXT}\n`,
  );
}

/** Adds the scaled context and the display metrics fix to MainActivity.kt. */
function addActivityScale(source) {
  if (source.includes(`${UI_SCALE}.wrap`)) return source;
  if (
    !ACTIVITY_START.test(source) ||
    !SUPER_ON_CREATE_LINE.test(source) ||
    /fun attachBaseContext\(/.test(source)
  )
    throw shapeError("MainActivity.kt");
  const hasConfigurationChanged = /fun onConfigurationChanged\(/.test(source);
  if (hasConfigurationChanged && !SUPER_ON_CONFIGURATION_CHANGED.test(source))
    throw shapeError("MainActivity.kt");
  let next = source.replace(
    SUPER_ON_CREATE_LINE,
    (line, indent) =>
      `${indent}${UI_SCALE}.syncReactNative(this)\n${line}${indent}${UI_SCALE}.keepReactNativeInSync(this)\n`,
  );
  next = hasConfigurationChanged
    ? next.replace(
        SUPER_ON_CONFIGURATION_CHANGED,
        (line, indent) =>
          `${line}${indent}${UI_SCALE}.afterConfigurationChanged(this)\n`,
      )
    : next.replace(ACTIVITY_START, (line) => `${line}${ACTIVITY_CONFIGURATION}`);
  return next.replace(ACTIVITY_START, (line) => `${line}${ACTIVITY_CONTEXT}\n`);
}

function withAndroidUiScale(config) {
  config = withMainApplication(config, (next) => {
    if (next.modResults.language !== "kt")
      throw new Error("withAndroidUiScale: MainApplication is not Kotlin.");
    next.modResults.contents = addApplicationScale(next.modResults.contents);
    return next;
  });
  return withMainActivity(config, (next) => {
    if (next.modResults.language !== "kt")
      throw new Error("withAndroidUiScale: MainActivity is not Kotlin.");
    next.modResults.contents = addActivityScale(next.modResults.contents);
    return next;
  });
}

module.exports = withAndroidUiScale;
module.exports.addApplicationScale = addApplicationScale;
module.exports.addActivityScale = addActivityScale;
