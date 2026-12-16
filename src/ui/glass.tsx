/**
 * Surfaces: a card one step lighter than the graphite (dark) or light-gray (light) background.
 * iOS 26+ uses Apple's native Liquid Glass; elsewhere a flat fill with a hairline rim.
 * All tones come from the active theme at render time.
 */
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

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
  if (liquidGlass) {
    return (
      <GlassView glassEffectStyle="regular" colorScheme={currentScheme()} style={[shape, { padding }, style]}>
        {children}
      </GlassView>
    );
  }
  return (
    <View
      style={[
        shape,
        {
          backgroundColor: strong ? color.surface[2] : color.surface[1],
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: glass.rim,
          padding,
        },
        style,
      ]}>
      {children}
    </View>
  );
}
