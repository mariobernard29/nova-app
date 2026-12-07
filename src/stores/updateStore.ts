/**
 * App updates. JS changes: EAS Update (expo-updates) — checked at launch by the native side and again when the
 * app returns to the foreground; a downloaded update is applied on restart (banner) or next cold start.
 * Native changes: a new APK on GitHub Releases (features/updates/nativeUpdate.ts).
 * In dev builds / Expo Go / web, expo-updates is disabled and only the APK check runs.
 */
import * as Updates from 'expo-updates';
import { AppState, Linking, Platform } from 'react-native';
import { create } from 'zustand';

import { fetchLatestManifest, needsNewApk, type NativeManifest } from '@/features/updates/nativeUpdate';

/** Expo rate-limits update checks: at most one automatic check per this interval. */
const AUTO_CHECK_GAP_MS = 30 * 60 * 1000;

export const otaEnabled = Platform.OS !== 'web' && Updates.isEnabled;

interface UpdateState {
  checking: boolean;
  /** An OTA update was downloaded and is applied on restart. */
  pending: boolean;
  /** A newer APK exists (native change). */
  apk: NativeManifest | null;
  lastCheckedAt: number | null;
  error: string | null;
  init(): void;
  check(opts?: { manual?: boolean }): Promise<void>;
  restart(): Promise<void>;
  openApk(): Promise<void>;
}

let started = false;

export const useUpdates = create<UpdateState>((set, get) => ({
  checking: false,
  pending: false,
  apk: null,
  lastCheckedAt: null,
  error: null,

  init() {
    if (started) return;
    started = true;
    void get().check();
    AppState.addEventListener('change', (s) => {
      if (s === 'active') void get().check();
    });
  },

  async check(opts) {
    const { checking, lastCheckedAt } = get();
    if (checking) return;
    if (!opts?.manual && lastCheckedAt !== null && Date.now() - lastCheckedAt < AUTO_CHECK_GAP_MS) return;
    set({ checking: true, error: null });
    try {
      const [ota, manifest] = await Promise.all([
        otaEnabled
          ? Updates.checkForUpdateAsync().then(async (r) => (r.isAvailable ? (await Updates.fetchUpdateAsync()).isNew : false))
          : Promise.resolve(false),
        Platform.OS === 'android' ? fetchLatestManifest() : Promise.resolve(null),
      ]);
      set({
        pending: get().pending || ota,
        apk: needsNewApk(Updates.runtimeVersion, manifest) ? manifest : null,
        lastCheckedAt: Date.now(),
      });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e), lastCheckedAt: Date.now() });
    } finally {
      set({ checking: false });
    }
  },

  async restart() {
    if (otaEnabled) await Updates.reloadAsync();
  },

  async openApk() {
    const url = get().apk?.apkUrl;
    if (url) await Linking.openURL(url);
  },
}));

/** What's running, for Settings → Actualizaciones. */
export const runningUpdate = {
  channel: Updates.channel,
  runtimeVersion: Updates.runtimeVersion,
  updateId: Updates.updateId,
  createdAt: Updates.createdAt,
  embedded: Updates.isEmbeddedLaunch,
};
