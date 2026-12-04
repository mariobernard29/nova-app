import { StyleSheet, View } from 'react-native';

import { color, radius, themed } from '@/theme/tokens';
import { Text } from '@/ui/primitives';

export function BatteryGauge({ level, charging }: { level: number; charging: boolean }) {
  const tone = level <= 15 ? color.state.danger : level <= 30 ? color.state.warning : color.accent.recovery;
  return (
    <View style={s.wrap} accessibilityLabel={`Batería ${level} %${charging ? ', cargando' : ''}`}>
      <View style={s.body}>
        <View style={[s.fill, { width: `${Math.max(4, Math.min(100, level))}%`, backgroundColor: tone }]} />
      </View>
      <View style={s.cap} />
      <Text variant="label" style={{ marginLeft: 8, fontVariant: ['tabular-nums'] }}>
        {level} %{charging ? ' ⚡' : ''}
      </Text>
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    wrap: { flexDirection: 'row', alignItems: 'center' },
    body: {
      width: 34,
      height: 16,
      borderRadius: 4,
      borderWidth: 1.5,
      borderColor: color.text.secondary,
      padding: 2,
      overflow: 'hidden',
    },
    fill: { height: '100%', borderRadius: radius.chip / 5 },
    cap: { width: 2.5, height: 7, marginLeft: 1.5, borderRadius: 1, backgroundColor: color.text.secondary },
  }),
);
