package com.novahealth.background

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/** Runs the JS task registered as "NovaBackgroundSync" (src/background). JS timers run while it is active. */
class NovaSyncTaskService : HeadlessJsTaskService() {
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig {
    val data = Arguments.createMap().apply { putString("trigger", intent?.getStringExtra("trigger") ?: "background") }
    return HeadlessJsTaskConfig("NovaBackgroundSync", data, 4 * 60_000L, true)
  }
}
