/**
 * Account + cloud (M6). The cloud is optional: without an account NŌVA works 100 % on the phone.
 * Signing in records the cloud consent; every band sync is followed by a cloud sync.
 */
import type { Session } from '@supabase/supabase-js';
import { AppState, Share } from 'react-native';
import { create } from 'zustand';

import { cloudSync, type CloudSyncState } from '@/cloud/sync';
import { supabaseCloud } from '@/cloud/supabaseApi';
import { getHealthRepo, wipeHealthData } from '@/db';
import { JournalRepo } from '@/db/journalRepo';
import { MetricsRepo } from '@/db/metricsRepo';
import { kv } from '@/lib/kv';
import { cloudConfigured, supabase } from '@/lib/supabase';

import { useProfile } from './profileStore';

const CONSENT_VERSION = '2026-12';
const stateKey = (userId: string) => `cloud.state.${userId}`;

interface AuthState {
  ready: boolean;
  configured: boolean;
  email: string | null;
  userId: string | null;
  cloud: 'idle' | 'syncing';
  lastCloudSync: number | null;
  error: string | null;

  init(): Promise<void>;
  signUp(email: string, password: string): Promise<'signed_in' | 'confirm_email' | null>;
  signIn(email: string, password: string): Promise<boolean>;
  signOut(): Promise<void>;
  syncCloud(): Promise<void>;
  exportData(): Promise<void>;
  deleteAccount(): Promise<boolean>;
  wipeLocal(): Promise<void>;
}

let initPromise: Promise<void> | null = null;

function friendly(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
  if (/email not confirmed/i.test(m)) return 'Confirma tu correo con el enlace que te enviamos y vuelve a entrar.';
  if (/already registered|already been registered/i.test(m))
    return 'Ya existe una cuenta con ese correo. Entra con tu contraseña.';
  if (/password should be at least|weak password/i.test(m)) return 'La contraseña es muy corta: usa al menos 8 caracteres.';
  if (/network|fetch/i.test(m)) return 'Sin conexión a internet. Tus datos siguen guardados en el teléfono.';
  if (/relation .* does not exist|schema cache/i.test(m))
    return 'La nube aún no está configurada (faltan las tablas en Supabase).';
  return m;
}

export const useAuth = create<AuthState>((set, get) => {
  const apply = (session: Session | null) => set({ email: session?.user.email ?? null, userId: session?.user.id ?? null });

  return {
    ready: false,
    configured: cloudConfigured,
    email: null,
    userId: null,
    cloud: 'idle',
    lastCloudSync: null,
    error: null,

    init() {
      initPromise ??= (async () => {
        if (!supabase) return set({ ready: true });
        const { data } = await supabase.auth.getSession();
        apply(data.session);
        supabase.auth.onAuthStateChange((_event, session) => apply(session));
        // Supabase's RN guidance: refresh tokens only while the app is in the foreground.
        AppState.addEventListener('change', (s) =>
          s === 'active' ? supabase!.auth.startAutoRefresh() : supabase!.auth.stopAutoRefresh(),
        );
        if (data.session) {
          const raw = await kv.get(stateKey(data.session.user.id));
          set({ lastCloudSync: raw ? ((JSON.parse(raw) as { at?: number }).at ?? null) : null });
        }
        set({ ready: true });
      })();
      return initPromise;
    },

    async signUp(email, password) {
      if (!supabase) return null;
      set({ error: null });
      const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
      if (error) {
        set({ error: friendly(error) });
        return null;
      }
      if (!data.session) return 'confirm_email';
      await recordConsent();
      void get().syncCloud();
      return 'signed_in';
    },

    async signIn(email, password) {
      if (!supabase) return false;
      set({ error: null });
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        set({ error: friendly(error) });
        return false;
      }
      await recordConsent();
      void get().syncCloud();
      return true;
    },

    async signOut() {
      await supabase?.auth.signOut();
      set({ lastCloudSync: null, error: null });
    },

    async syncCloud() {
      const { userId, cloud } = get();
      if (!supabase || !userId || cloud === 'syncing') return;
      set({ cloud: 'syncing', error: null });
      try {
        const repo = await getHealthRepo();
        const raw = await kv.get(stateKey(userId));
        const state: CloudSyncState = raw ? (JSON.parse(raw) as CloudSyncState) : { pushedAt: 0 };
        const r = await cloudSync(supabaseCloud(supabase), repo, userId, state, {
          get: () => useProfile.getState().profile,
          set: (p) => useProfile.getState().save(p, { keepTimestamp: true }),
        });
        const at = Date.now();
        await kv.set(stateKey(userId), JSON.stringify({ ...r.state, at }));
        set({ lastCloudSync: at });
      } catch (e) {
        set({ error: friendly(e) });
      } finally {
        set({ cloud: 'idle' });
      }
    },

    async exportData() {
      const repo = await getHealthRepo();
      const metrics = new MetricsRepo(repo.db);
      const payload = {
        app: 'NŌVA',
        exportedAt: new Date().toISOString(),
        profile: useProfile.getState().profile,
        dailyMetrics: metrics.range('1900-01-01', '2999-12-31'),
        sleep: repo.db
          .all<{ device_id: string; night_of: string }>('SELECT device_id, night_of FROM sleep_sessions ORDER BY night_of')
          .map((r) => repo.sleepNight(r.device_id, r.night_of)),
        journal: new JournalRepo(repo.db).all(),
      };
      await Share.share({ title: 'Mis datos de NŌVA', message: JSON.stringify(payload, null, 2) });
    },

    async deleteAccount() {
      if (!supabase || !get().userId) return false;
      set({ error: null });
      const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
      if (error) {
        set({ error: friendly(error) });
        return false;
      }
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      set({ email: null, userId: null, lastCloudSync: null });
      return true;
    },

    async wipeLocal() {
      await wipeHealthData();
      await Promise.all(['profile.v1', 'device.remembered.v1', 'background.enabled.v1'].map((k) => kv.remove(k)));
    },
  };

  async function recordConsent() {
    const { data } = await supabase!.auth.getUser();
    if (!data.user) return;
    await supabase!
      .from('consents')
      .insert([
        { user_id: data.user.id, kind: 'cloud_sync', version: CONSENT_VERSION },
        { user_id: data.user.id, kind: 'health_processing', version: CONSENT_VERSION },
      ])
      .then(() => undefined);
  }
});
