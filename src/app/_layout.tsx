import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { useBackground } from '@/stores/backgroundStore';
import { useDevice } from '@/stores/deviceStore';
import { useProfile } from '@/stores/profileStore';
import { useSync } from '@/stores/syncStore';
import { color } from '@/theme/tokens';

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: color.bg.base,
    card: color.bg.elevated,
    text: color.text.primary,
    primary: color.brand[300],
  },
};

export default function RootLayout() {
  const init = useDevice((s) => s.init);
  const initSync = useSync((s) => s.init);
  const initBackground = useBackground((s) => s.init);
  const loadProfile = useProfile((s) => s.load);
  useEffect(() => {
    void loadProfile()
      .then(() => init())
      .then(() => Promise.all([initSync(), initBackground()]));
  }, [init, initSync, initBackground, loadProfile]);

  return (
    <ThemeProvider value={theme}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg.base } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="home" />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        <Stack.Screen name="pair" options={{ presentation: 'modal' }} />
        <Stack.Screen name="device" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="live-hr" />
        <Stack.Screen name="data" />
        <Stack.Screen name="sleep" />
        <Stack.Screen name="recovery" />
        <Stack.Screen name="strain" />
        <Stack.Screen name="health" />
      </Stack>
    </ThemeProvider>
  );
}
