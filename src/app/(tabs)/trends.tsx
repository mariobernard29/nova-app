import { useState } from 'react';
import { View } from 'react-native';

import { trendFor, type TrendKey } from '@/features/scores/health';
import { fmtDuration } from '@/features/scores/labels';
import { useHealthData } from '@/features/scores/useHealthData';
import { localDateOf } from '@/lib/dates';
import { color, space } from '@/theme/tokens';
import { Disclaimer, SegmentedTabs, StatTile, TileGrid } from '@/ui/blocks';
import { TrendLine } from '@/ui/charts';
import { glass } from '@/ui/glass';
import { Card, Screen, Text } from '@/ui/primitives';

const METRICS: { key: TrendKey; label: string; tint: () => string; fmt: (v: number) => string; higherIsBetter: boolean }[] = [
  {
    key: 'readiness',
    label: 'Readiness',
    tint: () => color.accent.recovery,
    fmt: (v) => String(Math.round(v)),
    higherIsBetter: true,
  },
  {
    key: 'recovery',
    label: 'Recovery',
    tint: () => color.accent.recovery,
    fmt: (v) => `${Math.round(v)} %`,
    higherIsBetter: true,
  },
  { key: 'sleep_score', label: 'Sueño', tint: () => color.accent.sleep, fmt: (v) => String(Math.round(v)), higherIsBetter: true },
  { key: 'sleep_min', label: 'Horas', tint: () => color.accent.sleep, fmt: (v) => fmtDuration(v), higherIsBetter: true },
  { key: 'strain', label: 'Strain', tint: () => color.accent.strain, fmt: (v) => v.toFixed(1), higherIsBetter: true },
  { key: 'hrv', label: 'HRV', tint: () => color.accent.recovery, fmt: (v) => `${Math.round(v)} ms`, higherIsBetter: true },
  { key: 'rhr', label: 'FC reposo', tint: () => color.accent.heart, fmt: (v) => `${Math.round(v)} lpm`, higherIsBetter: false },
  {
    key: 'steps',
    label: 'Pasos',
    tint: () => color.accent.steps,
    fmt: (v) => Math.round(v).toLocaleString('es'),
    higherIsBetter: true,
  },
];
const RANGES = [
  { key: '7', label: '7 días' },
  { key: '30', label: '30 días' },
  { key: '90', label: '90 días' },
] as const;

export default function TrendsScreen() {
  const [metric, setMetric] = useState<TrendKey>('readiness');
  const [range, setRange] = useState<'7' | '30' | '90'>('7');
  const m = METRICS.find((x) => x.key === metric)!;
  const today = localDateOf(new Date());
  const { data } = useHealthData((repo) => trendFor(repo.db, metric, Number(range), today), [metric, range]);

  const deltaPct = data?.delta != null ? Math.round(data.delta * 100) : null;
  const good = deltaPct === null || deltaPct === 0 ? null : deltaPct > 0 === m.higherIsBetter;

  return (
    <Screen tabBar>
      <Text variant="h1" accessibilityRole="header">
        Tendencias
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {METRICS.map((x) => (
          <Text
            key={x.key}
            onPress={() => setMetric(x.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: x.key === metric }}
            variant="label"
            tone={x.key === metric ? 'primary' : 'secondary'}
            style={{
              fontWeight: x.key === metric ? '700' : '400',
              paddingHorizontal: space[3],
              paddingVertical: space[2],
              borderRadius: 999,
              overflow: 'hidden',
              backgroundColor: x.key === metric ? glass.fillStrong : glass.fill,
              borderWidth: 1.5,
              borderColor: x.key === metric ? x.tint() : 'transparent',
            }}>
            {x.label}
          </Text>
        ))}
      </View>
      <SegmentedTabs options={RANGES.map((r) => ({ key: r.key, label: r.label }))} value={range} onChange={setRange} />
      <Card>
        <Text variant="overline" tone="secondary">
          {m.label} · {range} días
        </Text>
        <TrendLine
          key={`${metric}-${range}`}
          label={`${m.label}, ${range} días`}
          values={data?.points.map((p) => p.value) ?? []}
          tint={m.tint()}
          format={m.fmt}
          average={data?.avg}
          tickSteps={metric === 'sleep_min' ? [30, 60, 120, 240] : undefined}
        />
      </Card>
      <TileGrid>
        <StatTile label="Promedio" value={data?.avg != null ? m.fmt(data.avg) : null} />
        <StatTile
          label="vs periodo anterior"
          value={deltaPct === null ? null : `${deltaPct > 0 ? '+' : ''}${deltaPct} %`}
          sub={good === null ? (deltaPct === null ? 'Sin datos previos' : 'Sin cambio') : good ? 'Mejorando' : 'Empeorando'}
        />
      </TileGrid>
      <Disclaimer />
    </Screen>
  );
}
