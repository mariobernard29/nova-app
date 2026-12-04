import { StyleSheet, View } from 'react-native';

import { color, radius, space, themed } from '@/theme/tokens';
import { Text } from '@/ui/primitives';

import type { HrPoint } from './liveSeries';

/**
 * Bar chart of the last `seconds` of live HR, one bar per second (gaps stay empty).
 * Plain Views on purpose: no extra native dependency until the Skia charts of M5.
 */
export function HrChart({
  points,
  now,
  seconds = 120,
  height = 140,
}: {
  points: HrPoint[];
  /** Right edge of the chart (ms epoch); pass a ticking clock so gaps show up. */
  now: number;
  seconds?: number;
  height?: number;
}) {
  const slots: (number | null)[] = Array.from({ length: seconds }, () => null);
  for (const p of points) {
    const idx = seconds - 1 - Math.round((now - p.t) / 1000);
    if (idx >= 0 && idx < seconds) slots[idx] = p.bpm;
  }
  const values = slots.filter((v): v is number => v !== null);
  const lo = values.length ? Math.min(...values) - 5 : 50;
  const hi = values.length ? Math.max(...values) + 5 : 100;
  const span = Math.max(10, hi - lo);

  return (
    <View accessibilityLabel={values.length ? `Gráfica de frecuencia cardiaca, ${values.length} lecturas` : 'Sin lecturas aún'}>
      <View style={[s.plot, { height }]}>
        {slots.map((v, i) => (
          <View key={i} style={s.slot}>
            {v !== null && (
              <View style={[s.bar, { height: Math.max(3, ((v - lo) / span) * height), opacity: 0.45 + 0.55 * (i / seconds) }]} />
            )}
          </View>
        ))}
      </View>
      <View style={s.axis}>
        <Text variant="caption" tone="tertiary">
          −{Math.round(seconds / 60)} min
        </Text>
        <Text variant="caption" tone="tertiary">
          {values.length ? `${Math.round(lo + 5)}–${Math.round(hi - 5)} lpm` : ''}
        </Text>
        <Text variant="caption" tone="tertiary">
          ahora
        </Text>
      </View>
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    plot: { flexDirection: 'row', alignItems: 'flex-end', gap: 1, overflow: 'hidden' },
    slot: { flex: 1, justifyContent: 'flex-end', height: '100%' },
    bar: { backgroundColor: color.state.danger, borderTopLeftRadius: radius.chip / 4, borderTopRightRadius: radius.chip / 4 },
    axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space[2] },
  }),
);
