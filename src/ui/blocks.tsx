/** Composite UI blocks shared by the main screens (docs/PLAN.md §4.2). */
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { color, radius, space } from '@/theme/tokens';

import { Glass, glass } from './glass';
import { Icon, type IconName } from './icons';
import { haptic, Text } from './primitives';

export function ScreenHeader({ title, back = true, right }: { title?: string; back?: boolean; right?: ReactNode }) {
  return (
    <View style={s.header}>
      {back ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Volver"
          hitSlop={12}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={s.headerBtn}>
          <View style={s.circleBtn}>
            <Icon name="back" size={20} tint={color.text.primary} />
          </View>
        </Pressable>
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
  accent = color.text.secondary,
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
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${title}: ${value}${subtitle ? `, ${subtitle}` : ''}`}
      onPress={
        onPress &&
        (() => {
          haptic.light();
          onPress();
        })
      }
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1, transform: [{ scale: pressed ? 0.985 : 1 }] })}>
      <Glass radius={24} padding={14} style={s.row}>
        <View style={[s.rowIcon, { backgroundColor: `${accent}26` }]}>
          <Icon name={icon} size={19} tint={accent} />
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
    </Pressable>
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
        <Text variant="h2" style={{ fontVariant: ['tabular-nums'] }}>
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
  return (
    <View style={s.segmented} accessibilityRole="tablist">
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
            style={[s.segment, active && { backgroundColor: glass.fillStrong, borderColor: glass.rim }]}>
            <Text variant="label" tone={active ? 'primary' : 'secondary'}>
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
    backgroundColor: glass.fillStrong,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: glass.rim,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  rowIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  tile: { flexBasis: '47%', flexGrow: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  segmented: {
    flexDirection: 'row',
    backgroundColor: glass.fill,
    borderRadius: radius.pill,
    padding: 4,
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: glass.rimSoft,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: space[2],
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
});
