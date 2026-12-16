import { StyleSheet, View } from 'react-native';
import Svg, { ClipPath, Defs, G, Line, Rect } from 'react-native-svg';

import type { SleepStageName } from '@/db/healthRepo';
import { color, space } from '@/theme/tokens';
import { Text } from '@/ui/primitives';
import { useGrow, useSvgId, useWidth } from '@/ui/useGrow';

const stageColor = (s: SleepStageName) => (s === 'unknown' ? color.text.tertiary : color.sleepStage[s]);
export const STAGE_LABEL: Record<SleepStageName, string> = {
  awake: 'Despierto',
  rem: 'REM',
  light: 'Ligero',
  deep: 'Profundo',
  unknown: 'Otro',
};

const LANES: SleepStageName[] = ['awake', 'rem', 'light', 'deep'];
const LANE = 24;
const GAP = 8;
const CHART_H = LANES.length * LANE + (LANES.length - 1) * GAP;
/** "unknown" counts as asleep, so it shares the light lane in a neutral color. */
const laneY = (st: SleepStageName) => LANES.indexOf(st === 'unknown' ? 'light' : st) * (LANE + GAP);

/** The night as a hypnogram: one lane per stage (awake on top, deep at the bottom), time from left to right. */
export function SleepStagesBar({ segments }: { segments: { minutes: number; stage: SleepStageName }[] }) {
  const [w, onLayout] = useWidth();
  const grow = useGrow(1000);
  const id = useSvgId('sleep');
  const total = segments.reduce((a, s) => a + s.minutes, 0) || 1;
  const starts = segments.map((_, i) => (segments.slice(0, i).reduce((a, s) => a + s.minutes, 0) / total) * w);
  return (
    <View onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel="Etapas de sueño de la noche">
      <Svg width={w} height={CHART_H}>
        <Defs>
          <ClipPath id={id}>
            <Rect x={0} y={0} width={Math.max(0.1, w * grow)} height={CHART_H} />
          </ClipPath>
        </Defs>
        {LANES.map((st) => (
          <Rect key={st} x={0} y={laneY(st)} width={w} height={LANE} rx={6} fill={stageColor(st)} opacity={0.1} />
        ))}
        <G clipPath={`url(#${id})`}>
          {segments.slice(1).map((seg, i) => (
            <Line
              key={i}
              x1={starts[i + 1]}
              x2={starts[i + 1]}
              y1={laneY(segments[i].stage) + LANE / 2}
              y2={laneY(seg.stage) + LANE / 2}
              stroke={color.text.tertiary}
              strokeWidth={1}
              opacity={0.6}
            />
          ))}
          {segments.map((seg, i) => {
            const bw = Math.max(2, (seg.minutes / total) * w);
            return (
              <Rect
                key={i}
                x={starts[i]}
                y={laneY(seg.stage)}
                width={bw}
                height={LANE}
                rx={Math.min(5, bw / 2)}
                fill={stageColor(seg.stage)}
              />
            );
          })}
        </G>
      </Svg>
    </View>
  );
}

export function StageLegend({ byStage, asleepMin }: { byStage: Record<SleepStageName, number>; asleepMin: number }) {
  return (
    <View style={s.legend}>
      {(['deep', 'light', 'rem', 'awake'] as const).map((st) => (
        <View key={st} style={s.item}>
          <View style={[s.dot, { backgroundColor: stageColor(st) }]} />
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
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  item: { flexDirection: 'row', alignItems: 'center', gap: space[1] + 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
