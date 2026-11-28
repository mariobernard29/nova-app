package com.novahealth.background

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.content.ContextCompat

/** Restarts background sync after a reboot or an app update, if the user had it on. */
class NovaBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    if (!NovaSyncService.prefs(context).getBoolean("enabled", false)) return
    try {
      ContextCompat.startForegroundService(context, Intent(context, NovaSyncService::class.java))
    } catch (e: Exception) {
      Log.w("NovaBootReceiver", "could not restart background sync", e)
    }
  }
}
