/**
 * 270° score ring: one solid arc on a lighter track of its own color, opening at the bottom.
 * Counts up from the value on screen (0 the first time); respects Reduce Motion.
 */
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { color } from '@/theme/tokens';

import { Text } from './primitives';

const SWEEP = 270;
const START = 135; // degrees, clockwise from +x: opening at the bottom

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}
function arc(cx: number, cy: number, r: number, from: number, to: number) {
  const [x1, y1] = polar(cx, cy, r, from);
  const [x2, y2] = polar(cx, cy, r, to);
  return `M ${x1} ${y1} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
}

const SIZES = {
  lg: { d: 220, stroke: 16, value: 60 },
  md: { d: 184, stroke: 14, value: 50 },
  trio: { d: 96, stroke: 9, value: 25 },
  sm: { d: 64, stroke: 7, value: 18 },
} as const;

export function ScoreRing({
  value,
  max = 100,
  label,
  caption,
  size = 'lg',
  tint,
  format = (v) => String(Math.round(v)),
  captionTint,
}: {
  value: number | null;
  max?: number;
  label?: string;
  caption?: string;
  size?: keyof typeof SIZES;
  /** Arc color (defaults to the brand accent). */
  tint?: string;
  format?: (v: number) => string;
  captionTint?: string;
}) {
  const { d, stroke, value: valueSize } = SIZES[size];
  const [shown, setShown] = useState(0);
  /** What is on screen now, so a new value continues from here instead of restarting at 0. */
  const live = useRef(0);

  useEffect(() => {
    if (value === null) return;
    let raf = 0;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      const show = (v: number) => {
        live.current = v;
        setShown(v);
      };
      if (reduce) return show(value);
      const from = live.current;
      const t0 = Date.now();
      const tick = () => {
        const t = Math.min(1, (Date.now() - t0) / 900);
        show(from + (value - from) * (1 - (1 - t) ** 3));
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
  const r = c - stroke / 2;
  const fraction = value === null ? 0 : Math.max(0, Math.min(1, shown / max));
  const arcTint = tint ?? color.icon;
  const end = START + Math.max(1, fraction * SWEEP);
  const inside = size === 'lg' || size === 'md';

  return (
    <View
      style={{ width: d, height: d, alignItems: 'center', justifyContent: 'center' }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${label ?? 'Score'}: ${value === null ? 'sin datos' : format(value)}${caption ? `, ${caption}` : ''}`}>
      <Svg width={d} height={d} style={{ position: 'absolute' }}>
        <Path
          d={arc(c, c, r, START, START + SWEEP)}
          stroke={arcTint}
          strokeOpacity={0.18}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
        />
        {fraction > 0.004 && (
          <Path d={arc(c, c, r, START, end)} stroke={arcTint} strokeWidth={stroke} strokeLinecap="round" fill="none" />
        )}
      </Svg>
      {value === null ? (
        <Text variant="display" tone="tertiary" style={{ fontSize: valueSize * 0.6, lineHeight: valueSize * 1.1 }}>
          ··
        </Text>
      ) : (
        <Text
          variant="display"
          style={{
            fontSize: valueSize,
            lineHeight: valueSize * 1.1,
            letterSpacing: -valueSize * 0.03,
            fontVariant: ['tabular-nums'],
          }}>
          {format(shown)}
        </Text>
      )}
      {inside && label && (
        <Text variant="overline" tone="secondary">
          {label}
        </Text>
      )}
      {inside && caption && (
        <Text variant="label" style={{ color: captionTint ?? color.text.secondary, marginTop: 2 }}>
          {caption}
        </Text>
      )}
    </View>
  );
}
