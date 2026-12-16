/**
 * A goal as one big bar: the bar itself, with its icon and value inside, fills toward the goal.
 * The content is drawn twice (once on the track, once clipped inside the fill) so it stays readable
 * wherever the edge of the fill lands.
 */
import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { color, space } from '@/theme/tokens';

import { glass } from './glass';
import { Icon, type IconName } from './icons';
import { haptic, Text } from './primitives';
import { useSvgId, useWidth } from './useGrow';

const HEIGHT = 60;
const RADIUS = 18;

export function GoalBar({
  icon,
  label,
  value,
  fraction,
  goal,
  detail,
  fill,
  a11y,
  onPress,
}: {
  icon: IconName;
  label: string;
  value: string;
  /** Progress 0–1 (values above 1 show a full bar and the real percentage). */
  fraction: number;
  /** Right side, e.g. "Meta 8.000". */
  goal: string;
  /** Small line under the label. */
  detail?: string;
  fill: readonly string[];
  a11y: string;
  onPress?: () => void;
}) {
  const [w, onLayout] = useWidth(0);
  const id = useSvgId('goal');
  const reduced = useReducedMotion();
  const f = Number.isFinite(fraction) ? Math.max(0, fraction) : 0;
  const shown = Math.min(1, f);
  const p = useSharedValue(0);

  useEffect(() => {
    p.value = reduced ? shown : withTiming(shown, { duration: 900, easing: Easing.out(Easing.cubic) });
  }, [p, shown, reduced]);

  const clip = useAnimatedStyle(() => ({ width: p.value * w }));

  const content = (main: string, soft: string): ReactNode => (
    <View style={[s.content, { width: w }]}>
      <Icon name={icon} size={20} tint={main} />
      <Text style={[s.value, { color: main }]} numberOfLines={1}>
        {value}
      </Text>
      <View style={{ flex: 1 }}>
        <Text variant="caption" numberOfLines={1} style={{ color: main, fontWeight: '700' }}>
          {label}
        </Text>
        {detail ? (
          <Text variant="caption" numberOfLines={1} style={{ color: soft, fontSize: 11 }}>
            {detail}
          </Text>
        ) : null}
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text variant="caption" style={{ color: main, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
          {Math.floor(f * 100)} %
        </Text>
        <Text variant="caption" style={{ color: soft, fontSize: 11, fontVariant: ['tabular-nums'] }}>
          {goal}
        </Text>
      </View>
    </View>
  );

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'progressbar'}
      accessibilityLabel={a11y}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(shown * 100) }}
      disabled={!onPress}
      onLayout={onLayout}
      onPress={() => {
        haptic.light();
        onPress?.();
      }}
      style={({ pressed }) => [s.track, { backgroundColor: glass.track, opacity: pressed ? 0.8 : 1 }]}>
      {w > 0 && (
        <>
          {content(color.text.primary, color.text.secondary)}
          <Animated.View
            style={[s.fill, clip]}
            pointerEvents="none"
            aria-hidden
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants">
            <Svg width={w} height={HEIGHT} style={StyleSheet.absoluteFill}>
              <Defs>
                <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={fill[0]} />
                  <Stop offset="1" stopColor={fill[1]} />
                </LinearGradient>
              </Defs>
              <Rect width={w} height={HEIGHT} fill={`url(#${id})`} />
            </Svg>
            {content('#FFFFFF', '#FFFFFF')}
          </Animated.View>
        </>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  track: { height: HEIGHT, borderRadius: RADIUS, overflow: 'hidden' },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    overflow: 'hidden',
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
  },
  content: { height: HEIGHT, flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: 14 },
  value: { fontSize: 20, lineHeight: 26, fontWeight: '700', fontVariant: ['tabular-nums'], marginRight: 2 },
});
