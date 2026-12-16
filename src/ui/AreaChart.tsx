/**
 * The line chart behind trends and heart rate: smooth curve, gradient wash, round gridlines and a crosshair
 * that follows your finger. Missing data leaves a gap. Single series, so the card title names it.
 */
import { useState } from 'react';
import { type GestureResponderEvent, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { color, ramp, space } from '@/theme/tokens';

import { nearest, niceTicks, smoothPath, splitRuns } from './chartMath';
import { Text } from './primitives';
import { useGrow, useSvgId, useWidth } from './useGrow';

const TOP = 34; // room for the tooltip
const BOTTOM = 6;

export function AreaChart({
  points,
  domain,
  maxGap,
  tint,
  height = 170,
  minSpan = 2,
  average,
  tickSteps,
  formatY,
  formatX,
  xLabels,
  label,
  compact = false,
}: {
  /** Sorted by x. */
  points: { x: number; y: number }[];
  domain: [number, number];
  /** Larger x distances between neighbours are drawn as a gap. */
  maxGap: number;
  tint: string;
  height?: number;
  minSpan?: number;
  average?: number | null;
  tickSteps?: number[];
  formatY: (v: number) => string;
  formatX: (x: number) => string;
  xLabels: string[];
  /** What the chart shows, for screen readers. */
  label: string;
  /** No gridlines, for small previews. */
  compact?: boolean;
}) {
  const [w, onLayout] = useWidth();
  const grow = useGrow(900);
  const id = useSvgId('area');
  const [touchX, setTouchX] = useState<number | null>(null);
  const [tipW, setTipW] = useState(90);

  if (points.length === 0) {
    return (
      <View style={{ height, alignItems: 'center', justifyContent: 'center' }}>
        <Text variant="label" tone="tertiary">
          Aún no hay datos en este periodo.
        </Text>
      </View>
    );
  }

  const ys = points.map((p) => p.y);
  let lo = Math.min(...ys, average ?? Infinity);
  let hi = Math.max(...ys, average ?? -Infinity);
  const missing = minSpan - (hi - lo);
  if (missing > 0) {
    lo -= missing / 2;
    hi += missing / 2;
  }
  const pad = (hi - lo) * 0.12;
  lo -= pad;
  hi += pad;

  const top = compact ? 8 : TOP;
  const span = domain[1] - domain[0] || 1;
  const ticks = compact ? [] : niceTicks(lo, hi, 4, tickSteps);
  // Left gutter so the axis numbers never sit on the line.
  const left = compact ? 6 : Math.max(0, ...ticks.map((v) => formatY(v).length)) * 5.6 + 8;
  const px = (x: number) => left + ((x - domain[0]) / span) * (w - left - 6);
  const py = (y: number) => top + (1 - (y - lo) / (hi - lo)) * (height - top - BOTTOM);
  const runs = splitRuns(
    points.map((p) => ({ x: p.x, px: px(p.x), py: py(p.y) })),
    maxGap,
  ).map((r) => r.map((p) => ({ x: p.px, y: p.py })));
  const [from, to] = ramp(tint);
  const last = points.at(-1)!;
  const picked =
    touchX === null
      ? null
      : points[
          nearest(
            points.map((p) => ({ x: px(p.x) })),
            touchX,
          )
        ];
  const mark = picked ?? last;
  const onTouch = (e: GestureResponderEvent) => setTouchX(e.nativeEvent.locationX);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${label}. Último valor ${formatY(last.y)}, mínimo ${formatY(Math.min(...ys))}, máximo ${formatY(Math.max(...ys))}.`}>
      <View
        onLayout={onLayout}
        onStartShouldSetResponder={() => !compact}
        onMoveShouldSetResponder={() => !compact}
        onResponderTerminationRequest={() => true}
        onResponderGrant={onTouch}
        onResponderMove={onTouch}>
        <Svg width={w} height={height} pointerEvents="none">
          <Defs>
            <LinearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={from} stopOpacity={0.38} />
              <Stop offset="1" stopColor={from} stopOpacity={0} />
            </LinearGradient>
            <LinearGradient id={`${id}s`} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={w} y2={0}>
              <Stop offset="0" stopColor={from} />
              <Stop offset="1" stopColor={to} />
            </LinearGradient>
            <ClipPath id={`${id}c`}>
              <Rect x={0} y={0} width={Math.max(0.1, w * grow)} height={height} />
            </ClipPath>
          </Defs>
          {ticks.map((v) => (
            <Line key={v} x1={left} x2={w} y1={py(v)} y2={py(v)} stroke={color.border.subtle} strokeWidth={1} />
          ))}
          {average != null && (
            <Line
              x1={left}
              x2={w}
              y1={py(average)}
              y2={py(average)}
              stroke={color.text.secondary}
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
          )}
          <G clipPath={`url(#${id}c)`}>
            {runs.map((r, i) =>
              r.length > 1 ? (
                <G key={i}>
                  <Path d={`${smoothPath(r)} L ${r.at(-1)!.x} ${height} L ${r[0].x} ${height} Z`} fill={`url(#${id}f)`} />
                  <Path
                    d={smoothPath(r)}
                    stroke={`url(#${id}s)`}
                    strokeWidth={2.5}
                    fill="none"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                </G>
              ) : (
                <Circle key={i} cx={r[0].x} cy={r[0].y} r={compact ? 1.5 : 3} fill={from} />
              ),
            )}
          </G>
          {grow > 0.97 && (
            <G>
              {picked && (
                <Line x1={px(mark.x)} x2={px(mark.x)} y1={top - 6} y2={height} stroke={color.text.secondary} strokeWidth={1} />
              )}
              <Circle cx={px(mark.x)} cy={py(mark.y)} r={10} fill={to} opacity={0.25} />
              <Circle cx={px(mark.x)} cy={py(mark.y)} r={5} fill={to} stroke={color.surface[1]} strokeWidth={2} />
            </G>
          )}
        </Svg>
        {ticks.map((v) => (
          <Text
            key={v}
            pointerEvents="none"
            variant="caption"
            tone="tertiary"
            style={{ position: 'absolute', left: 0, top: py(v) - 7, fontSize: 10, lineHeight: 13 }}>
            {formatY(v)}
          </Text>
        ))}
        {!compact && (
          <View
            pointerEvents="none"
            onLayout={(e) => setTipW(e.nativeEvent.layout.width)}
            style={{
              position: 'absolute',
              top: 0,
              // Anchored to the nearer side: an absolute box squeezed against the edge would wrap its text.
              ...(px(mark.x) > w / 2
                ? { right: Math.max(0, w - px(mark.x) - tipW / 2) }
                : { left: Math.max(0, px(mark.x) - tipW / 2) }),
              flexDirection: 'row',
              gap: 6,
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 9,
              backgroundColor: color.surface[3],
            }}>
            <Text variant="caption" style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}>
              {formatY(mark.y)}
            </Text>
            <Text variant="caption" tone="secondary">
              {formatX(mark.x)}
            </Text>
          </View>
        )}
      </View>
      <View
        style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: space[1], paddingLeft: compact ? 0 : left }}>
        {xLabels.map((l, i) => (
          <Text key={i} variant="caption" tone="tertiary">
            {l}
          </Text>
        ))}
      </View>
      {average != null && (
        <Text variant="caption" tone="secondary" style={{ marginTop: 2 }}>
          - - Promedio {formatY(average)}
        </Text>
      )}
    </View>
  );
}
