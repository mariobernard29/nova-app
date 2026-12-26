import { useState } from 'react';
import { View } from 'react-native';

import { trendFor, type TrendKey } from '@/features/scores/health';
import { fmtDuration } from '@/features/scores/labels';
import { useHealthData } from '@/features/scores/useHealthData';
import { localDateOf } from '@/lib/dates';
import { color, radius, space } from '@/theme/tokens';
import { Disclaimer, SegmentedTabs, StatTile, TileGrid } from '@/ui/blocks';
import { TrendLine } from '@/ui/charts';
import { glass } from '@/ui/glass';
import { Card, haptic, Screen, Text } from '@/ui/primitives';
import { Touchable } from '@/ui/Touchable';

interface Metric {
  key: TrendKey;
  label: string;
  tint: () => string;
  fmt: (v: number) => string;
  higherIsBetter: boolean;
  /** Scores keep their full scale, so a small change looks small. The rest fit their data. */
  scale?: [number, number];
  steps?: number[];
  tick?: (v: number) => string;
}

const round = (v: number) => String(Math.round(v));
const METRICS: Metric[] = [
  {
    key: 'readiness',
    label: 'Readiness',
    tint: () => color.accent.recovery,
    fmt: round,
    higherIsBetter: true,
    scale: [0, 100],
    steps: [25],
  },
  {
    key: 'recovery',
    label: 'Recovery',
    tint: () => color.accent.recovery,
    fmt: (v) => `${Math.round(v)} %`,
    higherIsBetter: true,
    scale: [0, 100],
    steps: [25],
  },
  {
    key: 'sleep_score',
    label: 'Sueño',
    tint: () => color.accent.sleep,
    fmt: round,
    higherIsBetter: true,
    scale: [0, 100],
    steps: [25],
  },
  {
    key: 'sleep_min',
    label: 'Horas',
    tint: () => color.accent.sleep,
    fmt: (v) => fmtDuration(v),
    higherIsBetter: true,
    steps: [30, 60, 120, 240],
    tick: (v) => `${(v / 60).toLocaleString('es')} h`,
  },
  {
    key: 'strain',
    label: 'Strain',
    tint: () => color.accent.strain,
    fmt: (v) => v.toFixed(1),
    higherIsBetter: true,
    scale: [0, 21],
    steps: [7],
  },
  { key: 'hrv', label: 'HRV', tint: () => color.accent.recovery, fmt: (v) => `${Math.round(v)} ms`, higherIsBetter: true },
  { key: 'rhr', label: 'FC reposo', tint: () => color.accent.heart, fmt: (v) => `${Math.round(v)} lpm`, higherIsBetter: false },
  {
    key: 'steps',
    label: 'Pasos',
    tint: () => color.accent.steps,
    fmt: (v) => Math.round(v).toLocaleString('es'),
    higherIsBetter: true,
    tick: (v) => (v >= 1000 ? `${(v / 1000).toLocaleString('es')} k` : String(v)),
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
        {METRICS.map((x) => {
          const active = x.key === metric;
          return (
            <Touchable
              key={x.key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                if (active) return;
                haptic.selection();
                setMetric(x.key);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: space[3],
                minHeight: 38,
                borderRadius: radius.pill,
                backgroundColor: active ? color.text.primary : glass.fill,
              }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: x.tint() }} />
              <Text variant="label" tone={active ? 'inverse' : 'secondary'} style={{ fontWeight: active ? '600' : '500' }}>
                {x.label}
              </Text>
            </Touchable>
          );
        })}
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
          tickSteps={m.steps}
          formatTick={m.tick}
          yDomain={m.scale}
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
