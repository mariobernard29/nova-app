/** Charts shared by the score screens (docs/PLAN.md §4.2): bars and the trend line. */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';

import { color, space } from '@/theme/tokens';

import { AreaChart } from './AreaChart';
import { zeroTicks } from './chartMath';
import { AverageKey, XLabels, YLabels, type XTick } from './chartParts';
import { haptic, Text } from './primitives';
import { useGrow, useWidth } from './useGrow';
import { useScrub } from './useScrub';

const BAR_MAX = 24;
const TOP = 8;

/** Column with a rounded top and a square base. */
const column = (x: number, y: number, w: number, h: number, r = 4) => {
  const k = Math.min(r, h, w / 2);
  return `M ${x} ${y + h} V ${y + k} Q ${x} ${y} ${x + k} ${y} H ${x + w - k} Q ${x + w} ${y} ${x + w} ${y + k} V ${y + h} Z`;
};

/** Bars from a zero baseline; tap one or slide across them to read each value. A dashed line marks the average. */
export function WeeklyBars({
  data,
  max,
  tint = color.accent.sleep,
  height = 150,
  format = (v) => String(v),
  formatTick = format,
  tickSteps,
  showAverage = true,
}: {
  /** `detail` is the long name shown when the bar is selected (defaults to the label). An empty label is not drawn. */
  data: { label: string; value: number | null; detail?: string }[];
  /** Top of the scale when it is fixed (100, 21…); by default it fits the data. */
  max?: number;
  tint?: string;
  height?: number;
  format?: (v: number) => string;
  /** Short number for the axis. */
  formatTick?: (v: number) => string;
  /** Allowed distances between axis lines, smallest first. */
  tickSteps?: number[];
  showAverage?: boolean;
}) {
  const [w, onLayout] = useWidth();
  const grow = useGrow(600);
  const [sel, setSel] = useState<number | null>(null);
  const values = data.map((d) => d.value).filter((v): v is number => v !== null);
  const ticks = zeroTicks(max ?? Math.max(0, ...values), 3, tickSteps);
  const top = ticks.at(-1)!;
  const gutter = Math.max(...ticks.map((v) => formatTick(v).length)) * 6.4 + 12;
  const plot = w - gutter;
  const slot = plot / data.length;
  const bw = Math.max(3, Math.min(BAR_MAX, slot * 0.62));
  const y = (v: number) => height - (Math.min(v, top) / top) * (height - TOP);

  const average = showAverage && values.length > 1 ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const lastWithData = data.findLastIndex((d) => d.value !== null);
  const active = sel ?? (lastWithData >= 0 ? lastWithData : null);
  const current = active === null ? null : data[active];

  const select = (i: number) => {
    if (i === active) return;
    haptic.selection();
    setSel(i);
  };
  const scrub = useScrub((x) => select(Math.max(0, Math.min(data.length - 1, Math.floor(x / slot)))), undefined, {
    fromStart: false,
  });

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space[2], marginBottom: space[3] }}>
        <Text variant="h2" style={{ fontVariant: ['tabular-nums'] }}>
          {current?.value != null ? format(current.value) : 'Sin datos'}
        </Text>
        <Text variant="caption" tone="secondary" style={{ flex: 1 }}>
          {current ? (current.detail ?? current.label) : ''}
        </Text>
        {average !== null && <AverageKey text={format(Math.round(average * 10) / 10)} />}
      </View>
      <View onLayout={onLayout} {...scrub}>
        <Svg width={w} height={height} pointerEvents="none">
          {ticks.map((v) => (
            <Line
              key={v}
              x1={0}
              x2={plot}
              y1={v === 0 ? height - 0.5 : y(v)}
              y2={v === 0 ? height - 0.5 : y(v)}
              stroke={v === 0 ? color.border.default : color.border.subtle}
              strokeWidth={1}
            />
          ))}
          {data.map((d, i) => {
            if (d.value === null) return null;
            const h = Math.max(2, (height - y(d.value)) * grow);
            return (
              <Path
                key={i}
                d={column(i * slot + (slot - bw) / 2, height - h, bw, h)}
                fill={tint}
                opacity={i === active ? 1 : 0.5}
              />
            );
          })}
          {average !== null && (
            <Line
              x1={0}
              x2={plot}
              y1={y(average)}
              y2={y(average)}
              stroke={color.text.secondary}
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
          )}
        </Svg>
        <YLabels ticks={ticks.slice(1)} y={y} format={formatTick} />
        <View style={{ position: 'absolute', top: 0, left: 0, width: plot, bottom: -24, flexDirection: 'row' }}>
          {data.map((d, i) => (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityState={{ selected: i === active }}
              accessibilityLabel={`${d.detail ?? d.label}: ${d.value === null ? 'sin datos' : format(d.value)}`}
              onPress={() => select(i)}
              style={{ flex: 1 }}
            />
          ))}
        </View>
      </View>
      <XLabels
        ticks={data.flatMap((d, i) => (d.label ? [{ x: i, label: d.label, strong: i === active }] : []))}
        x={(i) => (i + 0.5) * slot}
        width={w}
      />
    </View>
  );
}

/** One value per day, oldest first; the last one is today. */
export function TrendLine({
  values,
  label,
  tint = color.accent.recovery,
  height = 200,
  format = (v) => String(Math.round(v)),
  formatTick,
  average,
  tickSteps,
  yDomain,
}: {
  values: (number | null)[];
  label: string;
  tint?: string;
  height?: number;
  format?: (v: number) => string;
  formatTick?: (v: number) => string;
  average?: number | null;
  tickSteps?: number[];
  yDomain?: [number, number];
}) {
  const n = values.length;
  const dateAt = (i: number) => {
    const d = new Date();
    d.setDate(d.getDate() - (n - 1 - i));
    return d;
  };
  const day = (i: number) => {
    const ago = n - 1 - i;
    if (ago <= 1) return ago ? 'Ayer' : 'Hoy';
    return dateAt(i).toLocaleDateString('es', { weekday: n <= 7 ? 'long' : undefined, day: 'numeric', month: 'short' });
  };
  // A week names every day; longer periods get four evenly spaced dates.
  const at = n <= 7 ? values.map((_, i) => i) : [0, 1, 2, 3].map((k) => Math.round((k * (n - 1)) / 3));
  const xTicks: XTick[] = at.map((i) => ({
    x: i,
    label:
      i === n - 1
        ? 'Hoy'
        : dateAt(i).toLocaleDateString('es', n <= 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }),
  }));
  return (
    <AreaChart
      points={values.flatMap((y, x) => (y === null ? [] : [{ x, y }]))}
      domain={[0, Math.max(1, n - 1)]}
      yDomain={yDomain}
      maxGap={1}
      tint={tint}
      height={height}
      average={average}
      tickSteps={tickSteps}
      formatY={format}
      formatTick={formatTick}
      formatX={day}
      xTicks={xTicks}
      label={label}
    />
  );
}
