/**
 * Floating bottom bar (inspired by Revolut's): a dark pill, each item an icon over its label,
 * the active one inside a lighter rounded block. "Inicio" uses the NŌVA wave mark.
 */
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import { Image, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, currentScheme } from '@/theme/tokens';

import { Icon, type IconName } from './icons';
import { haptic, Text } from './primitives';

const WAVE_LIGHT = require('../../assets/brand/wave.png');
const WAVE_DARK = require('../../assets/brand/wave-dark.png');

export const TAB_META: Record<string, { label: string; icon: IconName | 'logo' }> = {
  index: { label: 'Inicio', icon: 'logo' },
  trends: { label: 'Tendencias', icon: 'trends' },
  activity: { label: 'Actividad', icon: 'activity' },
  journal: { label: 'Diario', icon: 'journal' },
};

export const TAB_BAR_HEIGHT = 72;

export function NovaTabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const dark = currentScheme() === 'dark';
  const barBg = dark ? '#0E0E0E' : '#FFFFFF';
  const activeBg = dark ? '#262626' : '#EDEDEA';
  const on = color.text.primary;
  const off = color.text.tertiary;

  return (
    <View
      style={{
        position: 'absolute',
        left: 16,
        right: 16,
        bottom: Math.max(insets.bottom, 10),
        height: TAB_BAR_HEIGHT,
        borderRadius: TAB_BAR_HEIGHT / 2,
        backgroundColor: barBg,
        flexDirection: 'row',
        padding: 6,
        gap: 4,
        borderWidth: dark ? 0 : 1,
        borderColor: color.border.subtle,
        shadowColor: '#000',
        shadowOpacity: dark ? 0 : 0.08,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 4 },
        elevation: dark ? 0 : 6,
      }}
      accessibilityRole="tablist">
      {state.routes.map((route, i) => {
        const meta = TAB_META[route.name];
        if (!meta) return null;
        const focused = state.index === i;
        const tint = focused ? on : off;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={meta.label}
            onPress={() => {
              if (focused) return;
              haptic.selection();
              navigateToTab(route.key);
            }}
            style={{
              flex: 1,
              borderRadius: (TAB_BAR_HEIGHT - 12) / 2,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              backgroundColor: focused ? activeBg : 'transparent',
            }}>
            {meta.icon === 'logo' ? (
              <Image
                source={dark ? WAVE_LIGHT : WAVE_DARK}
                style={{ width: 30, height: 14, opacity: focused ? 1 : 0.45 }}
                resizeMode="contain"
              />
            ) : (
              <Icon name={meta.icon} size={22} tint={tint} />
            )}
            <Text variant="caption" style={{ color: tint, fontWeight: focused ? '600' : '500', fontSize: 12 }}>
              {meta.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
