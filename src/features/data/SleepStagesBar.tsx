import { StyleSheet, View } from 'react-native';
import Svg, { ClipPath, Defs, G, Line, Rect } from 'react-native-svg';

import type { SleepStageName } from '@/db/healthRepo';
import { color, space } from '@/theme/tokens';
import { XLabels } from '@/ui/chartParts';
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
const LANE = 20;
const GAP = 14;
const CHART_H = LANES.length * LANE + (LANES.length - 1) * GAP;
/** Column for the lane names, so a stage never depends on its color alone. */
const NAMES = 68;
/** "unknown" counts as asleep, so it shares the light lane in a neutral color. */
const laneY = (st: SleepStageName) => LANES.indexOf(st === 'unknown' ? 'light' : st) * (LANE + GAP);

const clock = (sec: number) => new Date(sec * 1000).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });

/** The night as a hypnogram: one named lane per stage (awake on top, deep at the bottom), time from left to right. */
export function SleepStagesBar({
  segments,
  startTs,
  endTs,
}: {
  segments: { minutes: number; stage: SleepStageName }[];
  /** Seconds epoch of the night's limits, for the time axis. */
  startTs: number;
  endTs: number;
}) {
  const [w, onLayout] = useWidth();
  const grow = useGrow(700);
  const id = useSvgId('sleep');
  const plot = w - NAMES;
  const total = segments.reduce((a, s) => a + s.minutes, 0) || 1;
  const starts = segments.map((_, i) => NAMES + (segments.slice(0, i).reduce((a, s) => a + s.minutes, 0) / total) * plot);
  return (
    <View onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel="Etapas de sueño de la noche">
      <Svg width={w} height={CHART_H}>
        <Defs>
          <ClipPath id={id}>
            <Rect x={0} y={0} width={Math.max(0.1, NAMES + plot * grow)} height={CHART_H} />
          </ClipPath>
        </Defs>
        {LANES.map((st) => (
          <Line
            key={st}
            x1={NAMES}
            x2={w}
            y1={laneY(st) + LANE / 2}
            y2={laneY(st) + LANE / 2}
            stroke={color.border.subtle}
            strokeWidth={1}
          />
        ))}
        <G clipPath={`url(#${id})`}>
          {segments.slice(1).map((seg, i) => (
            <Line
              key={i}
              x1={starts[i + 1]}
              x2={starts[i + 1]}
              y1={laneY(segments[i].stage) + LANE / 2}
              y2={laneY(seg.stage) + LANE / 2}
              stroke={color.border.default}
              strokeWidth={1}
            />
          ))}
          {segments.map((seg, i) => {
            const bw = Math.max(2, (seg.minutes / total) * plot);
            return (
              <Rect
                key={i}
                x={starts[i]}
                y={laneY(seg.stage)}
                width={bw}
                height={LANE}
                rx={Math.min(4, bw / 2)}
                fill={stageColor(seg.stage)}
              />
            );
          })}
        </G>
      </Svg>
      {LANES.map((st) => (
        <Text
          key={st}
          variant="caption"
          tone="secondary"
          numberOfLines={1}
          style={{ position: 'absolute', left: 0, width: NAMES - 6, top: laneY(st) + (LANE - 16) / 2 }}>
          {STAGE_LABEL[st]}
        </Text>
      ))}
      <XLabels
        ticks={[
          { x: 0, label: clock(startTs) },
          { x: 1, label: clock(endTs) },
        ]}
        x={(t) => (t === 0 ? NAMES + 16 : w)}
        width={w}
      />
    </View>
  );
}

/** Time in each stage, one row per stage so the numbers line up. */
export function StageLegend({ byStage, asleepMin }: { byStage: Record<SleepStageName, number>; asleepMin: number }) {
  return (
    <View style={{ gap: space[2] }}>
      {[...LANES, ...(byStage.unknown > 0 ? (['unknown'] as const) : [])].map((st) => (
        <View key={st} style={s.item}>
          <View style={[s.dot, { backgroundColor: stageColor(st) }]} />
          <Text variant="label" tone="secondary" style={{ flex: 1 }}>
            {STAGE_LABEL[st]}
          </Text>
          <Text variant="label" tone="tertiary" style={s.num}>
            {st !== 'awake' && asleepMin ? `${Math.round((byStage[st] / asleepMin) * 100)} %` : ''}
          </Text>
          <Text variant="label" style={[s.num, s.time]}>
            {fmtMin(byStage[st])}
          </Text>
        </View>
      ))}
    </View>
  );
}

export const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`);

const s = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  dot: { width: 8, height: 8, borderRadius: 4 },
  num: { fontVariant: ['tabular-nums'], textAlign: 'right' },
  time: { minWidth: 88, fontWeight: '600' },
});
