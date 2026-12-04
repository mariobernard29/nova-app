/** Appearance preference: follow the system, or force dark / light. */
import { Appearance } from 'react-native';
import { create } from 'zustand';

import { kv } from '@/lib/kv';
import { setScheme, type Scheme } from '@/theme/tokens';

export type ThemePref = 'system' | 'dark' | 'light';
const KEY = 'theme.pref.v1';

const resolve = (pref: ThemePref): Scheme =>
  pref === 'system' ? (Appearance.getColorScheme() === 'light' ? 'light' : 'dark') : pref;

interface ThemeState {
  pref: ThemePref;
  scheme: Scheme;
  load(): Promise<void>;
  setPref(p: ThemePref): Promise<void>;
}

export const useTheme = create<ThemeState>((set, get) => {
  Appearance.addChangeListener(() => {
    if (get().pref !== 'system') return;
    const scheme = resolve('system');
    setScheme(scheme);
    set({ scheme });
  });
  return {
    pref: 'dark',
    scheme: 'dark',
    async load() {
      const raw = (await kv.get(KEY)) as ThemePref | null;
      const pref = raw ?? 'dark';
      const scheme = resolve(pref);
      setScheme(scheme);
      set({ pref, scheme });
    },
    async setPref(pref) {
      await kv.set(KEY, pref);
      const scheme = resolve(pref);
      setScheme(scheme);
      set({ pref, scheme });
    },
  };
});
