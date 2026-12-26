/** Composite UI blocks shared by the main screens (docs/PLAN.md §4.2). */
import { router } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { color, radius, space } from '@/theme/tokens';

import { Glass, glass } from './glass';
import { Icon, type IconName } from './icons';
import { SPRING_MOVE } from './motion';
import { haptic, Text } from './primitives';
import { Touchable } from './Touchable';

/** Space between the segmented control's edge and its thumb. */
const PAD = 4;

export function ScreenHeader({ title, back = true, right }: { title?: string; back?: boolean; right?: ReactNode }) {
  return (
    <View style={s.header}>
      {back ? (
        <Touchable
          accessibilityRole="button"
          accessibilityLabel="Volver"
          hitSlop={12}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          scaleTo={0.92}
          style={s.headerBtn}>
          <View style={[s.circleBtn, { backgroundColor: glass.fillStrong }]}>
            <Icon name="back" size={20} tint={color.text.primary} />
          </View>
        </Touchable>
      ) : (
        <View style={s.headerBtn} />
      )}
      {title ? (
        <Text variant="title" style={{ flex: 1, textAlign: 'center' }} accessibilityRole="header">
          {title}
        </Text>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      <View style={[s.headerBtn, { alignItems: 'flex-end' }]}>{right}</View>
    </View>
  );
}

/** Tappable glass row for Today: accent icon · title/subtitle · value · chevron. */
export function MetricRow({
  icon,
  title,
  subtitle,
  value,
  valueTint,
  accent,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  value: string;
  valueTint?: string;
  accent?: string;
  onPress?: () => void;
}) {
  return (
    <Touchable
      scaleTo={0.985}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${title}: ${value}${subtitle ? `, ${subtitle}` : ''}`}
      onPress={
        onPress &&
        (() => {
          haptic.light();
          onPress();
        })
      }>
      <Glass radius={24} padding={14} style={s.row}>
        <View style={[s.rowIcon, { backgroundColor: glass.fill }]}>
          <Icon name={icon} size={19} tint={accent ?? color.text.primary} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <Text variant="title" style={{ fontSize: 16 }}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="caption" tone="secondary">
              {subtitle}
            </Text>
          ) : null}
        </View>
        {value ? (
          <Text variant="h2" style={{ fontVariant: ['tabular-nums'], color: valueTint ?? color.text.primary }}>
            {value}
          </Text>
        ) : null}
        {onPress && <Icon name="chevron" size={16} tint={color.text.tertiary} />}
      </Glass>
    </Touchable>
  );
}

export function StatTile({
  label,
  value,
  unit,
  sub,
}: {
  label: string;
  value: string | number | null;
  unit?: string;
  sub?: string;
}) {
  return (
    <Glass radius={22} padding={16} style={s.tile}>
      <View accessible accessibilityLabel={`${label}: ${value ?? 'sin datos'} ${unit ?? ''}`} style={{ gap: 4 }}>
        <Text variant="overline" tone="secondary">
          {label}
        </Text>
        <Text variant="h2">
          {value ?? '–'}
          {value !== null && unit ? (
            <Text variant="label" tone="secondary">
              {' '}
              {unit}
            </Text>
          ) : null}
        </Text>
        {sub ? (
          <Text variant="caption" tone="tertiary">
            {sub}
          </Text>
        ) : null}
      </View>
    </Glass>
  );
}

export function TileGrid({ children }: { children: ReactNode }) {
  return <View style={s.grid}>{children}</View>;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (k: T) => void;
}) {
  const [w, setW] = useState(0);
  const index = Math.max(
    0,
    options.findIndex((o) => o.key === value),
  );
  const slot = (w - PAD * 2) / options.length;
  const x = useSharedValue(-1);
  useEffect(() => {
    if (w === 0) return;
    // First layout: appear in place. Afterwards the thumb travels from wherever it is right now.
    x.value = x.value < 0 ? index * slot : withSpring(index * slot, SPRING_MOVE);
  }, [x, w, index, slot]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: Math.max(0, x.value) }] }));

  return (
    <View
      style={[s.segmented, { backgroundColor: glass.fill }]}
      accessibilityRole="tablist"
      onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && <Animated.View pointerEvents="none" style={[s.thumb, { width: slot, backgroundColor: glass.thumb }, thumb]} />}
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) haptic.selection();
              onChange(o.key);
            }}
            style={s.segment}>
            <Text variant="label" tone={active ? 'primary' : 'secondary'} style={{ fontWeight: active ? '600' : '500' }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Disclaimer() {
  return (
    <Text variant="caption" tone="tertiary" style={{ textAlign: 'center', marginTop: space[4] }}>
      NŌVA ofrece estimaciones de bienestar basadas en algoritmos propios. No es un dispositivo médico ni sustituye el diagnóstico
      de un profesional de la salud.
    </Text>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingVertical: space[1], minHeight: 48 },
  headerBtn: { width: 48, justifyContent: 'center' },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  rowIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  tile: { flexBasis: '47%', flexGrow: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  segmented: { flexDirection: 'row', borderRadius: radius.pill, padding: PAD },
  thumb: { position: 'absolute', left: PAD, top: PAD, bottom: PAD, borderRadius: radius.pill },
  segment: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
});
