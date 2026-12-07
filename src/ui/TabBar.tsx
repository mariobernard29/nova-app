/**
 * Bottom bar: a rounded dark bar with five tabs (outline icon over its label; Home uses the NŌVA wave) and, beside it, a round
 * button with the band — its ring shows the battery — that opens the band's page.
 */
import { router, type Href } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import { Image, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { useDevice } from '@/stores/deviceStore';
import { color, currentScheme } from '@/theme/tokens';

import { Icon, type IconName } from './icons';
import { haptic, Text } from './primitives';

const BAND_LIGHT = require('../../assets/brand/band-line.png');
const BAND_DARK = require('../../assets/brand/band-line-dark.png');
/** NŌVA wave isotype (monochrome; tinted with the tab colour). */
const WAVE = require('../../assets/brand/wave.png');
const WAVE_RATIO = 1024 / 456;

export const TAB_META: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'Inicio', icon: 'home' },
  trends: { label: 'Tendencia', icon: 'trends' },
  activity: { label: 'Actividad', icon: 'activity' },
  food: { label: 'Comida', icon: 'food' },
  journal: { label: 'Diario', icon: 'journal' },
};

export const TAB_BAR_HEIGHT = 64;

function BandButton({ size, bg, rim }: { size: number; bg: string; rim: string }) {
  const battery = useDevice((d) => d.battery);
  const status = useDevice((d) => d.status);
  const dark = currentScheme() === 'dark';
  const r = size / 2 - 2.5;
  const c = 2 * Math.PI * r;
  const level = battery ? Math.max(0, Math.min(100, battery.level)) / 100 : 0;
  const tint = !battery ? color.text.tertiary : battery.level <= 20 ? color.state.warning : color.state.success;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Tu pulsera${battery ? `, batería ${battery.level} %` : ''}`}
      onPress={() => {
        haptic.selection();
        router.push('/device' as Href);
      }}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        borderWidth: 1,
        borderColor: rim,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.75 : 1,
      })}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color.border.default} strokeWidth={2} fill="none" />
        {battery && (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={tint}
            strokeWidth={2}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${c * level} ${c}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            opacity={status === 'connected' ? 1 : 0.45}
          />
        )}
      </Svg>
      <Image source={dark ? BAND_LIGHT : BAND_DARK} style={{ width: size * 0.42, height: size * 0.56 }} resizeMode="contain" />
    </Pressable>
  );
}

export function NovaTabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const dark = currentScheme() === 'dark';
  const bg = dark ? '#121212' : '#FFFFFF';
  const rim = dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
  const on = color.text.primary;
  const off = color.text.tertiary;

  return (
    <View
      style={{
        position: 'absolute',
        left: 12,
        right: 12,
        bottom: Math.max(insets.bottom, 10),
        height: TAB_BAR_HEIGHT,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
      }}>
      <View
        accessibilityRole="tablist"
        style={{
          flex: 1,
          height: TAB_BAR_HEIGHT,
          borderRadius: 22,
          backgroundColor: bg,
          borderWidth: 1,
          borderColor: rim,
          flexDirection: 'row',
          paddingHorizontal: 6,
          shadowColor: '#000',
          shadowOpacity: dark ? 0.5 : 0.1,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 6 },
          elevation: 8,
        }}>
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
              style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
              {route.name === 'index' ? (
                <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
                  <Image source={WAVE} style={{ width: 26, height: 26 / WAVE_RATIO, tintColor: tint }} resizeMode="contain" />
                </View>
              ) : (
                <Icon name={meta.icon} size={22} tint={tint} />
              )}
              <Text
                variant="caption"
                style={{ color: tint, fontWeight: focused ? '700' : '500', fontSize: 10, letterSpacing: 0 }}>
                {meta.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <BandButton size={TAB_BAR_HEIGHT} bg={bg} rim={rim} />
    </View>
  );
}
