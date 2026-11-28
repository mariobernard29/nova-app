import { StyleSheet, View } from 'react-native';

import { color, space } from '@/theme/tokens';
import { Text } from '@/ui/primitives';

/** HR of one local day: one bar per 5-min slot from midnight (gaps stay empty). Plain Views until M5's Skia charts. */
export function DayHrChart({
  points,
  dayStartTs,
  height = 110,
}: {
  points: { ts: number; bpm: number }[];
  dayStartTs: number;
  height?: number;
}) {
  const slots: (number | null)[] = Array.from({ length: 288 }, () => null);
  for (const p of points) {
    const i = Math.floor((p.ts - dayStartTs) / 300);
    if (i >= 0 && i < 288) slots[i] = p.bpm;
  }
  const vals = points.map((p) => p.bpm);
  const lo = vals.length ? Math.min(...vals) - 5 : 40;
  const hi = vals.length ? Math.max(...vals) + 5 : 120;
  const span = Math.max(10, hi - lo);

  return (
    <View accessibilityLabel={`Frecuencia cardiaca de hoy, ${vals.length} lecturas`}>
      <View style={[s.plot, { height }]}>
        {slots.map((v, i) => (
          <View key={i} style={s.slot}>
            {v !== null && (
              <View style={{ height: Math.max(2, ((v - lo) / span) * height), backgroundColor: color.state.danger }} />
            )}
          </View>
        ))}
      </View>
      <View style={s.axis}>
        {['0 h', '6 h', '12 h', '18 h', '24 h'].map((l) => (
          <Text key={l} variant="caption" tone="tertiary">
            {l}
          </Text>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  plot: { flexDirection: 'row', alignItems: 'flex-end' },
  slot: { flex: 1, justifyContent: 'flex-end', height: '100%' },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space[2] },
});
