import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { useDevice } from '@/stores/deviceStore';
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
  useEffect(() => {
    void init();
  }, [init]);

  return (
    <ThemeProvider value={theme}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg.base } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="pair" options={{ presentation: 'modal' }} />
        <Stack.Screen name="live-hr" />
      </Stack>
    </ThemeProvider>
  );
}
