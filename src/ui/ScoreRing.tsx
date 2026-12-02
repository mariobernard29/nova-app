/**
 * 270° score ring with a sweep gradient (docs/PLAN.md §4.2), drawn with react-native-svg.
 * SVG has no sweep gradient, so the arc is made of short segments with interpolated colors.
 * Animates from 0 with a count-up (900 ms, ease-out); respects Reduce Motion.
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { color, gradient } from '@/theme/tokens';

import { Text } from './primitives';

const SWEEP = 270;
const START = 135; // degrees, clockwise from +x: opening at the bottom
const SEGMENTS = 72;

function hexToRgb(h: string) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function lerpColor(stops: readonly string[], t: number) {
  const x = Math.min(0.9999, Math.max(0, t)) * (stops.length - 1);
  const i = Math.floor(x);
  const f = x - i;
  const a = hexToRgb(stops[i]);
  const b = hexToRgb(stops[i + 1]);
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(',')})`;
}
function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}
function arc(cx: number, cy: number, r: number, from: number, to: number) {
  const [x1, y1] = polar(cx, cy, r, from);
  const [x2, y2] = polar(cx, cy, r, to);
  return `M ${x1} ${y1} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
}

export type RingTheme = 'recovery' | 'strain';
const SIZES = {
  lg: { d: 240, stroke: 16, value: 64 },
  md: { d: 180, stroke: 13, value: 48 },
  sm: { d: 64, stroke: 6, value: 18 },
} as const;

export function ScoreRing({
  value,
  max = 100,
  label,
  caption,
  size = 'lg',
  theme = 'recovery',
  format = (v) => String(Math.round(v)),
  tint,
}: {
  value: number | null;
  max?: number;
  label?: string;
  caption?: string;
  size?: keyof typeof SIZES;
  theme?: RingTheme;
  format?: (v: number) => string;
  /** Color for the caption (e.g. the recovery zone). */
  tint?: string;
}) {
  const { d, stroke, value: valueSize } = SIZES[size];
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (value === null) return;
    let raf = 0;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      if (reduce) return setShown(value);
      const t0 = Date.now();
      const tick = () => {
        const t = Math.min(1, (Date.now() - t0) / 900);
        setShown(value * (1 - (1 - t) ** 3));
        if (t < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [value]);

  const c = d / 2;
  const r = c - stroke / 2 - 2;
  const fraction = value === null ? 0 : Math.max(0, Math.min(1, shown / max));
  const stops = gradient[theme];
  const lit = Math.round(fraction * SEGMENTS);
  const segAngle = SWEEP / SEGMENTS;

  return (
    <View
      style={{ width: d, height: d, alignItems: 'center', justifyContent: 'center' }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${label ?? 'Score'}: ${value === null ? 'sin datos' : format(value)}${caption ? `, ${caption}` : ''}`}>
      <Svg width={d} height={d} style={{ position: 'absolute' }}>
        <Path
          d={arc(c, c, r, START, START + SWEEP)}
          stroke={gradient.track}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
        />
        {lit > 0 && (
          // Soft glow under the lit arc.
          <Path
            d={arc(c, c, r, START, START + Math.max(1, (lit / SEGMENTS) * SWEEP))}
            stroke={lerpColor(stops, Math.max(0, lit - 1) / SEGMENTS)}
            strokeOpacity={0.14}
            strokeWidth={stroke * 2.4}
            strokeLinecap="round"
            fill="none"
          />
        )}
        {Array.from({ length: lit }, (_, i) => (
          <Path
            key={i}
            d={arc(c, c, r, START + i * segAngle, START + Math.min(SWEEP, (i + 1) * segAngle + 0.6))}
            stroke={lerpColor(stops, i / SEGMENTS)}
            strokeWidth={stroke}
            strokeLinecap={i === 0 || i === lit - 1 ? 'round' : 'butt'}
            fill="none"
          />
        ))}
      </Svg>
      {value === null ? (
        <Text variant="display" tone="tertiary" style={{ fontSize: valueSize * 0.6, lineHeight: valueSize * 1.1 }}>
          ··
        </Text>
      ) : (
        <Text variant="display" style={{ fontSize: valueSize, lineHeight: valueSize * 1.1, fontVariant: ['tabular-nums'] }}>
          {format(shown)}
        </Text>
      )}
      {size !== 'sm' && label && (
        <Text variant="overline" tone="secondary">
          {label}
        </Text>
      )}
      {size !== 'sm' && caption && (
        <Text variant="label" style={{ color: tint ?? color.text.secondary, marginTop: 2 }}>
          {caption}
        </Text>
      )}
    </View>
  );
}
