/**
 * Two materials. Content sits on solid cards, one step lighter than the background; only the chrome that floats
 * over it (the tab bar) is translucent, so nothing translucent is ever stacked on something translucent.
 * All tones come from the active theme at render time.
 */
import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { type ReactNode, useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { color, currentScheme, glassTokens } from '@/theme/tokens';

const liquidGlass = (() => {
  if (Platform.OS !== 'ios') return false;
  try {
    return isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  } catch {
    return false;
  }
})();

/** Theme-aware glass tones (fill, fillStrong, rim, rimSoft, track). */
export const glass = glassTokens;

/** Solid screen background. */
export function Ambient() {
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: color.bg.base }]} pointerEvents="none" />;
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
  /** More opaque, for small controls. */
  strong?: boolean;
  padding?: number;
}) {
  const shape: ViewStyle = { borderRadius: radius, overflow: 'hidden' };
  return (
    <View
      style={[
        shape,
        {
          backgroundColor: strong ? color.surface[2] : color.surface[1],
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: glass.rimSoft,
          padding,
        },
        style,
      ]}>
      {children}
    </View>
  );
}

/** iOS "Reduce Transparency"; always false where the system has no such setting. */
function useReduceTransparency(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    void AccessibilityInfo.isReduceTransparencyEnabled().then(setOn);
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setOn);
    return () => sub.remove();
  }, []);
  return on;
}

/**
 * Backdrop for floating chrome; fills its parent. Liquid Glass on iOS 26+, blur on older iOS and web. Android gets an
 * almost solid tone: its blur needs every screen wrapped in a BlurTargetView.
 */
export function ChromeMaterial({ radius }: { radius: number }) {
  const solid = useReduceTransparency();
  const dark = currentScheme() === 'dark';
  const shape = [StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' as const }];
  if (solid || Platform.OS === 'android')
    return <View style={[shape, { backgroundColor: color.surface[1], opacity: solid ? 1 : 0.97 }]} />;
  if (liquidGlass) return <GlassView glassEffectStyle="regular" colorScheme={currentScheme()} style={shape} />;
  return (
    <BlurView intensity={50} tint={dark ? 'dark' : 'light'} style={shape}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: color.surface[1], opacity: 0.62 }]} />
    </BlurView>
  );
}
