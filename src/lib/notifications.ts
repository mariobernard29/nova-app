/**
 * Local notifications (expo-notifications): low-battery alerts, bedtime reminders and, on iOS, the phone
 * side of the planner alarm. No remote push. No-op on web.
 */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const supported = Platform.OS !== 'web';

export const CHANNEL = { device: 'nova_device', reminders: 'nova_reminders', wake: 'nova_wake' } as const;
const PREFIX = { bedtime: 'nova-bedtime-', wake: 'nova-wake-' };

let ready: Promise<void> | null = null;

/** Creates the Android channels (required before the permission prompt on Android 13+) and the handler. */
export function initNotifications(): Promise<void> {
  if (!supported) return Promise.resolve();
  ready ??= (async () => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL.device, {
        name: 'Tu pulsera',
        description: 'Batería baja y avisos de la pulsera.',
        // eslint-disable-next-line import/namespace -- re-exported enum the import plugin cannot follow
        importance: Notifications.AndroidImportance.HIGH,
      });
      await Notifications.setNotificationChannelAsync(CHANNEL.reminders, {
        name: 'Recordatorios de sueño',
        description: 'Hora de prepararte para dormir.',
        // eslint-disable-next-line import/namespace -- re-exported enum the import plugin cannot follow
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
  })().catch((e) => console.warn('[notifications]', e));
  return ready;
}

export async function notificationsAllowed(): Promise<boolean> {
  if (!supported) return false;
  const p = await Notifications.getPermissionsAsync();
  // eslint-disable-next-line import/namespace -- re-exported enum the import plugin cannot follow
  return p.granted || p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

export async function requestNotifications(): Promise<boolean> {
  if (!supported) return false;
  await initNotifications();
  if (await notificationsAllowed()) return true;
  const p = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  return p.granted;
}

export async function notifyNow(title: string, body: string, channel: string = CHANNEL.device): Promise<void> {
  if (!supported || !(await notificationsAllowed())) return;
  await initNotifications();
  await Notifications.scheduleNotificationAsync({
    content: { title, body, sound: true },
    trigger: Platform.OS === 'android' ? { channelId: channel } : null,
  });
}

async function cancelPrefix(prefix: string) {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    all.filter((n) => n.identifier.startsWith(prefix)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

/** Replaces the weekly bedtime reminders. `weekday` is 0 = Monday … 6 = Sunday. */
export async function scheduleBedtimeReminders(list: { weekday: number; at: { hour: number; minute: number } }[], body: string) {
  if (!supported) return;
  await initNotifications();
  await cancelPrefix(PREFIX.bedtime);
  if (list.length === 0 || !(await notificationsAllowed())) return;
  for (const r of list) {
    await Notifications.scheduleNotificationAsync({
      identifier: `${PREFIX.bedtime}${r.weekday}`,
      content: { title: 'Hora de prepararte para dormir', body, sound: true },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday: ((r.weekday + 1) % 7) + 1, // expo: 1 = Sunday … 7 = Saturday
        hour: r.at.hour,
        minute: r.at.minute,
        channelId: CHANNEL.reminders,
      },
    });
  }
}

/** iOS: a notification with sound at the latest wake time (iOS gives apps no real alarm clock). */
export async function scheduleWakeNotification(at: Date | null) {
  if (Platform.OS !== 'ios') return;
  await cancelPrefix(PREFIX.wake);
  if (!at || !(await notificationsAllowed())) return;
  await Notifications.scheduleNotificationAsync({
    identifier: `${PREFIX.wake}${at.getTime()}`,
    content: { title: 'Buenos días', body: 'Es tu hora de despertar.', sound: true, interruptionLevel: 'timeSensitive' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
  });
}
