/** Small SVG charts (docs/PLAN.md §4.2): weekly bars and a trend line with gaps for missing days. */
import { useState } from 'react';
import { type LayoutChangeEvent, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Line, Path, Rect, Stop } from 'react-native-svg';

import { color, space } from '@/theme/tokens';

import { Text } from './primitives';

function useWidth(initial = 300) {
  const [w, setW] = useState(initial);
  return [w, (e: LayoutChangeEvent) => setW(Math.max(100, e.nativeEvent.layout.width))] as const;
}

export function WeeklyBars({
  data,
  max,
  tint = color.accent.sleep,
  height = 120,
  format = (v) => String(v),
}: {
  data: { label: string; value: number | null }[];
  max: number;
  tint?: string;
  height?: number;
  format?: (v: number) => string;
}) {
  const [w, onLayout] = useWidth();
  const gap = 10;
  const bw = (w - gap * (data.length - 1)) / data.length;
  const plotH = height - 18;
  return (
    <View
      onLayout={onLayout}
      accessibilityLabel={`Gráfica de barras: ${data.map((d) => `${d.label} ${d.value ?? 'sin datos'}`).join(', ')}`}>
      <Svg width={w} height={height}>
        {data.map((d, i) => {
          const h = d.value === null ? 0 : Math.max(4, (Math.min(d.value, max) / max) * plotH);
          return (
            <Rect
              key={i}
              x={i * (bw + gap)}
              y={plotH - h}
              width={bw}
              height={h || 2}
              rx={6}
              fill={d.value === null ? color.surface[3] : tint}
              opacity={i === data.length - 1 ? 1 : 0.65}
            />
          );
        })}
      </Svg>
      <View style={{ flexDirection: 'row', gap, marginTop: -14 }}>
        {data.map((d, i) => (
          <View key={i} style={{ width: bw, alignItems: 'center' }}>
            <Text variant="caption" tone={i === data.length - 1 ? 'primary' : 'tertiary'}>
              {d.label}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap, marginTop: 2 }}>
        {data.map((d, i) => (
          <View key={i} style={{ width: bw, alignItems: 'center' }}>
            <Text variant="caption" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
              {d.value === null ? '—' : format(d.value)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function TrendLine({
  values,
  tint = color.accent.recovery,
  height = 160,
  band,
}: {
  values: (number | null)[];
  tint?: string;
  height?: number;
  /** Optional shaded personal range [lo, hi]. */
  band?: [number, number] | null;
}) {
  const [w, onLayout] = useWidth();
  const xs = values.filter((v): v is number => v !== null);
  if (xs.length === 0) {
    return (
      <View style={{ height, alignItems: 'center', justifyContent: 'center' }}>
        <Text variant="label" tone="tertiary">
          Aún no hay datos en este periodo.
        </Text>
      </View>
    );
  }
  let lo = Math.min(...xs, band?.[0] ?? Infinity);
  let hi = Math.max(...xs, band?.[1] ?? -Infinity);
  if (hi - lo < 1) {
    lo -= 1;
    hi += 1;
  }
  const pad = (hi - lo) * 0.15;
  lo -= pad;
  hi += pad;
  const n = values.length;
  const x = (i: number) => (n === 1 ? w / 2 : (i / (n - 1)) * (w - 8) + 4);
  const y = (v: number) => height - 8 - ((v - lo) / (hi - lo)) * (height - 16);

  // Split into runs of consecutive values so missing days leave gaps.
  const runs: { i: number; v: number }[][] = [];
  values.forEach((v, i) => {
    if (v === null) return;
    const last = runs.at(-1);
    if (last && last.at(-1)!.i === i - 1) last.push({ i, v });
    else runs.push([{ i, v }]);
  });
  const line = (r: { i: number; v: number }[]) => r.map((p, k) => `${k ? 'L' : 'M'} ${x(p.i)} ${y(p.v)}`).join(' ');
  const area = (r: { i: number; v: number }[]) => `${line(r)} L ${x(r.at(-1)!.i)} ${height} L ${x(r[0].i)} ${height} Z`;
  const lastPoint = runs.at(-1)!.at(-1)!;

  return (
    <View onLayout={onLayout}>
      <Svg width={w} height={height}>
        <Defs>
          <LinearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={tint} stopOpacity={0.28} />
            <Stop offset="1" stopColor={tint} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {band && <Rect x={0} y={y(band[1])} width={w} height={Math.max(1, y(band[0]) - y(band[1]))} fill={tint} opacity={0.08} />}
        <Line x1={0} x2={w} y1={height - 0.5} y2={height - 0.5} stroke={color.border.default} />
        {runs.map((r, k) => (
          <Path key={`a${k}`} d={area(r)} fill="url(#trendFill)" />
        ))}
        {runs.map((r, k) =>
          r.length > 1 ? (
            <Path
              key={`l${k}`}
              d={line(r)}
              stroke={tint}
              strokeWidth={2.5}
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : (
            <Circle key={`l${k}`} cx={x(r[0].i)} cy={y(r[0].v)} r={3} fill={tint} />
          ),
        )}
        <Circle cx={x(lastPoint.i)} cy={y(lastPoint.v)} r={5} fill={color.bg.base} stroke={tint} strokeWidth={2.5} />
      </Svg>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: space[1] }}>
        <Text variant="caption" tone="tertiary">
          Hace {n - 1} días
        </Text>
        <Text variant="caption" tone="tertiary">
          Hoy
        </Text>
      </View>
    </View>
  );
}
