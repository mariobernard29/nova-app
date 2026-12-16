/** Charts shared by the score screens (docs/PLAN.md §4.2): weekly bars and the trend line. */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { color, ramp, space } from '@/theme/tokens';

import { AreaChart } from './AreaChart';
import { haptic, Text } from './primitives';
import { useGrow, useSvgId, useWidth } from './useGrow';

const BAR_MAX = 24;

/** Column with a rounded top and a square base. */
const column = (x: number, y: number, w: number, h: number, r = 6) => {
  const k = Math.min(r, h, w / 2);
  return `M ${x} ${y + h} V ${y + k} Q ${x} ${y} ${x + k} ${y} H ${x + w - k} Q ${x + w} ${y} ${x + w} ${y + k} V ${y + h} Z`;
};

/** Bars that grow in; tap one to read its value. A dashed line marks the average. */
export function WeeklyBars({
  data,
  max,
  tint = color.accent.sleep,
  height = 150,
  format = (v) => String(v),
  showAverage = true,
}: {
  /** `detail` is the long name shown when the bar is selected (defaults to the label). */
  data: { label: string; value: number | null; detail?: string }[];
  max: number;
  tint?: string;
  height?: number;
  format?: (v: number) => string;
  showAverage?: boolean;
}) {
  const [w, onLayout] = useWidth();
  const grow = useGrow();
  const id = useSvgId('bars');
  const [sel, setSel] = useState<number | null>(null);
  const [from, to] = ramp(tint);
  const slot = w / data.length;
  const bw = Math.min(BAR_MAX, slot - 8);
  const values = data.map((d) => d.value).filter((v): v is number => v !== null);
  const average = showAverage && values.length > 1 ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const lastWithData = data.findLastIndex((d) => d.value !== null);
  const active = sel ?? (lastWithData >= 0 ? lastWithData : null);
  const current = active === null ? null : data[active];
  const y = (v: number) => height - (Math.min(v, max) / max) * (height - 4);

  return (
    <View style={{ gap: space[2] }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space[2] }}>
          <Text variant="h2">{current?.value != null ? format(current.value) : 'Sin datos'}</Text>
          {current && (
            <Text variant="caption" tone="secondary">
              {current.detail ?? current.label}
            </Text>
          )}
        </View>
        {average !== null && (
          <Text variant="caption" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
            - - Promedio {format(Math.round(average * 10) / 10)}
          </Text>
        )}
      </View>
      <View onLayout={onLayout}>
        <Svg width={w} height={height} pointerEvents="none">
          <Defs>
            <LinearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} y1={height} x2={0} y2={0}>
              <Stop offset="0" stopColor={from} />
              <Stop offset="1" stopColor={to} />
            </LinearGradient>
          </Defs>
          {data.map((_, i) => (
            <Path
              key={`t${i}`}
              d={column(i * slot + (slot - bw) / 2, 0, bw, height)}
              fill={color.text.primary}
              opacity={i === active ? 0.1 : 0.05}
            />
          ))}
          {data.map((d, i) => {
            if (d.value === null) return null;
            const h = Math.max(3, (height - y(d.value)) * grow);
            return (
              <Path
                key={i}
                d={column(i * slot + (slot - bw) / 2, height - h, bw, h)}
                fill={`url(#${id})`}
                opacity={i === active ? 1 : 0.75}
              />
            );
          })}
          <Rect x={0} y={height - 1} width={w} height={1} fill={color.border.default} />
          {average !== null && (
            <Line
              x1={0}
              x2={w}
              y1={y(average)}
              y2={y(average)}
              stroke={color.text.secondary}
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
          )}
        </Svg>
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: -24, flexDirection: 'row' }}>
          {data.map((d, i) => (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityState={{ selected: i === active }}
              accessibilityLabel={`${d.detail ?? d.label}: ${d.value === null ? 'sin datos' : format(d.value)}`}
              onPress={() => {
                haptic.selection();
                setSel(i);
              }}
              style={{ flex: 1 }}
            />
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row' }} pointerEvents="none">
        {data.map((d, i) => (
          <Text
            key={i}
            variant="caption"
            tone={i === active ? 'primary' : 'tertiary'}
            style={{ flex: 1, textAlign: 'center', fontWeight: i === active ? '700' : '400' }}>
            {d.label}
          </Text>
        ))}
      </View>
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
  average,
  tickSteps,
}: {
  values: (number | null)[];
  label: string;
  tint?: string;
  height?: number;
  format?: (v: number) => string;
  average?: number | null;
  tickSteps?: number[];
}) {
  const n = values.length;
  const day = (i: number) => {
    const ago = n - 1 - i;
    if (ago <= 1) return ago ? 'Ayer' : 'Hoy';
    const d = new Date();
    d.setDate(d.getDate() - ago);
    return d.toLocaleDateString('es', { weekday: n <= 7 ? 'short' : undefined, day: 'numeric', month: 'short' });
  };
  return (
    <AreaChart
      points={values.flatMap((y, x) => (y === null ? [] : [{ x, y }]))}
      domain={[0, Math.max(1, n - 1)]}
      maxGap={1}
      tint={tint}
      height={height}
      average={average}
      tickSteps={tickSteps}
      formatY={format}
      formatX={day}
      xLabels={[`Hace ${n - 1} días`, 'Hoy']}
      label={label}
    />
  );
}
