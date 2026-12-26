/**
 * Signature visuals (NŌVA's take on modern wearable UI): particle orb, illustrated heart, stress gauge,
 * meters, glowing live ring and centered impact bars. All SVG, theme-aware.
 */
import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

import { color, currentScheme, glassTokens, ramp } from '@/theme/tokens';

import { Text } from './primitives';
import { useGrow } from './useGrow';

function rng(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- particle orb

/**
 * A glowing sphere of particles around a big number. Particles cluster towards the rim, the core stays
 * dark so the number reads; the whole cloud turns slowly.
 */
export function ParticleOrb({
  size = 230,
  tint = color.accent.recovery,
  value,
  label,
  sub,
  count = 420,
}: {
  size?: number;
  tint?: string;
  value: string;
  label: string;
  sub?: string;
  count?: number;
}) {
  const [spin] = useState(() => new Animated.Value(0));
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 90_000, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [spin, reduced]);

  const R = size / 2;
  const dots = useMemo(() => {
    const r = rng(7);
    return Array.from({ length: count }, () => {
      // Bias radius towards the rim: sqrt of a skewed uniform.
      const rad = R * (0.52 + 0.46 * Math.pow(r(), 0.45));
      const a = r() * Math.PI * 2;
      return { x: R + rad * Math.cos(a), y: R + rad * Math.sin(a), s: 0.6 + r() * 1.6, o: 0.25 + r() * 0.75 };
    });
  }, [R, count]);
  const [from, to] = ramp(tint);

  return (
    <View
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
      accessible
      accessibilityLabel={`${label}: ${value}${sub ? `, ${sub}` : ''}`}>
      <Animated.View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
        }}>
        <Svg width={size} height={size}>
          <Defs>
            <RadialGradient id="orbGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0.45" stopColor={color.bg.top} stopOpacity={0.9} />
              <Stop offset="0.8" stopColor={from} stopOpacity={0.4} />
              <Stop offset="1" stopColor={from} stopOpacity={0.06} />
            </RadialGradient>
          </Defs>
          <Circle cx={R} cy={R} r={R} fill="url(#orbGlow)" />
          {dots.map((d, i) => (
            <Circle key={i} cx={d.x} cy={d.y} r={d.s} fill={i % 3 ? from : to} opacity={d.o} />
          ))}
        </Svg>
      </Animated.View>
      <Text variant="display" style={{ fontSize: size * 0.22, lineHeight: size * 0.26, fontWeight: '700', letterSpacing: -1.5 }}>
        {value}
      </Text>
      <Text variant="label" tone="secondary" style={{ fontWeight: '600' }}>
        {label}
      </Text>
      {sub ? (
        <Text variant="caption" style={{ color: tint, fontWeight: '600', marginTop: 2 }}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- illustrated heart

/** A glossy heart in the heart-rate color. */
export function HeartArt({ size = 72 }: { size?: number }) {
  const dark = currentScheme() === 'dark';
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <RadialGradient id="heartShade" cx="38%" cy="32%" r="70%">
          <Stop offset="0" stopColor="#FF9A7A" />
          <Stop offset="0.5" stopColor={color.accent.heart} />
          <Stop offset="1" stopColor="#A8123A" />
        </RadialGradient>
      </Defs>
      <Path
        d="M50 88 C20 66 8 48 12 31 C16 16 33 10 45 20 C48 22 49 25 50 27 C51 25 53 22 56 20 C68 10 86 16 89 32 C92 48 80 66 50 88 Z"
        fill="url(#heartShade)"
      />
      <Path
        d="M34 22 C26 24 21 31 22 39"
        stroke="#FFFFFF"
        strokeOpacity={dark ? 0.55 : 0.45}
        strokeWidth={3}
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}

// ---------------------------------------------------------------- stress gauge

export function stressLevel(v: number): { label: string; tint: string } {
  if (v < 30) return { label: 'Relajado', tint: color.state.info };
  if (v < 60) return { label: 'Normal', tint: color.state.success };
  if (v < 80) return { label: 'Medio', tint: color.state.warning };
  return { label: 'Alto', tint: color.state.danger };
}

/** Same limits as `stressLevel`, so the lit section always matches the word under the number. */
const STRESS_ZONES = [
  [0, 30],
  [30, 60],
  [60, 80],
  [80, 100],
] as const;

/** Semicircular 0–100 gauge split into its four levels: the current one is lit and a dot marks the value. */
export function StressGauge({ value, size = 220 }: { value: number | null; size?: number }) {
  const stroke = 12;
  const w = size;
  const cx = w / 2;
  const r = w / 2 - stroke;
  const cy = r + stroke;
  const h = cy + stroke;
  const polar = (t: number) => [cx - r * Math.cos(Math.PI * t), cy - r * Math.sin(Math.PI * t)];
  const grow = useGrow(700);
  const shown = value === null ? null : Math.max(0, Math.min(100, value)) * grow;
  const lvl = value === null ? null : stressLevel(value);
  const dot = shown === null ? null : polar(shown / 100);
  /** Half the space between sections, plus the round cap that sticks out of each end. */
  const inset = (stroke / 2 + 1.5) / (Math.PI * r);
  return (
    <View
      style={{ width: w, alignItems: 'center' }}
      accessible
      accessibilityLabel={value === null ? 'Estrés: sin datos' : `Estrés: ${Math.round(value)} de 100, ${lvl!.label}`}>
      <Svg width={w} height={h}>
        {STRESS_ZONES.map(([a, b]) => {
          const [x0, y0] = polar(a / 100 + (a === 0 ? 0 : inset));
          const [x1, y1] = polar(b / 100 - (b === 100 ? 0 : inset));
          const zone = stressLevel(a);
          return (
            <Path
              key={a}
              d={`M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`}
              stroke={zone.tint}
              strokeOpacity={zone.label === lvl?.label ? 1 : 0.28}
              strokeWidth={stroke}
              strokeLinecap="round"
              fill="none"
            />
          );
        })}
        {dot && <Circle cx={dot[0]} cy={dot[1]} r={9} fill={color.text.primary} stroke={color.surface[1]} strokeWidth={3} />}
      </Svg>
      <View style={{ position: 'absolute', bottom: 8, alignItems: 'center' }}>
        <Text variant="display" style={{ fontSize: 48, lineHeight: 52, letterSpacing: -1.4 }}>
          {value === null ? '··' : Math.round(value)}
        </Text>
        {lvl && (
          <Text variant="label" tone="secondary" style={{ fontWeight: '600' }}>
            {lvl.label}
          </Text>
        )}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- meters

/** Share of a whole: the fill on a lighter track of its own color; `fraction` 0–1. */
export function MeterBar({ fraction, tint, height = 8 }: { fraction: number; tint: string; height?: number }) {
  const grow = useGrow(600);
  const f = Math.max(0, Math.min(1, fraction)) * grow;
  return (
    <View style={{ height, borderRadius: height / 2, overflow: 'hidden' }}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity: 0.18 }]} />
      {f > 0 && (
        <View style={{ width: `${f * 100}%`, minWidth: height, height, borderRadius: height / 2, backgroundColor: tint }} />
      )}
    </View>
  );
}

/** Centered impact bar: grows right (positive, green) or left (negative, orange) from the middle line. */
export function ImpactBar({ delta, max = 20 }: { delta: number; max?: number }) {
  const f = Math.max(-1, Math.min(1, delta / max)) / 2;
  const size = `${Math.abs(f) * 100}%` as const;
  return (
    <View style={{ height: 14, justifyContent: 'center' }}>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: glassTokens.track, overflow: 'hidden' }}>
        <View
          style={{
            position: 'absolute',
            height: 8,
            width: size,
            ...(f >= 0 ? { left: '50%' } : { right: '50%' }),
            backgroundColor: f >= 0 ? color.state.success : color.accent.strain,
          }}
        />
      </View>
      <View
        style={{ position: 'absolute', left: '50%', marginLeft: -1, width: 2, height: 14, backgroundColor: color.text.secondary }}
      />
    </View>
  );
}

// ---------------------------------------------------------------- glowing live ring

/** Full circle with a soft outer glow and a two-tone gradient stroke, for live sessions. */
export function GlowRing({
  size = 240,
  children,
  active = true,
}: {
  size?: number;
  children?: React.ReactNode;
  active?: boolean;
}) {
  const c = size / 2;
  const r = c - 22;
  const a = active ? 1 : 0.35;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id="liveStroke" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={color.accent.heart} />
            <Stop offset="1" stopColor={ramp(color.accent.strain)[1]} />
          </LinearGradient>
        </Defs>
        <G opacity={a}>
          <Circle cx={c} cy={c} r={r} stroke="url(#liveStroke)" strokeOpacity={0.08} strokeWidth={34} fill="none" />
          <Circle cx={c} cy={c} r={r} stroke="url(#liveStroke)" strokeOpacity={0.16} strokeWidth={20} fill="none" />
          <Circle cx={c} cy={c} r={r} stroke="url(#liveStroke)" strokeWidth={10} fill="none" />
        </G>
      </Svg>
      {children}
    </View>
  );
}
