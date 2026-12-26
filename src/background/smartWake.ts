/**
 * Smart wake-up (Android, Headless JS): started by an exact alarm when the wake window opens.
 * Every ~2 min it reads ~45 s of live heart rate and the steps since the last check; as soon as you look
 * like you are in light sleep, the phone rings and the band rings its own alarm (button silences it).
 * If it never sees light sleep, the band's own alarm and the phone ring at the
 * latest wake time do the job.
 */
import { NovaBackground } from '../../modules/nova-background';
import { lightPhaseReason, sleepingBaseline } from '@/features/alarms/smartWake';
import { getHealthRepo } from '@/db';
import { useAlarms } from '@/stores/alarmStore';
import { useDevice } from '@/stores/deviceStore';

const LIVE_MS = 45_000;
const WARMUP_MS = 12_000;
const GAP_MS = 75_000;
/** How long after the band alarm minute we leave it on the band (it rings ~1 min; the button stops it). */
const BAND_RING_MS = 90_000;
const WAKE_MAX_MS = 4 * 60_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitConnected(timeoutMs: number) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const d = useDevice.getState();
    if (d.status === 'connected') return true;
    if (d.status !== 'connecting' && d.status !== 'reconnecting') void d.reconnectNow();
    await sleep(2000);
  }
  return false;
}

async function readLiveHr(): Promise<number[]> {
  const session = useDevice.getState().session();
  if (!session) return [];
  const t0 = Date.now();
  const bpm: number[] = [];
  const live = session.liveHeartRate((s) => {
    if (s.status === 'ok' && s.bpm > 0 && Date.now() - t0 > WARMUP_MS) bpm.push(s.bpm);
  });
  await sleep(LIVE_MS);
  await live.stop().catch(() => undefined);
  return bpm;
}

/**
 * Rings the phone and makes the band ring with its own alarm at the next whole minute (the Y25 vibrates
 * and its button silences it on the band; the press is not reported to the app). Then puts the normal
 * alarm list back, without today's planner alarm.
 */
async function wakeUp() {
  const { plan } = useAlarms.getState();
  if (plan.phoneSound) NovaBackground.ringNow('Buenos días', 'Te despertamos en sueño ligero.');
  const bandAt = plan.bandAlarm ? await useAlarms.getState().ringBandSoon() : null;
  const t0 = Date.now();
  // Keep the one-off band alarm in place until it has rung (and the phone until it is stopped).
  const bandDone = () => bandAt === null || Date.now() > bandAt + BAND_RING_MS;
  const phoneDone = () => !plan.phoneSound || (Date.now() - t0 > 3000 && !NovaBackground.isRinging());
  while (Date.now() - t0 < WAKE_MAX_MS && !(bandDone() && phoneDone())) await sleep(2000);
  NovaBackground.stopRinging();
  NovaBackground.cancelFallbackRing();
  await useAlarms.getState().skipPlanToday(); // drops the one-off alarm and today's planner alarm
}

export async function smartWakeTask(windowEnd: number): Promise<void> {
  try {
    await useDevice.getState().init();
    await useAlarms.getState().load();
    if (!useDevice.getState().remembered || !(await waitConnected(60_000))) return;

    const repo = await getHealthRepo();
    const nowS = Math.floor(Date.now() / 1000);
    const baseline = sleepingBaseline(repo.hrBetween(nowS - 9 * 3600, nowS).map((s) => s.bpm));

    let steps: number | null = null;
    const session = useDevice.getState().session();
    const off = session?.onEvent((e) => {
      if (e.event === 'live_activity') steps = e.steps;
    });
    let lastSteps: number | null = null;

    while (Date.now() < windowEnd - 60_000) {
      if (useDevice.getState().status !== 'connected' && !(await waitConnected(30_000))) break;
      const liveBpm = await readLiveHr();
      const stepsDelta = steps !== null && lastSteps !== null ? Math.max(0, steps - lastSteps) : 0;
      lastSteps = steps;
      const reason = lightPhaseReason({ liveBpm, baselineBpm: baseline, stepsDelta });
      if (reason) {
        off?.();
        await wakeUp();
        return;
      }
      await sleep(GAP_MS);
    }
    off?.();
    // Window over without light sleep: the band alarm and the phone ring at the latest time take over.
  } catch (e) {
    console.warn('[SmartWake]', e);
  } finally {
    await useAlarms
      .getState()
      .applySchedules()
      .catch(() => undefined); // next night
    NovaBackground.smartWakeDone();
  }
}
