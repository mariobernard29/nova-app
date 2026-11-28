import { StyleSheet, View } from 'react-native';

import type { SleepStageName } from '@/db/healthRepo';
import { color, radius, space } from '@/theme/tokens';
import { Text } from '@/ui/primitives';

const STAGE_COLOR: Record<SleepStageName, string> = { ...color.sleepStage, unknown: color.text.tertiary };
export const STAGE_LABEL: Record<SleepStageName, string> = {
  awake: 'Despierto',
  rem: 'REM',
  light: 'Ligero',
  deep: 'Profundo',
  unknown: 'Otro',
};

/** The night as a horizontal strip, one block per stage segment, proportional to its length. */
export function SleepStagesBar({ segments }: { segments: { minutes: number; stage: SleepStageName }[] }) {
  const total = segments.reduce((a, s) => a + s.minutes, 0) || 1;
  return (
    <View style={s.bar} accessibilityLabel="Etapas de sueño de la noche">
      {segments.map((seg, i) => (
        <View key={i} style={{ flex: seg.minutes / total, backgroundColor: STAGE_COLOR[seg.stage] }} />
      ))}
    </View>
  );
}

export function StageLegend({ byStage, asleepMin }: { byStage: Record<SleepStageName, number>; asleepMin: number }) {
  return (
    <View style={s.legend}>
      {(['deep', 'light', 'rem', 'awake'] as const).map((st) => (
        <View key={st} style={s.item}>
          <View style={[s.dot, { backgroundColor: STAGE_COLOR[st] }]} />
          <Text variant="caption" tone="secondary">
            {STAGE_LABEL[st]} {fmtMin(byStage[st])}
            {st !== 'awake' && asleepMin ? ` · ${Math.round((byStage[st] / asleepMin) * 100)} %` : ''}
          </Text>
        </View>
      ))}
    </View>
  );
}

export const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`);

const s = StyleSheet.create({
  bar: { flexDirection: 'row', height: 28, borderRadius: radius.chip, overflow: 'hidden', gap: 1 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  item: { flexDirection: 'row', alignItems: 'center', gap: space[1] + 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
