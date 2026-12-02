import { Redirect, Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useProfile } from '@/stores/profileStore';
import { color } from '@/theme/tokens';
import { GlassBarBackground, GlassTarget } from '@/ui/glass';
import { Icon, type IconName } from '@/ui/icons';
import { haptic } from '@/ui/primitives';

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Hoy', icon: 'today' },
  { name: 'trends', title: 'Tendencias', icon: 'trends' },
  { name: 'activity', title: 'Actividad', icon: 'activity' },
  { name: 'journal', title: 'Diario', icon: 'journal' },
];

const BAR_H = 64;
const BAR_R = BAR_H / 2;

/** Floating liquid-glass tab bar over the content (screens leave room with <Screen tabBar>). */
export default function TabsLayout() {
  const { loaded, profile } = useProfile();
  const insets = useSafeAreaInsets();
  if (loaded && !profile) return <Redirect href="/onboarding" />;

  return (
    <GlassTarget>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: color.text.primary,
          tabBarInactiveTintColor: color.text.tertiary,
          tabBarStyle: {
            position: 'absolute',
            left: 20,
            right: 20,
            marginHorizontal: 20,
            bottom: Math.max(insets.bottom, 12),
            height: BAR_H,
            paddingBottom: 0,
            paddingTop: 6,
            borderRadius: BAR_R,
            borderTopWidth: 0,
            backgroundColor: 'transparent',
            elevation: 0,
          },
          tabBarItemStyle: { paddingVertical: 4 },
          tabBarLabelStyle: { fontSize: 11, fontWeight: '500' },
          tabBarBackground: () => <GlassBarBackground radius={BAR_R} />,
          sceneStyle: { backgroundColor: color.bg.base },
        }}
        screenListeners={{ tabPress: () => haptic.selection() }}>
        {TABS.map((t) => (
          <Tabs.Screen
            key={t.name}
            name={t.name}
            options={{ title: t.title, tabBarIcon: ({ color: c }) => <Icon name={t.icon} size={22} tint={String(c)} /> }}
          />
        ))}
      </Tabs>
    </GlassTarget>
  );
}
