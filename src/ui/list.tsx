/** Grouped settings-style lists: a titled glass section with icon rows, values, chevrons and switches. */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { color, space } from '@/theme/tokens';

import { Glass } from './glass';
import { Icon, type IconName } from './icons';
import { haptic, Text } from './primitives';

export function Section({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <View style={{ gap: space[2] }}>
      {(title || right) && (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[1] }}>
          <Text variant="overline" tone="secondary" style={{ flex: 1 }}>
            {title}
          </Text>
          {right}
        </View>
      )}
      <Glass padding={0} radius={22}>
        {children}
      </Glass>
    </View>
  );
}

export function SettingRow({
  icon,
  title,
  subtitle,
  value,
  onPress,
  right,
  last,
  tint,
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  right?: ReactNode;
  last?: boolean;
  tint?: string;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={value ? `${title}: ${value}` : title}
      disabled={!onPress}
      onPress={() => {
        haptic.light();
        onPress?.();
      }}
      style={({ pressed }) => [
        s.row,
        { backgroundColor: pressed ? color.surface[2] : 'transparent' },
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.border.subtle },
      ]}>
      {icon && <Icon name={icon} size={20} tint={tint ?? color.text.primary} />}
      <View style={{ flex: 1, gap: 2, paddingVertical: subtitle ? 10 : 0 }}>
        <Text variant="body" style={tint ? { color: tint } : undefined}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone="tertiary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="label" tone="secondary" numberOfLines={1} style={{ maxWidth: 170 }}>
          {value}
        </Text>
      ) : null}
      {right}
      {onPress && <Icon name="chevron" size={16} tint={color.text.tertiary} />}
    </Pressable>
  );
}

export function Toggle({
  value,
  onChange,
  label,
  disabled,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <Switch
      value={value}
      disabled={disabled}
      onValueChange={(v) => {
        haptic.selection();
        onChange(v);
      }}
      trackColor={{ true: color.brand[500], false: color.surface[3] }}
      thumbColor="#FFFFFF"
      accessibilityLabel={label}
    />
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], minHeight: 54 },
});
