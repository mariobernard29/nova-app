/** NŌVA design tokens (docs/PLAN.md §4.1). Dark mode is the default and only mode in phase 1. */

export const color = {
  bg: { base: '#070707', elevated: '#121212' },
  surface: { 1: '#161616', 2: '#1C1C1C', 3: '#242424' },
  border: { subtle: 'rgba(245,243,238,0.06)', default: 'rgba(245,243,238,0.10)' },
  text: { primary: '#F5F3EE', secondary: '#A1A1A1', tertiary: '#6E6E6E', inverse: '#0B0B0B' },
  brand: { 300: '#4E9A74', 500: '#2F6B4F', 700: '#1F4935' },
  accent: { recovery: '#5BE08F', sleep: '#9B7BFF', strain: '#F2994A' },
  state: { success: '#5BE08F', warning: '#E8C468', danger: '#E86A5A', info: '#7FB2FF' },
  sleepStage: { awake: 'rgba(245,243,238,0.6)', rem: '#C6B5FF', light: '#9B7BFF', deep: '#5B3FD1' },
} as const;

export const gradient = {
  recovery: ['#1F4935', '#2F6B4F', '#5BE08F'],
  strain: ['#3A2A80', '#6B4FD8', '#B39DFF'],
  track: 'rgba(255,255,255,0.07)',
} as const;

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
