import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';

import { UpdateBanner } from '@/features/updates/UpdateBanner';
import { initNotifications } from '@/lib/notifications';
import { useAlarms } from '@/stores/alarmStore';
import { useAuth } from '@/stores/authStore';
import { useBackground } from '@/stores/backgroundStore';
import { useDevice } from '@/stores/deviceStore';
import { useProfile } from '@/stores/profileStore';
import { useSync } from '@/stores/syncStore';
import { useTheme } from '@/stores/themeStore';
import { useUpdates } from '@/stores/updateStore';
import { color, setScheme } from '@/theme/tokens';

export default function RootLayout() {
  const init = useDevice((s) => s.init);
  const initSync = useSync((s) => s.init);
  const initBackground = useBackground((s) => s.init);
  const loadProfile = useProfile((s) => s.load);
  const initAuth = useAuth((s) => s.init);
  const loadTheme = useTheme((s) => s.load);
  const scheme = useTheme((s) => s.scheme);
  const [themeReady, setThemeReady] = useState(false);

  useEffect(() => {
    void loadTheme().finally(() => setThemeReady(true));
    void initAuth();
    useUpdates.getState().init();
    void loadProfile()
      .then(() => init())
      .then(() => Promise.all([initSync(), initBackground(), useAlarms.getState().load(), initNotifications()]));
  }, [init, initSync, initBackground, loadProfile, initAuth, loadTheme]);

  setScheme(scheme);
  if (!themeReady) return null;

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      background: color.bg.base,
      card: color.bg.elevated,
      text: color.text.primary,
      primary: color.icon,
      border: color.border.subtle,
    },
  };

  return (
    // key: a theme switch remounts the tree so every screen re-reads the palette (expo-router keeps the route).
    <ThemeProvider value={navTheme} key={scheme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg.base } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="home" />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        <Stack.Screen name="pair" options={{ presentation: 'modal' }} />
        <Stack.Screen name="settings" />
        <Stack.Screen name="device" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="account" />
        <Stack.Screen name="live-hr" />
        <Stack.Screen name="data" />
        <Stack.Screen name="sleep" />
        <Stack.Screen name="recovery" />
        <Stack.Screen name="strain" />
        <Stack.Screen name="health" />
        <Stack.Screen name="alarms" />
        <Stack.Screen name="sleep-planner" />
        <Stack.Screen name="food-search" />
        <Stack.Screen name="food-scan" />
        <Stack.Screen name="food-custom" />
        <Stack.Screen name="food/[id]" />
      </Stack>
      <UpdateBanner />
    </ThemeProvider>
  );
}
