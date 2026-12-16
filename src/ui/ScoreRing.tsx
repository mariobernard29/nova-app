/**
 * 270° score ring: a vivid gradient arc with a soft glow and a bright tip, opening at the bottom.
 * Animates from 0 with a count-up (900 ms, ease-out); respects Reduce Motion.
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { color, ramp } from '@/theme/tokens';

import { Text } from './primitives';
import { useSvgId } from './useGrow';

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
  lg: { d: 220, stroke: 18, value: 60 },
  md: { d: 184, stroke: 16, value: 46 },
  trio: { d: 104, stroke: 10, value: 26 },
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
  const id = useSvgId('ring');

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
  const glow = stroke * 0.45;
  const r = c - stroke / 2 - glow / 2;
  const fraction = value === null ? 0 : Math.max(0, Math.min(1, shown / max));
  const [from, to] = ramp(tint ?? color.icon);
  const end = START + Math.max(1, fraction * SWEEP);
  const [tipX, tipY] = polar(c, c, r, end);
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
          stroke={from}
          strokeOpacity={0.2}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
        />
        {fraction > 0.004 && (
          <>
            <Defs>
              <LinearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} y1={d} x2={d} y2={0}>
                <Stop offset="0.1" stopColor={from} />
                <Stop offset="0.9" stopColor={to} />
              </LinearGradient>
            </Defs>
            <Path
              d={arc(c, c, r, START, end)}
              stroke={from}
              strokeOpacity={0.22}
              strokeWidth={stroke + glow}
              strokeLinecap="round"
              fill="none"
            />
            <Path d={arc(c, c, r, START, end)} stroke={`url(#${id})`} strokeWidth={stroke} strokeLinecap="round" fill="none" />
            <Circle cx={tipX} cy={tipY} r={stroke * 0.22} fill="#FFFFFF" opacity={0.9} />
          </>
        )}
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
