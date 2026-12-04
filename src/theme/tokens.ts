/**
 * NŌVA design tokens (docs/PLAN.md §4.1) with a dark and a light palette.
 * `color`, `gradient` and `glass` are live views of the active palette: read them at render time
 * (inline styles), not inside StyleSheet.create, so a theme switch takes effect immediately.
 */

const dark = {
  bg: { base: '#000000', elevated: '#0E0E0E' },
  surface: { 1: '#111111', 2: '#1A1A1A', 3: '#262626' },
  border: { subtle: 'rgba(255,255,255,0.06)', default: 'rgba(255,255,255,0.10)' },
  text: { primary: '#F5F3EE', secondary: '#A1A1A1', tertiary: '#6E6E6E', inverse: '#0B0B0B' },
  brand: { 300: '#5FA882', 500: '#2F6B4F', 700: '#1F4935' },
  /** The single accent for icons and the active state (brand green, quieter than a rainbow of tints). */
  icon: '#5FA882',
  accent: { recovery: '#5BE08F', sleep: '#8E7CF0', strain: '#F2994A' },
  state: { success: '#5BE08F', warning: '#E8C468', danger: '#E86A5A', info: '#7FB2FF' },
  sleepStage: { awake: 'rgba(245,243,238,0.6)', rem: '#C6B5FF', light: '#9B7BFF', deep: '#5B3FD1' },
};

type Palette = typeof dark;

const light: Palette = {
  bg: { base: '#FFFFFF', elevated: '#F7F7F5' },
  surface: { 1: '#F4F4F2', 2: '#ECECE9', 3: '#E2E2DE' },
  border: { subtle: 'rgba(0,0,0,0.06)', default: 'rgba(0,0,0,0.10)' },
  text: { primary: '#0B0B0B', secondary: '#5E5E5E', tertiary: '#9A9A9A', inverse: '#F5F3EE' },
  brand: { 300: '#2F6B4F', 500: '#2F6B4F', 700: '#1F4935' },
  icon: '#2F6B4F',
  accent: { recovery: '#1E9E5A', sleep: '#5B4BC4', strain: '#D9731E' },
  state: { success: '#1E9E5A', warning: '#B8860B', danger: '#C9452F', info: '#2F6FD6' },
  sleepStage: { awake: 'rgba(11,11,11,0.35)', rem: '#A08CF5', light: '#7B66E0', deep: '#3E2AA8' },
};

const glassDark = {
  fill: 'rgba(255,255,255,0.055)',
  fillStrong: 'rgba(255,255,255,0.09)',
  rim: 'rgba(255,255,255,0.12)',
  rimSoft: 'rgba(255,255,255,0.07)',
  track: 'rgba(255,255,255,0.08)',
};
const glassLight: typeof glassDark = {
  fill: 'rgba(0,0,0,0.035)',
  fillStrong: 'rgba(0,0,0,0.06)',
  rim: 'rgba(0,0,0,0.08)',
  rimSoft: 'rgba(0,0,0,0.05)',
  track: 'rgba(0,0,0,0.07)',
};

export type Scheme = 'dark' | 'light';
let scheme: Scheme = 'dark';

/** Called by the root layout before rendering the tree. */
export function setScheme(s: Scheme) {
  scheme = s;
}
export const currentScheme = () => scheme;

/** A live object whose properties always resolve against the active palette. */
function live<T extends object>(pick: () => T): T {
  return new Proxy({} as T, {
    get: (_t, key) => pick()[key as keyof T],
    ownKeys: () => Reflect.ownKeys(pick()),
    getOwnPropertyDescriptor: (_t, key) => ({ enumerable: true, configurable: true, value: pick()[key as keyof T] }),
  });
}

/** Styles that depend on the palette: built once per theme, then cached. */
export function themed<T extends object>(make: () => T): T {
  const cache: Partial<Record<Scheme, T>> = {};
  return live(() => (cache[scheme] ??= make()));
}

export const color = live<Palette>(() => (scheme === 'dark' ? dark : light));
export const glassTokens = live(() => (scheme === 'dark' ? glassDark : glassLight));
export const gradient = live(() => ({ track: (scheme === 'dark' ? glassDark : glassLight).track }));

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 14: 56 } as const;
export const radius = { chip: 12, row: 22, card: 28, sheet: 32, pill: 999 } as const;

/**
 * Satoshi (Light/Regular/Medium/Bold) is the brand face. Until the font files are added to
 * assets/fonts and loaded with expo-font, `family` is undefined and the system font is used.
 */
export const font = {
  family: { light: undefined, regular: undefined, medium: undefined, bold: undefined } as Record<
    'light' | 'regular' | 'medium' | 'bold',
    string | undefined
  >,
} as const;

export const type = {
  display: { fontSize: 72, lineHeight: 78, fontWeight: '600', letterSpacing: -2.5 },
  h1: { fontSize: 34, lineHeight: 40, fontWeight: '600', letterSpacing: -0.9 },
  h2: { fontSize: 24, lineHeight: 30, fontWeight: '600', letterSpacing: -0.4 },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2 },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400', letterSpacing: 0.1 },
  /** Section eyebrow: quiet sentence case (the all-caps tracked label read as template-y). */
  overline: { fontSize: 13, lineHeight: 18, fontWeight: '500', letterSpacing: 0 },
} as const;

export type TypeVariant = keyof typeof type;
