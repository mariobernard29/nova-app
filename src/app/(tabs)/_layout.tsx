import { Redirect, Tabs } from 'expo-router';

import { useProfile } from '@/stores/profileStore';
import { color } from '@/theme/tokens';
import { NovaTabBar, TAB_META } from '@/ui/TabBar';

/** Inicio · Tendencias · Actividad · Diario, with the floating NŌVA bar. */
export default function TabsLayout() {
  const { loaded, profile } = useProfile();
  if (loaded && !profile) return <Redirect href="/onboarding" />;

  return (
    <Tabs
      tabBar={(props) => <NovaTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.bg.base } }}>
      {Object.entries(TAB_META).map(([name, m]) => (
        <Tabs.Screen key={name} name={name} options={{ title: m.label }} />
      ))}
    </Tabs>
  );
}
