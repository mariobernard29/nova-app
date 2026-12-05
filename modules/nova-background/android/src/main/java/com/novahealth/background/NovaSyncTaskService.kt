package com.novahealth.background

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/** Runs the JS task registered as "NovaBackgroundSync" (src/background). JS timers run while it is active. */
class NovaSyncTaskService : HeadlessJsTaskService() {
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig {
    val trigger = intent?.getStringExtra("trigger") ?: "background"
    val windowEnd = intent?.getLongExtra("windowEnd", 0L) ?: 0L
    val data = Arguments.createMap().apply {
      putString("trigger", trigger)
      putDouble("windowEnd", windowEnd.toDouble())
    }
    // The smart wake-up watches the band until the end of its window (plus a margin to ring and stop).
    val timeout = if (trigger == "smart-wake" && windowEnd > 0)
      (windowEnd - System.currentTimeMillis()).coerceIn(60_000L, 90 * 60_000L) + 10 * 60_000L
    else 4 * 60_000L
    return HeadlessJsTaskConfig("NovaBackgroundSync", data, timeout, true)
  }
}
