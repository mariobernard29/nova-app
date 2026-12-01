/** Composite UI blocks shared by the main screens (docs/PLAN.md §4.2). */
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { color, radius, space } from '@/theme/tokens';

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
          <Icon name="back" tint={color.text.secondary} />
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

/** Tappable row for Today: icon · title/subtitle · value · chevron. */
export function MetricRow({
  icon,
  title,
  subtitle,
  value,
  valueTint,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  value: string;
  valueTint?: string;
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
      style={({ pressed }) => [s.row, pressed && { backgroundColor: color.surface[3] }]}>
      <View style={s.rowIcon}>
        <Icon name={icon} size={20} tint={color.text.secondary} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="title" style={{ fontSize: 16 }}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone="secondary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Text variant="title" style={{ fontVariant: ['tabular-nums'], color: valueTint ?? color.text.primary }}>
        {value}
      </Text>
      {onPress && <Icon name="chevron" size={18} tint={color.text.tertiary} />}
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
    <View style={s.tile} accessible accessibilityLabel={`${label}: ${value ?? 'sin datos'} ${unit ?? ''}`}>
      <Text variant="overline" tone="secondary">
        {label}
      </Text>
      <Text variant="h2" style={{ fontVariant: ['tabular-nums'] }}>
        {value ?? '—'}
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
            style={[s.segment, active && { backgroundColor: color.surface[3] }]}>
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
  header: { flexDirection: 'row', alignItems: 'center', paddingVertical: space[2], minHeight: 44 },
  headerBtn: { width: 44, justifyContent: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    padding: space[4],
    borderRadius: radius.row,
    backgroundColor: color.surface[1],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.border.subtle,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: color.surface[2],
    alignItems: 'center',
    justifyContent: 'center',
  },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    gap: 4,
    padding: space[4],
    borderRadius: radius.row,
    backgroundColor: color.surface[1],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.border.subtle,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  segmented: { flexDirection: 'row', backgroundColor: color.surface[1], borderRadius: radius.pill, padding: 4, gap: 4 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: space[2], borderRadius: radius.pill },
});
