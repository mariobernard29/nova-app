import { StyleSheet, View } from 'react-native';

import { color } from '@/theme/tokens';

import { Text } from './primitives';

/** Text stand-in for the NŌVA wordmark until the SVG logo is available (docs/PLAN.md §8, question 5). */
export function Wordmark({ size = 20 }: { size?: number }) {
  return (
    <View style={s.wrap} accessibilityLabel="NŌVA" accessibilityRole="header">
      <Text style={[s.text, { fontSize: size, letterSpacing: size * 0.55, lineHeight: size * 1.4 }]}>NŌVA</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center' },
  text: { color: color.text.primary, fontWeight: '400' },
});
