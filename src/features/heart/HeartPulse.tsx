import { useEffect } from 'react';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { color } from '@/theme/tokens';

/** A heart that beats at `bpm` (static when bpm is null or Reduce Motion is on). */
export function HeartPulse({ bpm, size = 28 }: { bpm: number | null; size?: number }) {
  const scale = useSharedValue(1);
  const reduced = useReducedMotion();

  useEffect(() => {
    cancelAnimation(scale);
    scale.value = 1;
    if (!bpm || reduced) return;
    const beat = 60_000 / bpm;
    scale.value = withRepeat(
      withSequence(
        withTiming(1.22, { duration: beat * 0.15, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: beat * 0.25, easing: Easing.in(Easing.quad) }),
        withTiming(1, { duration: beat * 0.6 }),
      ),
      -1,
    );
  }, [bpm, reduced, scale]);

  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Animated.Text
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[{ fontSize: size, lineHeight: size * 1.15, color: bpm ? color.state.danger : color.text.tertiary }, style]}>
      ♥
    </Animated.Text>
  );
}
