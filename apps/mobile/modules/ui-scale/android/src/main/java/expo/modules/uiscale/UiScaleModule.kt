package expo.modules.uiscale

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class UiScaleModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("OvertChatUiScale")

    /** The size in use, in percent. */
    Function("getScale") {
      val context = appContext.reactContext ?: return@Function UiScale.DEFAULT_PERCENT
      UiScale.activePercent(context)
    }

    /**
     * Saves a size and restarts the app with it. Returns false, and keeps the
     * app running, when the size cannot be saved or there is nothing to restart.
     */
    Function("setScaleAndRestart") { percent: Int ->
      val activity = appContext.currentActivity ?: return@Function false
      val launch =
          activity.packageManager.getLaunchIntentForPackage(activity.packageName)
              ?: return@Function false
      if (!UiScale.save(activity, percent)) return@Function false
      // The density is fixed when the process starts, so start a new one.
      activity.startActivity(Intent.makeRestartActivityTask(launch.component))
      Runtime.getRuntime().exit(0)
      true
    }
  }
}
