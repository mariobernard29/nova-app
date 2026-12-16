/**
 * Bottom bar: five tabs as quiet icons (Home uses the NŌVA wave). Only the active one shows its name, inside a
 * soft pill, in the strongest neutral of the theme: white on dark, near-black on light. Changing tab slides the
 * pill across while the names fold and unfold (instant with Reduce Motion).
 */
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, currentScheme, glassTokens } from '@/theme/tokens';

import { Icon, type IconName } from './icons';
import { haptic, Text } from './primitives';

/** NŌVA wave isotype (monochrome; tinted with the tab colour). */
const WAVE = require('../../assets/brand/wave.png');
const WAVE_RATIO = 1024 / 456;

export const TAB_META: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'Inicio', icon: 'home' },
  trends: { label: 'Tendencias', icon: 'trends' },
  activity: { label: 'Actividad', icon: 'activity' },
  food: { label: 'Comida', icon: 'food' },
  journal: { label: 'Diario', icon: 'journal' },
};

export const TAB_BAR_HEIGHT = 64;

const ICON = 26;
const LABEL_GAP = 8;
const PILL_PAD = 16;
/** Shared by every moving part, so widths always add up to the bar while it animates. */
const TIMING = { duration: 320, easing: Easing.bezier(0.3, 0, 0.1, 1) };

function TabIcon({ name, tint }: { name: string; tint: string }) {
  return name === 'index' ? (
    <Image source={WAVE} style={{ width: ICON, height: ICON / WAVE_RATIO, tintColor: tint }} resizeMode="contain" />
  ) : (
    <Icon name={TAB_META[name].icon} size={23} tint={tint} />
  );
}

function Tab({
  name,
  focused,
  width,
  labelWidth,
  onPress,
}: {
  name: string;
  focused: boolean;
  width: number;
  labelWidth: number;
  onPress: () => void;
}) {
  const w = useSharedValue(width);
  const on = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    w.value = withTiming(width, TIMING);
    on.value = withTiming(focused ? 1 : 0, TIMING);
  }, [w, on, width, focused]);

  const box = useAnimatedStyle(() => ({ width: w.value }));
  const active = useAnimatedStyle(() => ({ opacity: on.value }));
  const idle = useAnimatedStyle(() => ({ opacity: 1 - on.value }));
  // The name fades in over the second half, once there is room for it.
  const label = useAnimatedStyle(() => ({
    width: on.value * (labelWidth + LABEL_GAP),
    opacity: Math.max(0, on.value * 2 - 1),
  }));

  return (
    <Animated.View style={box}>
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={TAB_META[name].label}
        onPress={onPress}
        style={({ pressed }) => [s.tab, { opacity: pressed ? 0.6 : 1 }]}>
        <View style={s.icon}>
          <Animated.View style={[s.layer, idle]}>
            <TabIcon name={name} tint={color.text.tertiary} />
          </Animated.View>
          <Animated.View style={[s.layer, active]}>
            <TabIcon name={name} tint={color.text.primary} />
          </Animated.View>
        </View>
        <Animated.View style={[s.label, label]}>
          <Text variant="label" numberOfLines={1} style={{ width: labelWidth, marginLeft: LABEL_GAP, fontWeight: '700' }}>
            {TAB_META[name].label}
          </Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

function Pill({ left, width }: { left: number; width: number }) {
  const x = useSharedValue(left);
  const w = useSharedValue(width);
  useEffect(() => {
    x.value = withTiming(left, TIMING);
    w.value = withTiming(width, TIMING);
  }, [x, w, left, width]);
  const style = useAnimatedStyle(() => ({ width: w.value, transform: [{ translateX: x.value }] }));
  return <Animated.View pointerEvents="none" style={[s.pill, { backgroundColor: glassTokens.fillStrong }, style]} />;
}

export function NovaTabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const dark = currentScheme() === 'dark';
  const [barWidth, setBarWidth] = useState(0);
  const [labels, setLabels] = useState<Record<string, number>>({});

  const routes = state.routes.filter((r) => TAB_META[r.name]);
  const focusedKey = state.routes[state.index]?.key;
  const ready = barWidth > 0 && routes.every((r) => labels[r.name]);
  const activeRoute = routes.find((r) => r.key === focusedKey);
  const activeWidth = activeRoute ? ICON + LABEL_GAP + (labels[activeRoute.name] ?? 0) + PILL_PAD * 2 : 0;
  const idleWidth = (barWidth - activeWidth) / Math.max(1, routes.length - (activeRoute ? 1 : 0));
  const activeIndex = routes.findIndex((r) => r.key === focusedKey);

  return (
    <View
      style={[
        s.bar,
        {
          bottom: Math.max(insets.bottom, 10),
          backgroundColor: color.surface[1],
          borderColor: glassTokens.rim,
          shadowOpacity: dark ? 0.35 : 0.1,
        },
      ]}>
      {/* Off-screen copy of the names, to know how wide each pill must be with the user's font size. */}
      <View
        style={s.measure}
        pointerEvents="none"
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        {routes.map((r) => (
          <Text
            key={r.key}
            variant="label"
            numberOfLines={1}
            style={{ fontWeight: '700' }}
            onLayout={(e) => {
              const width = Math.ceil(e.nativeEvent.layout.width) + 1;
              setLabels((prev) => (prev[r.name] === width ? prev : { ...prev, [r.name]: width }));
            }}>
            {TAB_META[r.name].label}
          </Text>
        ))}
      </View>
      <View accessibilityRole="tablist" style={s.row} onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}>
        {ready && activeIndex >= 0 && <Pill left={activeIndex * idleWidth} width={activeWidth} />}
        {ready &&
          routes.map((route) => {
            const focused = route.key === focusedKey;
            return (
              <Tab
                // By name: the route key can change on the first visit, which would remount the tab and skip its animation.
                key={route.name}
                name={route.name}
                focused={focused}
                width={focused ? activeWidth : idleWidth}
                labelWidth={labels[route.name]}
                onPress={() => {
                  if (focused) return;
                  haptic.selection();
                  navigateToTab(route.key);
                }}
              />
            );
          })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 16,
    right: 16,
    height: TAB_BAR_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderRadius: TAB_BAR_HEIGHT / 2,
    borderWidth: 1,
    shadowColor: '#000',
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  measure: { position: 'absolute', top: 0, left: 0, width: 1000, flexDirection: 'row', opacity: 0 },
  row: { height: 48, flexDirection: 'row' },
  pill: { position: 'absolute', left: 0, top: 0, height: 48, borderRadius: 24 },
  tab: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  icon: { width: ICON, height: ICON },
  layer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  label: { overflow: 'hidden' },
});
