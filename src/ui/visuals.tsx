/**
 * Signature visuals (NŌVA's take on modern wearable UI): particle orb, illustrated heart, stress gauge,
 * hatched zone bars, glowing live ring and centered impact bars. All SVG, theme-aware.
 */
import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';

import { color, currentScheme, glassTokens, ramp } from '@/theme/tokens';

import { Text } from './primitives';
import { useGrow, useSvgId } from './useGrow';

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
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 90_000, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [spin]);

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
      <Text variant="caption" style={{ fontWeight: '700', letterSpacing: 1.6, color: color.text.primary }}>
        {label.toUpperCase()}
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

/** Semicircular 0–100 gauge with a gradient arc and a tick at the value. */
export function StressGauge({ value, size = 220 }: { value: number | null; size?: number }) {
  const w = size;
  const h = size * 0.62;
  const cx = w / 2;
  const cy = h - 10;
  const r = w / 2 - 14;
  const polar = (t: number) => [cx + r * Math.cos(Math.PI * (1 - t)), cy - r * Math.sin(Math.PI * (1 - t))];
  const [x0, y0] = polar(0);
  const [x1, y1] = polar(1);
  const grow = useGrow(1000);
  const t = value === null ? null : Math.max(0, Math.min(1, value / 100)) * grow;
  const lvl = value === null ? null : stressLevel(value);
  const tick =
    t === null ? null : [polar(t), [cx + (r - 20) * Math.cos(Math.PI * (1 - t)), cy - (r - 20) * Math.sin(Math.PI * (1 - t))]];
  return (
    <View style={{ width: w, height: h + 20, alignItems: 'center' }}>
      <Svg width={w} height={h}>
        <Defs>
          <LinearGradient id="stressArc" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={color.state.info} />
            <Stop offset="0.4" stopColor={color.state.success} />
            <Stop offset="0.72" stopColor={color.state.warning} />
            <Stop offset="1" stopColor={color.state.danger} />
          </LinearGradient>
        </Defs>
        <Path
          d={`M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`}
          stroke="url(#stressArc)"
          strokeWidth={14}
          strokeLinecap="round"
          fill="none"
        />
        {tick && (
          <Line
            x1={tick[0][0]}
            y1={tick[0][1]}
            x2={tick[1][0]}
            y2={tick[1][1]}
            stroke={color.text.primary}
            strokeWidth={4}
            strokeLinecap="round"
          />
        )}
      </Svg>
      <View style={{ position: 'absolute', top: h * 0.38, alignItems: 'center' }}>
        <Text variant="display" style={{ fontSize: 44, lineHeight: 50, fontWeight: '700' }}>
          {value === null ? '··' : Math.round(value)}
        </Text>
        {lvl && (
          <Text style={{ color: lvl.tint, fontWeight: '700', letterSpacing: 1.4, fontSize: 13 }}>{lvl.label.toUpperCase()}</Text>
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: w - 16 }}>
        <Text variant="caption" tone="tertiary">
          0
        </Text>
        <Text variant="caption" tone="tertiary">
          100
        </Text>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- hatched bars

/** A bar on a diagonally hatched track; `fraction` 0–1 of the track is filled. */
export function HatchBar({ fraction, tint, height = 12 }: { fraction: number; tint: string; height?: number }) {
  const grow = useGrow();
  const gid = useSvgId('hatch');
  const [from, to] = ramp(tint);
  return (
    <View style={{ height, borderRadius: 5, overflow: 'hidden' }}>
      <Svg width="100%" height={height}>
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
          <Pattern id={`${gid}p`} patternUnits="userSpaceOnUse" width={6} height={6} patternTransform="rotate(45)">
            <Line x1={0} y1={0} x2={0} y2={6} stroke={glassTokens.rim} strokeWidth={2} />
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width="100%" height={height} fill={`url(#${gid}p)`} />
        <Rect
          x={0}
          y={0}
          width={`${Math.max(0, Math.min(1, fraction)) * grow * 100}%`}
          height={height}
          rx={5}
          fill={`url(#${gid})`}
        />
      </Svg>
    </View>
  );
}

/** Centered impact bar: grows right (positive, green) or left (negative, orange) from the middle dot. */
export function ImpactBar({ delta, max = 20, id }: { delta: number; max?: number; id: string }) {
  const f = Math.max(-1, Math.min(1, delta / max)) / 2;
  const tint = delta >= 0 ? color.state.success : color.accent.strain;
  return (
    <View style={{ height: 8 }}>
      <Svg width="100%" height={8}>
        <Defs>
          <Pattern id={`imp-${id}`} patternUnits="userSpaceOnUse" width={6} height={6} patternTransform="rotate(45)">
            <Line x1={0} y1={0} x2={0} y2={6} stroke={glassTokens.rimSoft} strokeWidth={2} />
          </Pattern>
        </Defs>
        <Rect x={0} y={1} width="100%" height={6} fill={`url(#imp-${id})`} />
        <Rect x={f >= 0 ? '50%' : `${(0.5 + f) * 100}%`} y={1} width={`${Math.abs(f) * 100}%`} height={6} rx={3} fill={tint} />
        <Circle cx="50%" cy={4} r={2.5} fill={color.text.primary} />
      </Svg>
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
