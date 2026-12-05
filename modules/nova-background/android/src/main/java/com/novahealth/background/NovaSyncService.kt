package com.novahealth.background

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.facebook.react.HeadlessJsTaskService

/**
 * Foreground service (type connectedDevice) that keeps the process (and with it the BLE link to the
 * band) alive while NŌVA is in the background, and wakes up every N minutes with an inexact,
 * Doze-friendly alarm to run the JS sync task through Headless JS.
 */
class NovaSyncService : Service() {
  companion object {
    private const val TAG = "NovaSyncService"
    private const val CHANNEL_ID = "nova_sync"
    private const val NOTIFICATION_ID = 4625
    const val ACTION_START = "com.novahealth.background.START"
    const val ACTION_TICK = "com.novahealth.background.TICK"
    const val ACTION_SMART = "com.novahealth.background.SMART_WAKE"
    private const val PREFS = "nova_background"

    @Volatile
    var running = false
      private set

    fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun start(ctx: Context, intervalMinutes: Int, title: String, text: String) {
      prefs(ctx).edit()
        .putBoolean("enabled", true)
        .putInt("interval", intervalMinutes.coerceIn(15, 240))
        .putString("title", title)
        .putString("text", text)
        .apply()
      ContextCompat.startForegroundService(ctx, Intent(ctx, NovaSyncService::class.java).setAction(ACTION_START))
    }

    fun stop(ctx: Context) {
      prefs(ctx).edit().putBoolean("enabled", false).apply()
      (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(tickIntent(ctx))
      ctx.stopService(Intent(ctx, NovaSyncService::class.java))
    }

    /** After a smart wake-up: keep running only if background sync is on. */
    fun stopIfDisabled(ctx: Context) {
      if (!prefs(ctx).getBoolean("enabled", false)) ctx.stopService(Intent(ctx, NovaSyncService::class.java))
    }

    fun updateText(ctx: Context, text: String) {
      prefs(ctx).edit().putString("text", text).apply()
      if (running) {
        (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NOTIFICATION_ID, build(ctx))
      }
    }

    /** Dev/testing: fire the next tick in `seconds` instead of waiting for the interval. */
    fun scheduleTickIn(ctx: Context, seconds: Int) {
      (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).setAndAllowWhileIdle(
        AlarmManager.ELAPSED_REALTIME_WAKEUP,
        SystemClock.elapsedRealtime() + seconds.coerceAtLeast(5) * 1000L,
        tickIntent(ctx),
      )
    }

    private fun tickIntent(ctx: Context): PendingIntent {
      val i = Intent(ctx, NovaSyncService::class.java).setAction(ACTION_TICK)
      val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
      return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        PendingIntent.getForegroundService(ctx, 0, i, flags)
      } else {
        PendingIntent.getService(ctx, 0, i, flags)
      }
    }

    private fun build(ctx: Context): Notification {
      val p = prefs(ctx)
      val open = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.let {
        PendingIntent.getActivity(ctx, 1, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      }
      return NotificationCompat.Builder(ctx, CHANNEL_ID)
        .setSmallIcon(ctx.applicationInfo.icon)
        .setContentTitle(p.getString("title", "NŌVA"))
        .setContentText(p.getString("text", "Sincronizando con tu pulsera"))
        .setContentIntent(open)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setSilent(true)
        .setPriority(NotificationCompat.PRIORITY_LOW)
        .setCategory(NotificationCompat.CATEGORY_SERVICE)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .build()
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      nm.createNotificationChannel(
        NotificationChannel(CHANNEL_ID, "Sincronización con la pulsera", NotificationManager.IMPORTANCE_LOW).apply {
          description = "Mantiene la conexión con tu pulsera para sincronizar en segundo plano."
          setShowBadge(false)
        },
      )
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val smart = intent?.action == ACTION_SMART
    if (!smart && !prefs(this).getBoolean("enabled", false)) {
      stopSelf()
      return START_NOT_STICKY
    }
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(NOTIFICATION_ID, build(this), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
      } else {
        startForeground(NOTIFICATION_ID, build(this))
      }
    } catch (e: Exception) {
      // e.g. Bluetooth permission revoked, or a background-start restriction.
      Log.w(TAG, "startForeground failed", e)
      stopSelf()
      return START_NOT_STICKY
    }
    running = true
    if (prefs(this).getBoolean("enabled", false)) scheduleNext()
    when (intent?.action) {
      ACTION_SMART -> runSyncTask("smart-wake", intent.getLongExtra("windowEnd", 0L))
      ACTION_START -> Unit // the app is open; it syncs on its own
      ACTION_TICK -> runSyncTask("background")
      else -> runSyncTask("restart") // restarted by the system (START_STICKY) or after boot
    }
    return START_STICKY
  }

  private fun scheduleNext() {
    val minutes = prefs(this).getInt("interval", 30)
    val am = getSystemService(Context.ALARM_SERVICE) as AlarmManager
    am.setAndAllowWhileIdle(
      AlarmManager.ELAPSED_REALTIME_WAKEUP,
      SystemClock.elapsedRealtime() + minutes * 60_000L,
      tickIntent(this),
    )
  }

  private fun runSyncTask(trigger: String, windowEnd: Long = 0L) {
    prefs(this).edit().putLong("lastTickAt", System.currentTimeMillis()).apply()
    try {
      HeadlessJsTaskService.acquireWakeLockNow(this)
      startService(Intent(this, NovaSyncTaskService::class.java).putExtra("trigger", trigger).putExtra("windowEnd", windowEnd))
    } catch (e: Exception) {
      Log.w(TAG, "could not start sync task", e)
    }
  }

  override fun onDestroy() {
    running = false
    super.onDestroy()
  }
}
