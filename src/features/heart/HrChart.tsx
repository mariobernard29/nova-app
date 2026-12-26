import { View } from 'react-native';

import { color } from '@/theme/tokens';
import { AreaChart } from '@/ui/AreaChart';
import { Text } from '@/ui/primitives';

import type { HrPoint } from './liveSeries';

/** Live HR of the last `seconds`; more than 5 s without a reading shows as a gap. */
export function HrChart({
  points,
  now,
  seconds = 120,
  height = 170,
}: {
  points: HrPoint[];
  /** Right edge of the chart (ms epoch); pass a ticking clock so gaps show up. */
  now: number;
  seconds?: number;
  height?: number;
}) {
  const from = now - seconds * 1000;
  const visible = points.filter((p) => p.t >= from && p.t <= now);
  if (visible.length === 0) {
    return (
      <View style={{ height, alignItems: 'center', justifyContent: 'center' }}>
        <Text variant="label" tone="tertiary">
          Tu pulso aparecerá aquí.
        </Text>
      </View>
    );
  }
  return (
    <AreaChart
      points={visible.map((p) => ({ x: p.t, y: p.bpm }))}
      domain={[from, now]}
      maxGap={5000}
      minSpan={20}
      tint={color.accent.heart}
      height={height}
      formatY={(v) => `${Math.round(v)} lpm`}
      formatX={(t) => (now - t < 2000 ? 'ahora' : `hace ${Math.round((now - t) / 1000)} s`)}
      xTicks={[
        { x: from, label: `−${Math.round(seconds / 60)} min` },
        { x: now, label: 'ahora' },
      ]}
      label="Frecuencia cardiaca en vivo"
    />
  );
}
