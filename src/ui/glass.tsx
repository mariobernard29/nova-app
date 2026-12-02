/**
 * Liquid-glass surfaces (docs/PLAN.md §4, M5 redesign).
 * - iOS 26+: Apple's native Liquid Glass (expo-glass-effect GlassView).
 * - Web / older iOS: real backdrop blur (expo-blur).
 * - Android: translucent glass (fill + rim light + top sheen); the floating tab bar gets real blur
 *   through BlurTargetView (see GlassTarget).
 * Glass needs something behind it, so screens draw an Ambient brand glow.
 */
import { BlurTargetView, BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { createContext, useContext, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { color } from '@/theme/tokens';

const liquidGlass = (() => {
  if (Platform.OS !== 'ios') return false;
  try {
    return isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  } catch {
    return false;
  }
})();

export const glass = {
  fill: 'rgba(255,255,255,0.055)',
  fillStrong: 'rgba(255,255,255,0.085)',
  rim: 'rgba(255,255,255,0.13)',
  rimSoft: 'rgba(255,255,255,0.07)',
} as const;

// ---------------------------------------------------------------- ambient background

export type AmbientTone = 'brand' | 'sleep' | 'strain' | 'recovery' | 'calm';

const AMBIENT: Record<AmbientTone, [string, string]> = {
  brand: ['#2F6B4F', '#5B3FD1'],
  recovery: ['#2F6B4F', '#1F4935'],
  sleep: ['#5B3FD1', '#2A1F66'],
  strain: ['#B4542F', '#5B3FD1'],
  calm: ['#1F4935', '#242424'],
};

/** Soft brand glows behind the content, so the glass has something to refract. */
export function Ambient({ tone = 'brand' }: { tone?: AmbientTone }) {
  const [a, b] = AMBIENT[tone];
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
      <Defs>
        <RadialGradient id="g1" cx="18%" cy="6%" rx="75%" ry="38%">
          <Stop offset="0" stopColor={a} stopOpacity={0.55} />
          <Stop offset="1" stopColor={a} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="g2" cx="95%" cy="34%" rx="60%" ry="32%">
          <Stop offset="0" stopColor={b} stopOpacity={0.32} />
          <Stop offset="1" stopColor={b} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="g3" cx="10%" cy="92%" rx="70%" ry="30%">
          <Stop offset="0" stopColor={a} stopOpacity={0.18} />
          <Stop offset="1" stopColor={a} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={color.bg.base} />
      <Rect width="100%" height="100%" fill="url(#g1)" />
      <Rect width="100%" height="100%" fill="url(#g2)" />
      <Rect width="100%" height="100%" fill="url(#g3)" />
    </Svg>
  );
}

// ---------------------------------------------------------------- glass surface

/**
 * Top sheen. Drawn in a 1×1 viewBox stretched to the parent (preserveAspectRatio="none"):
 * percentage sizes inside an absolutely-filled Svg are mis-measured on Android.
 * The parent clips it to the rounded shape (overflow: hidden).
 */
function Sheen() {
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 1 1" preserveAspectRatio="none" pointerEvents="none">
      <Defs>
        <LinearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.1} />
          <Stop offset="0.35" stopColor="#FFFFFF" stopOpacity={0.02} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={1} height={1} fill="url(#sheen)" />
    </Svg>
  );
}

export function Glass({
  children,
  radius = 28,
  style,
  strong,
  padding = 20,
}: {
  children?: ReactNode;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  /** More opaque, for small controls on busy backgrounds. */
  strong?: boolean;
  padding?: number;
}) {
  const shape: ViewStyle = { borderRadius: radius, overflow: 'hidden' };
  if (liquidGlass) {
    return (
      <GlassView glassEffectStyle="regular" colorScheme="dark" style={[shape, { padding }, style]}>
        {children}
      </GlassView>
    );
  }
  return (
    <View
      style={[
        shape,
        {
          backgroundColor: strong ? glass.fillStrong : glass.fill,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: glass.rim,
          padding,
        },
        style,
      ]}>
      {Platform.OS === 'web' && <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />}
      <Sheen />
      {children}
    </View>
  );
}

// ---------------------------------------------------------------- blur target (Android real blur)

type TargetRef = RefObject<ComponentRef<typeof View> | null>;
const TargetCtx = createContext<TargetRef | null>(null);

/** Wrap content that floating glass (tab bar) should blur. On Android this enables real blur. */
export function GlassTarget({ children }: { children: ReactNode }) {
  const ref = useRef<ComponentRef<typeof View> | null>(null);
  if (Platform.OS !== 'android') return <>{children}</>;
  return (
    <TargetCtx.Provider value={ref}>
      <BlurTargetView ref={ref} style={{ flex: 1 }}>
        {children}
      </BlurTargetView>
    </TargetCtx.Provider>
  );
}

/** Background for floating bars: native Liquid Glass, or real blur + rim. */
export function GlassBarBackground({ radius }: { radius: number }) {
  const target = useContext(TargetCtx);
  if (liquidGlass)
    return (
      <GlassView glassEffectStyle="regular" colorScheme="dark" style={[StyleSheet.absoluteFill, { borderRadius: radius }]} />
    );
  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        { borderRadius: radius, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: glass.rim },
      ]}>
      <BlurView
        intensity={Platform.OS === 'android' ? 60 : 45}
        tint="dark"
        blurMethod={Platform.OS === 'android' && target ? 'dimezisBlurViewSdk31Plus' : 'none'}
        blurTarget={target ?? undefined}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: Platform.OS === 'android' ? 'rgba(14,14,14,0.86)' : 'rgba(18,18,18,0.25)' },
        ]}
      />
      <Sheen />
    </View>
  );
}
