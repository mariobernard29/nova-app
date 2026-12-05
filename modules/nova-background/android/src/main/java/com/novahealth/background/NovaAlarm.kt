package com.novahealth.background

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import androidx.core.app.NotificationCompat

/**
 * Sleep-planner alarms on the phone:
 *  - at the start of the smart wake window, an exact alarm-clock alarm starts the foreground service,
 *    which runs the JS smart-wake task (it watches the band and rings when you are in light sleep);
 *  - at the latest wake time, a second alarm rings the phone no matter what (the safety net).
 * Ringing = an insistent notification on an alarm-usage channel (alarm volume, loops until stopped),
 * with a full-screen intent so it shows over the lock screen.
 */
object NovaAlarm {
  private const val TAG = "NovaAlarm"
  private const val CHANNEL_ID = "nova_alarm"
  const val NOTIFICATION_ID = 4626
  const val ACTION_RING = "com.novahealth.background.RING"
  const val ACTION_STOP = "com.novahealth.background.STOP_RING"

  private fun am(ctx: Context) = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager

  fun canScheduleExact(ctx: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am(ctx).canScheduleExactAlarms()

  fun openExactAlarmSettings(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    try {
      ctx.startActivity(
        Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + ctx.packageName))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    } catch (e: Exception) {
      Log.w(TAG, "exact alarm settings unavailable", e)
    }
  }

  private fun openAppIntent(ctx: Context, code: Int): PendingIntent? =
    ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.let {
      it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      PendingIntent.getActivity(ctx, code, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

  private fun ringIntent(ctx: Context) = PendingIntent.getBroadcast(
    ctx, 10, Intent(ctx, NovaAlarmReceiver::class.java).setAction(ACTION_RING),
    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
  )

  private fun smartIntent(ctx: Context, windowEndMs: Long): PendingIntent {
    val i = Intent(ctx, NovaSyncService::class.java)
      .setAction(NovaSyncService.ACTION_SMART)
      .putExtra("windowEnd", windowEndMs)
    val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) PendingIntent.getForegroundService(ctx, 11, i, flags)
    else PendingIntent.getService(ctx, 11, i, flags)
  }

  /** Alarm-clock alarms are exact, survive Doze and show the clock icon in the status bar. */
  private fun setClock(ctx: Context, atMs: Long, op: PendingIntent) {
    am(ctx).setAlarmClock(AlarmManager.AlarmClockInfo(atMs, openAppIntent(ctx, 12)), op)
  }

  /** Replaces the planned wake-up. Returns false when exact alarms are not allowed (Android 12+ setting). */
  fun schedule(ctx: Context, windowStartMs: Long, wakeMs: Long, smart: Boolean, ringPhone: Boolean): Boolean {
    cancel(ctx)
    if (!canScheduleExact(ctx)) return false
    val now = System.currentTimeMillis()
    if (smart && wakeMs > now && windowStartMs < wakeMs) setClock(ctx, maxOf(windowStartMs, now + 5_000), smartIntent(ctx, wakeMs))
    if (ringPhone && wakeMs > now) setClock(ctx, wakeMs, ringIntent(ctx))
    NovaSyncService.prefs(ctx).edit().putLong("wakeAt", wakeMs).apply()
    return true
  }

  fun cancel(ctx: Context) {
    am(ctx).cancel(ringIntent(ctx))
    am(ctx).cancel(smartIntent(ctx, 0))
    NovaSyncService.prefs(ctx).edit().remove("wakeAt").apply()
  }

  /** Cancels only the latest-time ring (the smart wake-up already rang). */
  fun cancelFallbackRing(ctx: Context) = am(ctx).cancel(ringIntent(ctx))

  private fun ensureChannel(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(CHANNEL_ID) != null) return
    val sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
      ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
    nm.createNotificationChannel(
      NotificationChannel(CHANNEL_ID, "Alarma de despertar", NotificationManager.IMPORTANCE_HIGH).apply {
        description = "Suena a tu hora de despertar del planificador de sueño."
        setSound(sound, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
        enableVibration(true)
        vibrationPattern = longArrayOf(0, 800, 600, 800, 600)
        setBypassDnd(true)
        lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
      },
    )
  }

  fun ring(ctx: Context, title: String, text: String) {
    ensureChannel(ctx)
    val stop = PendingIntent.getBroadcast(
      ctx, 13, Intent(ctx, NovaAlarmReceiver::class.java).setAction(ACTION_STOP),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val n = NotificationCompat.Builder(ctx, CHANNEL_ID)
      .setSmallIcon(ctx.applicationInfo.icon)
      .setContentTitle(title)
      .setContentText(text)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setFullScreenIntent(openAppIntent(ctx, 14), true)
      .setContentIntent(openAppIntent(ctx, 15))
      .setDeleteIntent(stop)
      .setAutoCancel(true)
      .setOngoing(true)
      .addAction(0, "Detener", stop)
      .build()
    n.flags = n.flags or android.app.Notification.FLAG_INSISTENT
    (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NOTIFICATION_ID, n)
    NovaSyncService.prefs(ctx).edit().putBoolean("ringing", true).putLong("rangAt", System.currentTimeMillis()).apply()
  }

  fun stop(ctx: Context) {
    (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIFICATION_ID)
    NovaSyncService.prefs(ctx).edit().putBoolean("ringing", false).apply()
  }

  fun isRinging(ctx: Context) = NovaSyncService.prefs(ctx).getBoolean("ringing", false)
}

/** Fires the latest-time ring and handles "Detener". */
class NovaAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      NovaAlarm.ACTION_RING -> NovaAlarm.ring(context, "Buenos días", "Es tu hora de despertar.")
      NovaAlarm.ACTION_STOP -> NovaAlarm.stop(context)
    }
  }
}
