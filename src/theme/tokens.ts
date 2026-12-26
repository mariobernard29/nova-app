/**
 * NŌVA design tokens (docs/PLAN.md §4.1) with a dark and a light palette.
 * `color`, `gradient` and `glass` are live views of the active palette: read them at render time
 * (inline styles), not inside StyleSheet.create, so a theme switch takes effect immediately.
 */

const dark = {
  /** Graphite gray; `top` is the lighter tone at the top of every screen, fading into `base`. */
  bg: { base: '#272C35', top: '#303743', elevated: '#2E343F' },
  surface: { 1: '#363D4A', 2: '#404859', 3: '#505A6E' },
  border: { subtle: 'rgba(255,255,255,0.08)', default: 'rgba(255,255,255,0.14)' },
  text: { primary: '#F7F8FA', secondary: '#C6CCD7', tertiary: '#AAB2C0', inverse: '#12151B' },
  brand: { 300: '#2FE0A0', 500: '#12A870', 700: '#0C6E4A' },
  /** The single accent for icons and the active state. */
  icon: '#2FE0A0',
  /** One hue per metric, the same on every screen. */
  accent: {
    recovery: '#0DB872',
    sleep: '#9A78FF',
    strain: '#EB781F',
    steps: '#2E9BFF',
    food: '#F0559D',
    heart: '#FF4D62',
  },
  /** Goal-bar fills [start, end]: deep enough for white text on top. */
  bar: { steps: ['#1463D6', '#1F7AE8'], sleep: ['#6438E0', '#8557F5'], food: ['#C91B68', '#E03A7E'] },
  state: { success: '#22D98B', warning: '#FFC93C', danger: '#FF6B76', info: '#4DAAFF' },
  sleepStage: { awake: '#DB8719', rem: '#12A0C8', light: '#B57BFF', deep: '#4A6CF7' },
};

type Palette = typeof dark;

const light: Palette = {
  bg: { base: '#E6E9EE', top: '#F1F3F6', elevated: '#F7F8FA' },
  surface: { 1: '#FFFFFF', 2: '#F2F4F7', 3: '#D9DDE5' },
  border: { subtle: 'rgba(18,21,27,0.07)', default: 'rgba(18,21,27,0.13)' },
  text: { primary: '#12151B', secondary: '#4E5562', tertiary: '#626977', inverse: '#F7F8FA' },
  brand: { 300: '#0A8A57', 500: '#0A8A57', 700: '#0C6E4A' },
  icon: '#0A8A57',
  accent: {
    recovery: '#0FA968',
    sleep: '#7A4DFF',
    strain: '#E8690B',
    steps: '#1A7DF0',
    food: '#E0347F',
    heart: '#E5344A',
  },
  bar: { steps: ['#1463D6', '#1F7AE8'], sleep: ['#6438E0', '#8557F5'], food: ['#C91B68', '#E03A7E'] },
  state: { success: '#0B8A56', warning: '#A86A00', danger: '#D32F45', info: '#1A6FDB' },
  sleepStage: { awake: '#E08A00', rem: '#0E9CC4', light: '#8F6BFF', deep: '#3B49D9' },
};

const glassDark = {
  fill: 'rgba(255,255,255,0.07)',
  fillStrong: 'rgba(255,255,255,0.12)',
  rim: 'rgba(255,255,255,0.13)',
  rimSoft: 'rgba(255,255,255,0.08)',
  track: 'rgba(255,255,255,0.11)',
  /** Selected segment of a control. */
  thumb: 'rgba(255,255,255,0.18)',
};
const glassLight: typeof glassDark = {
  fill: 'rgba(18,21,27,0.045)',
  fillStrong: 'rgba(18,21,27,0.08)',
  rim: 'rgba(18,21,27,0.09)',
  rimSoft: 'rgba(18,21,27,0.06)',
  track: 'rgba(18,21,27,0.09)',
  thumb: '#FFFFFF',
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

/**
 * Two-stop gradient for a metric color: the color itself and a brighter neighbour hue
 * (blue leans to cyan, orange to amber, violet to magenta…). Non-hex colors come back flat.
 */
export function ramp(hex: string): [string, string] {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return [hex, hex];
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 0.08) return [hex, hex];
  const sat = d / (1 - Math.abs(2 * l - 1));
  const hue = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
  const h2 = (hue + (hue > 185 && hue < 240 ? -20 : 20) + 360) % 360;
  const l2 = Math.min(0.72, l + 0.08);
  const c = (1 - Math.abs(2 * l2 - 1)) * Math.min(1, sat * 1.05);
  const channel = (n: number) => {
    const k = (n + h2 / 60) % 6;
    return Math.round((l2 + c / 2 - c * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
  };
  return [hex, `#${[5, 3, 1].map((n) => channel(n).toString(16).padStart(2, '0')).join('')}`];
}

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

/** Tracking tightens as text grows and opens slightly at the smallest size; line height does the opposite. */
export const type = {
  display: { fontSize: 72, lineHeight: 78, fontWeight: '600', letterSpacing: -2.5 },
  h1: { fontSize: 34, lineHeight: 40, fontWeight: '600', letterSpacing: -0.9 },
  h2: { fontSize: 24, lineHeight: 30, fontWeight: '600', letterSpacing: -0.4 },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2 },
  body: { fontSize: 16, lineHeight: 23, fontWeight: '400', letterSpacing: -0.1 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400', letterSpacing: 0.1 },
  /** Card and section titles, in sentence case. */
  overline: { fontSize: 14, lineHeight: 19, fontWeight: '600', letterSpacing: -0.1 },
} as const;

export type TypeVariant = keyof typeof type;
