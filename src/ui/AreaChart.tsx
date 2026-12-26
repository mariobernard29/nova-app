/**
 * The line chart behind trends and heart rate. The value reads above the plot: the latest one at rest, and the one
 * under your finger while you drag. Missing data leaves a gap. Single series, so the card title names it.
 */
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { color, space } from '@/theme/tokens';

import { AverageKey, XLabels, YLabels, type XTick } from './chartParts';
import { nearest, niceTicks, smoothPath, splitRuns } from './chartMath';
import { haptic, Text } from './primitives';
import { useGrow, useSvgId, useWidth } from './useGrow';
import { useScrub } from './useScrub';

/** Each reading gets its own dot only when neighbours are at least this far apart. */
const DOT_SPACING = 18;
/** Up to this many points, scrubbing gives a tick you can feel on each one. */
const TICKS_MAX = 31;

export function AreaChart({
  points,
  domain,
  yDomain,
  maxGap,
  tint,
  height = 170,
  minSpan = 2,
  average,
  tickSteps,
  formatY,
  formatTick = (v) => String(v),
  formatX,
  xTicks,
  label,
  compact = false,
}: {
  /** Sorted by x. */
  points: { x: number; y: number }[];
  domain: [number, number];
  /** Fixed scale for metrics with known limits (0–100…); otherwise it fits the data. */
  yDomain?: [number, number];
  /** Larger x distances between neighbours are drawn as a gap. */
  maxGap: number;
  tint: string;
  height?: number;
  minSpan?: number;
  average?: number | null;
  tickSteps?: number[];
  /** Full value with its unit, for the readout. */
  formatY: (v: number) => string;
  /** Short number for the axis. */
  formatTick?: (v: number) => string;
  formatX: (x: number) => string;
  xTicks: XTick[];
  /** What the chart shows, for screen readers. */
  label: string;
  /** Only the line and its time axis, for small previews. */
  compact?: boolean;
}) {
  const [w, onLayout] = useWidth();
  const grow = useGrow(700);
  const id = useSvgId('area');
  const [picked, setPicked] = useState<number | null>(null);

  const ys = points.map((p) => p.y);
  let lo = Math.min(...ys, average ?? Infinity);
  let hi = Math.max(...ys, average ?? -Infinity);
  const missing = minSpan - (hi - lo);
  if (missing > 0) {
    lo -= missing / 2;
    hi += missing / 2;
  }
  const pad = (hi - lo) * 0.12;
  lo = yDomain ? yDomain[0] : lo - pad;
  hi = yDomain ? yDomain[1] : hi + pad;

  const ticks = compact || points.length === 0 ? [] : niceTicks(lo, hi, 4, tickSteps);
  // Axis numbers live in their own column on the right, next to the latest value, never on top of the line.
  const gutter = compact ? 6 : Math.max(0, ...ticks.map((v) => formatTick(v).length)) * 6.4 + 12;
  const left = 6;
  const right = w - gutter;
  const top = 8;
  const bottom = height - 6;
  const span = domain[1] - domain[0] || 1;
  const px = (x: number) => left + ((x - domain[0]) / span) * (right - left);
  const py = (y: number) => bottom - ((y - lo) / (hi - lo)) * (bottom - top);

  const pick = (x: number) => {
    if (points.length === 0) return;
    const i = nearest(
      points.map((p) => ({ x: px(p.x) })),
      x,
    );
    if (i !== picked && points.length <= TICKS_MAX) haptic.selection();
    setPicked(i);
  };
  const scrub = useScrub(pick, () => setPicked(null), { enabled: !compact });

  if (points.length === 0) {
    return (
      <View style={{ height, alignItems: 'center', justifyContent: 'center' }}>
        <Text variant="label" tone="tertiary">
          Aún no hay datos en este periodo.
        </Text>
      </View>
    );
  }

  const runs = splitRuns(
    points.map((p) => ({ x: p.x, px: px(p.x), py: py(p.y) })),
    maxGap,
  ).map((r) => r.map((p) => ({ x: p.px, y: p.py })));
  const roomy = points.every((p, i) => i === 0 || px(p.x) - px(points[i - 1].x) >= DOT_SPACING);
  const last = points.at(-1)!;
  const selected = picked === null ? null : (points[picked] ?? null);
  const mark = selected ?? last;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${label}. Último valor ${formatY(last.y)}, mínimo ${formatY(Math.min(...ys))}, máximo ${formatY(Math.max(...ys))}${average != null ? `, promedio ${formatY(average)}` : ''}.`}>
      {!compact && (
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space[2], marginBottom: space[3] }}>
          <Text variant="h2" style={{ fontVariant: ['tabular-nums'] }}>
            {formatY(mark.y)}
          </Text>
          <Text variant="caption" tone="secondary" style={{ flex: 1 }}>
            {formatX(mark.x)}
          </Text>
          {average != null && <AverageKey text={formatY(average)} />}
        </View>
      )}
      <View onLayout={onLayout} {...scrub}>
        <Svg width={w} height={height} pointerEvents="none">
          <Defs>
            <LinearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={tint} stopOpacity={0.2} />
              <Stop offset="1" stopColor={tint} stopOpacity={0.02} />
            </LinearGradient>
            <ClipPath id={`${id}c`}>
              <Rect x={0} y={0} width={Math.max(0.1, w * grow)} height={height} />
            </ClipPath>
          </Defs>
          {ticks.map((v) => (
            <Line key={v} x1={0} x2={right} y1={py(v)} y2={py(v)} stroke={color.border.subtle} strokeWidth={1} />
          ))}
          <G clipPath={`url(#${id}c)`}>
            {runs.map((r, i) =>
              r.length > 1 ? (
                <Path key={i} d={`${smoothPath(r)} L ${r.at(-1)!.x} ${bottom} L ${r[0].x} ${bottom} Z`} fill={`url(#${id}f)`} />
              ) : null,
            )}
          </G>
          {average != null && (
            <Line
              x1={0}
              x2={right}
              y1={py(average)}
              y2={py(average)}
              stroke={color.text.secondary}
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
          )}
          {selected && <Line x1={px(mark.x)} x2={px(mark.x)} y1={0} y2={bottom} stroke={color.text.tertiary} strokeWidth={1} />}
          <G clipPath={`url(#${id}c)`}>
            {runs.map((r, i) =>
              r.length > 1 ? (
                <Path
                  key={i}
                  d={smoothPath(r)}
                  stroke={tint}
                  strokeWidth={2}
                  fill="none"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ) : (
                <Circle key={i} cx={r[0].x} cy={r[0].y} r={compact ? 1.5 : 2.5} fill={tint} />
              ),
            )}
            {!compact &&
              roomy &&
              points.map((p) => (
                <Circle key={p.x} cx={px(p.x)} cy={py(p.y)} r={4} fill={tint} stroke={color.surface[1]} strokeWidth={2} />
              ))}
          </G>
          {grow > 0.97 && (
            <Circle cx={px(mark.x)} cy={py(mark.y)} r={compact ? 4 : 6} fill={tint} stroke={color.surface[1]} strokeWidth={2} />
          )}
        </Svg>
        <YLabels ticks={ticks} y={py} format={formatTick} />
      </View>
      <XLabels ticks={xTicks} x={px} width={w} />
    </View>
  );
}
