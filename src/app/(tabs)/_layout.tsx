import { Redirect, Tabs } from 'expo-router';

import { useProfile } from '@/stores/profileStore';
import { color } from '@/theme/tokens';
import { Icon, type IconName } from '@/ui/icons';
import { haptic } from '@/ui/primitives';

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Hoy', icon: 'today' },
  { name: 'trends', title: 'Tendencias', icon: 'trends' },
  { name: 'activity', title: 'Actividad', icon: 'activity' },
  { name: 'journal', title: 'Diario', icon: 'journal' },
];

export default function TabsLayout() {
  const { loaded, profile } = useProfile();
  if (loaded && !profile) return <Redirect href="/onboarding" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.text.primary,
        tabBarInactiveTintColor: color.text.tertiary,
        tabBarStyle: { backgroundColor: color.bg.elevated, borderTopColor: color.border.subtle },
        tabBarLabelStyle: { fontSize: 11 },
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
  );
}
