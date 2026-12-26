/** Axis labels and keys shared by the line and bar charts, so both read the same way. */
import { View } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { color } from '@/theme/tokens';

import { Text } from './primitives';

export interface XTick {
  x: number;
  label: string;
  strong?: boolean;
}

const BOX = 64;

/** Time labels, each centered under its own position; one that would spill over an edge lines up with it instead. */
export function XLabels({ ticks, x, width }: { ticks: XTick[]; x: (v: number) => number; width: number }) {
  return (
    <View style={{ height: 16, marginTop: 6 }} pointerEvents="none">
      {ticks.map((t) => {
        const c = x(t.x);
        const half = (t.label.length * 6.2) / 2;
        const place =
          c - half < 0
            ? ({ left: 0, textAlign: 'left' } as const)
            : c + half > width
              ? ({ right: 0, textAlign: 'right' } as const)
              : ({ left: c - BOX / 2, textAlign: 'center' } as const);
        return (
          <Text
            key={t.x}
            variant="caption"
            numberOfLines={1}
            tone={t.strong ? 'primary' : 'tertiary'}
            style={{ position: 'absolute', width: BOX, fontWeight: t.strong ? '600' : '400', ...place }}>
            {t.label}
          </Text>
        );
      })}
    </View>
  );
}

/** Scale numbers, right-aligned in the column beside the plot. */
export function YLabels({ ticks, y, format }: { ticks: number[]; y: (v: number) => number; format: (v: number) => string }) {
  return ticks.map((v) => (
    <Text
      key={v}
      pointerEvents="none"
      variant="caption"
      tone="tertiary"
      style={{
        position: 'absolute',
        right: 0,
        top: y(v) - 7,
        fontSize: 11,
        lineHeight: 14,
        fontVariant: ['tabular-nums'],
      }}>
      {format(v)}
    </Text>
  ));
}

/** Names the dashed line with the same stroke it uses in the plot. */
export function AverageKey({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Svg width={16} height={2}>
        <Line x1={0} x2={16} y1={1} y2={1} stroke={color.text.secondary} strokeWidth={1.5} strokeDasharray="6 4" />
      </Svg>
      <Text variant="caption" tone="secondary">
        Promedio {text}
      </Text>
    </View>
  );
}
