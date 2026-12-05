package com.novahealth.background

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class NovaBackgroundModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context not available")

  override fun definition() = ModuleDefinition {
    Name("NovaBackground")

    Function("start") { intervalMinutes: Int, title: String, text: String ->
      NovaSyncService.start(context, intervalMinutes, title, text)
    }

    Function("stop") { NovaSyncService.stop(context) }

    Function("isRunning") { NovaSyncService.running }

    Function("isEnabled") { NovaSyncService.prefs(context).getBoolean("enabled", false) }

    Function("updateNotification") { text: String -> NovaSyncService.updateText(context, text) }

    Function("scheduleTickIn") { seconds: Int -> NovaSyncService.scheduleTickIn(context, seconds) }

    Function("lastTickAt") { NovaSyncService.prefs(context).getLong("lastTickAt", 0L).toDouble() }

    Function("scheduleWake") { windowStartMs: Double, wakeMs: Double, smart: Boolean, ringPhone: Boolean ->
      NovaAlarm.schedule(context, windowStartMs.toLong(), wakeMs.toLong(), smart, ringPhone)
    }

    Function("cancelWake") { NovaAlarm.cancel(context) }

    Function("cancelFallbackRing") { NovaAlarm.cancelFallbackRing(context) }

    Function("ringNow") { title: String, text: String -> NovaAlarm.ring(context, title, text) }

    Function("stopRinging") { NovaAlarm.stop(context) }

    Function("isRinging") { NovaAlarm.isRinging(context) }

    Function("canScheduleExactAlarms") { NovaAlarm.canScheduleExact(context) }

    Function("openExactAlarmSettings") { NovaAlarm.openExactAlarmSettings(context) }

    Function("smartWakeDone") { NovaSyncService.stopIfDisabled(context) }

    Function("isIgnoringBatteryOptimizations") {
      (context.getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(context.packageName)
    }

    /** Opens the system list where the user can exempt NŌVA from battery optimization. */
    Function("openBatterySettings") {
      try {
        context.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      } catch (e: Exception) {
        context.startActivity(
          Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.packageName))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
      }
    }
  }
}
