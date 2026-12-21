package expo.modules.uiscale

import android.app.Activity
import android.content.Context
import android.content.res.Configuration
import android.os.Handler
import android.os.Looper
import android.util.DisplayMetrics
import com.facebook.react.uimanager.DisplayMetricsHolder
import kotlin.math.roundToInt

/**
 * The interface size chosen in OvertChat's settings, the way Android's own
 * display size works, but for this app alone. The app runs at a changed screen
 * density, so every size in dp, text included, grows or shrinks by the same
 * factor and layouts reflow to the width that leaves.
 *
 * plugins/withAndroidUiScale.js wires this into MainApplication and
 * MainActivity. At 100% nothing is changed.
 */
object UiScale {
  private const val PREFERENCES = "overtchat.uiScale"
  private const val KEY = "percent"
  const val DEFAULT_PERCENT = 100

  /** The sizes the settings offer, in percent. */
  val STEPS = (80..150 step 10).toList()

  // The size this process started with. A size saved later applies only after
  // a restart, so everything in this process agrees on one density.
  @Volatile private var active: Int? = null

  private fun stored(context: Context): Int {
    val percent =
        context
            .getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
            .getInt(KEY, DEFAULT_PERCENT)
    return if (percent in STEPS) percent else DEFAULT_PERCENT
  }

  /** The size in use, in percent. */
  fun activePercent(context: Context): Int =
      active ?: stored(context).also { active = it }

  /** Saves a size for the next start. */
  fun save(context: Context, percent: Int): Boolean {
    if (percent !in STEPS) return false
    return context
        .getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
        .edit()
        .putInt(KEY, percent)
        .commit()
  }

  /** A context whose resources use the scaled density, or [base] at 100%. */
  @JvmStatic
  fun wrap(base: Context): Context {
    val percent = activePercent(base)
    if (percent == DEFAULT_PERCENT) return base
    // An empty configuration overrides only the density; theme, orientation
    // and font size keep following the system.
    val override = Configuration()
    override.densityDpi =
        (base.resources.configuration.densityDpi * percent / 100f).roundToInt()
    return base.createConfigurationContext(override)
  }

  /**
   * React Native lays a screen out with the density of the activity's
   * resources but measures text with the density of the physical display
   * (`getRealMetrics`). Hand it the scaled density as well, or text and layout
   * disagree by the scale and text clips.
   */
  @JvmStatic
  @Suppress("DEPRECATION") // scaledDensity, as React Native itself sets it
  fun syncReactNative(context: Context) {
    val app = context.applicationContext
    if (activePercent(app) == DEFAULT_PERCENT) return
    DisplayMetricsHolder.initDisplayMetrics(app)
    val scaled = app.resources.displayMetrics
    val screen = DisplayMetrics()
    screen.setTo(DisplayMetricsHolder.getScreenDisplayMetrics())
    screen.density = scaled.density
    screen.densityDpi = scaled.densityDpi
    screen.scaledDensity = scaled.scaledDensity
    DisplayMetricsHolder.setScreenDisplayMetrics(screen)
  }

  /**
   * React Native reads the display again after a configuration change (a
   * rotation, a theme switch, a fold). Correct it once that has run.
   */
  @JvmStatic
  fun afterConfigurationChanged(context: Context) {
    val app = context.applicationContext
    if (activePercent(app) == DEFAULT_PERCENT) return
    Handler(Looper.getMainLooper()).post { syncReactNative(app) }
  }

  /**
   * React Native also reads the display when `super.onCreate` creates its
   * surface (`ReactRootView.init`) and when a layout finds the screen rotated,
   * and each time puts the physical density back. Touches are then turned
   * into points with another density than the layout uses: a press lands
   * beside its button by the scale and does nothing. Correct it once the
   * surface exists, and after every layout, once React Native's own layout
   * listener has run.
   */
  @JvmStatic
  fun keepReactNativeInSync(activity: Activity) {
    val app = activity.applicationContext
    if (activePercent(app) == DEFAULT_PERCENT) return
    syncReactNative(app)
    val decor = activity.window.decorView
    decor.viewTreeObserver.addOnGlobalLayoutListener {
      decor.post { if (!inSync(app)) syncReactNative(app) }
    }
  }

  private fun inSync(app: Context): Boolean =
      try {
        DisplayMetricsHolder.getScreenDisplayMetrics().density ==
            app.resources.displayMetrics.density
      } catch (_: IllegalStateException) {
        // Not read yet: reading it now gives it the scaled density.
        false
      }
}
