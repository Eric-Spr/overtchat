const {
  AndroidConfig,
  withAndroidManifest,
  withMainActivity,
} = require("expo/config-plugins");

// A portrait manifest can put a tablet in a narrow compatibility window
// before MainActivity runs. Start unlocked on Android, then lock only phones
// before ReactActivity creates its views. Keep app.json's portrait setting
// for iPhones.
const ROTATION_RULE = `
  // Added by plugins/withAndroidTabletRotation.js.
  // Phones stay in portrait. A screen at least 600dp on its shortest side,
  // Android's own line between phones and tablets, may rotate. Measured with
  // the system's configuration: the app's density follows its interface size
  // (plugins/withAndroidUiScale.js), and so do the system's display metrics,
  // which modules/ui-scale aligns for libraries. Either would make a tablet
  // look like a phone.
  private fun applyOrientationForScreenSize() {
    val system = android.content.res.Resources.getSystem().configuration
    val shortestSideDp =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val bounds = windowManager.maximumWindowMetrics.bounds
        minOf(bounds.width(), bounds.height()) *
          android.util.DisplayMetrics.DENSITY_DEFAULT.toFloat() / system.densityDpi
      } else {
        system.smallestScreenWidthDp.toFloat()
      }
    val wanted =
      if (shortestSideDp >= 600f) {
        android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
      } else {
        android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
      }
    if (requestedOrientation != wanted) requestedOrientation = wanted
  }

  // A foldable changes screens while the app is open.
  override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
    super.onConfigurationChanged(newConfig)
    applyOrientationForScreenSize()
  }
`;

const CLASS_START = /class MainActivity\s*:\s*ReactActivity\(\)\s*\{\n/;
const SUPER_ON_CREATE = /^([ \t]*)super\.onCreate\(/m;

/** Adds the rule to MainActivity.kt. A template it cannot place the rule in fails the build. */
function addRotationRule(source) {
  if (source.includes("applyOrientationForScreenSize")) return source;
  if (
    !CLASS_START.test(source) ||
    !SUPER_ON_CREATE.test(source) ||
    /fun onConfigurationChanged\(/.test(source) ||
    !/^import android\.os\.Build$/m.test(source)
  ) {
    throw new Error(
      "withAndroidTabletRotation: MainActivity.kt no longer has the shape this plugin edits. Update plugins/withAndroidTabletRotation.js.",
    );
  }
  return source
    .replace(
      SUPER_ON_CREATE,
      (line, indent) => `${indent}applyOrientationForScreenSize()\n${line}`,
    )
    .replace(CLASS_START, (line) => `${line}${ROTATION_RULE}\n`);
}

function withAndroidTabletRotation(config) {
  config = withAndroidManifest(config, (next) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(
      next.modResults,
    );
    activity.$["android:screenOrientation"] = "unspecified";
    return next;
  });
  return withMainActivity(config, (next) => {
    if (next.modResults.language !== "kt") {
      throw new Error("withAndroidTabletRotation: MainActivity is not Kotlin.");
    }
    next.modResults.contents = addRotationRule(next.modResults.contents);
    return next;
  });
}

module.exports = withAndroidTabletRotation;
module.exports.addRotationRule = addRotationRule;
