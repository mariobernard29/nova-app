/** Pressable that sinks slightly the moment the finger lands and springs back from wherever it is on release. */
import type { ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { SPRING_PRESS } from './motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function Touchable({
  children,
  style,
  scaleTo = 0.97,
  dimTo = 0.85,
  onPressIn,
  onPressOut,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Large surfaces need less travel than small buttons. */
  scaleTo?: number;
  dimTo?: number;
}) {
  const down = useSharedValue(0);
  const feedback = useAnimatedStyle(() => ({
    opacity: 1 - down.value * (1 - dimTo),
    transform: [{ scale: 1 - down.value * (1 - scaleTo) }],
  }));
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        down.value = withSpring(1, SPRING_PRESS);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        down.value = withSpring(0, SPRING_PRESS);
        onPressOut?.(e);
      }}
      style={[style, feedback]}>
      {children}
    </AnimatedPressable>
  );
}
