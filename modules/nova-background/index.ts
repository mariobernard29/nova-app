/**
 * Background sync (Android): foreground service + periodic Headless JS task; sleep-planner alarms.
 * iOS relies on the bluetooth-central background mode and BLE events instead; this module is a no-op there and on web.
 */
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

interface NovaBackgroundNative {
  start(intervalMinutes: number, title: string, text: string): void;
  stop(): void;
  isRunning(): boolean;
  isEnabled(): boolean;
  updateNotification(text: string): void;
  lastTickAt(): number;
  scheduleTickIn(seconds: number): void;
  isIgnoringBatteryOptimizations(): boolean;
  openBatterySettings(): void;
  scheduleWake(windowStartMs: number, wakeMs: number, smart: boolean, ringPhone: boolean): boolean;
  cancelWake(): void;
  cancelFallbackRing(): void;
  ringNow(title: string, text: string): void;
  stopRinging(): void;
  isRinging(): boolean;
  canScheduleExactAlarms(): boolean;
  openExactAlarmSettings(): void;
  smartWakeDone(): void;
}

const native = Platform.OS === 'android' ? requireOptionalNativeModule<NovaBackgroundNative>('NovaBackground') : null;

export const backgroundSupported = native !== null;

export const NovaBackground = {
  start: (intervalMinutes: number, title: string, text: string) => native?.start(intervalMinutes, title, text),
  stop: () => native?.stop(),
  isRunning: () => native?.isRunning() ?? false,
  isEnabled: () => native?.isEnabled() ?? false,
  updateNotification: (text: string) => native?.updateNotification(text),
  lastTickAt: () => native?.lastTickAt() ?? 0,
  /** Dev/testing: next background tick in `seconds`. */
  scheduleTickIn: (seconds: number) => native?.scheduleTickIn(seconds),
  isIgnoringBatteryOptimizations: () => native?.isIgnoringBatteryOptimizations() ?? true,
  openBatterySettings: () => native?.openBatterySettings(),

  // ---- sleep planner (phone alarm + smart wake window)
  /** Exact alarms: smart task at the window start, phone ring at the latest wake time. False if not allowed. */
  scheduleWake: (windowStart: Date, wake: Date, smart: boolean, ringPhone: boolean) =>
    native?.scheduleWake(windowStart.getTime(), wake.getTime(), smart, ringPhone) ?? false,
  cancelWake: () => native?.cancelWake(),
  cancelFallbackRing: () => native?.cancelFallbackRing(),
  ringNow: (title: string, text: string) => native?.ringNow(title, text),
  stopRinging: () => native?.stopRinging(),
  isRinging: () => native?.isRinging() ?? false,
  canScheduleExactAlarms: () => native?.canScheduleExactAlarms() ?? true,
  openExactAlarmSettings: () => native?.openExactAlarmSettings(),
  smartWakeDone: () => native?.smartWakeDone(),
};
