/**
 * The Headless JS task that the Android foreground service runs every ~30 min (and after a restart).
 * It shares the app's JS runtime when the app is alive, or boots the stores itself after a cold start.
 */
import { NovaBackground } from '../../modules/nova-background';
import { smartWakeTask } from './smartWake';
import { useAlarms } from '@/stores/alarmStore';
import { useDevice } from '@/stores/deviceStore';
import { useSync } from '@/stores/syncStore';

const CONNECT_WAIT_MS = 45_000;

const hhmm = (d = new Date()) => d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });

function waitFor(cond: () => boolean, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (cond()) return resolve(true);
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (cond()) {
        clearInterval(iv);
        resolve(true);
      } else if (Date.now() - t0 > timeoutMs) {
        clearInterval(iv);
        resolve(false);
      }
    }, 500);
  });
}

export async function backgroundSyncTask(data?: { trigger?: string; windowEnd?: number }): Promise<void> {
  const trigger = data?.trigger ?? 'background';
  if (trigger === 'smart-wake') return smartWakeTask(data?.windowEnd || Date.now() + 30 * 60_000);
  try {
    await useDevice.getState().init();
    await useSync.getState().init();
    await useAlarms.getState().load(); // keeps the band alarms and the planner schedule current
    const device = useDevice.getState();
    if (!device.remembered) return;

    if (device.status !== 'connected') {
      if (device.status !== 'connecting') void device.reconnectNow();
      const ok = await waitFor(() => useDevice.getState().status === 'connected', CONNECT_WAIT_MS);
      if (!ok) {
        NovaBackground.updateNotification(`Pulsera fuera de alcance · ${hhmm()}`);
        return;
      }
    }

    // A sync may already be running (on connect); wait for it instead of starting another.
    await waitFor(() => useSync.getState().status === 'idle', 120_000);
    const last = useSync.getState().last;
    const r = last && Date.now() - last.at < 60_000 ? null : await useSync.getState().syncNow(trigger);
    const status = r?.status ?? useSync.getState().last?.status;
    NovaBackground.updateNotification(
      status === 'ok' || status === 'partial'
        ? `Sincronizado a las ${hhmm()}${status === 'partial' ? ' (parcial)' : ''}`
        : `Conectada · ${hhmm()}`,
    );
  } catch (e) {
    NovaBackground.updateNotification(`Error al sincronizar · ${hhmm()}`);
    console.warn('[NovaBackgroundSync]', e);
  }
}
