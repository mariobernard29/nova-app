import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  View,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { color, font, radius, space, type, type TypeVariant } from '@/theme/tokens';

export const haptic = {
  selection: () => Platform.OS !== 'web' && void Haptics.selectionAsync(),
  light: () => Platform.OS !== 'web' && void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  success: () => Platform.OS !== 'web' && void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  warning: () => Platform.OS !== 'web' && void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
};

const familyFor = (w: string) =>
  w === '700' ? font.family.bold : w === '500' ? font.family.medium : w === '300' ? font.family.light : font.family.regular;

export function Text({
  variant = 'body',
  tone = 'primary',
  style,
  ...rest
}: TextProps & { variant?: TypeVariant; tone?: keyof typeof color.text | 'brand' | 'success' | 'warning' | 'danger' }) {
  const t = type[variant] as TextStyle;
  const c =
    tone === 'brand'
      ? color.brand[300]
      : tone === 'success' || tone === 'warning' || tone === 'danger'
        ? color.state[tone]
        : color.text[tone];
  return <RNText {...rest} style={[t, { color: c, fontFamily: familyFor(String(t.fontWeight)) }, style]} />;
}

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.content}>{children}</ScrollView>
      ) : (
        <View style={styles.content}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Row({ label, value, tone }: { label: string; value: ReactNode; tone?: 'secondary' | 'primary' }) {
  return (
    <View style={styles.row}>
      <Text variant="label" tone="secondary">
        {label}
      </Text>
      {typeof value === 'string' || typeof value === 'number' ? (
        <Text variant="label" tone={tone ?? 'primary'}>
          {value}
        </Text>
      ) : (
        value
      )}
    </View>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  title,
  onPress,
  kind = 'primary',
  loading,
  disabled,
}: {
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  loading?: boolean;
  disabled?: boolean;
}) {
  const bg = { primary: color.brand[500], secondary: color.surface[2], ghost: 'transparent', danger: 'transparent' }[kind];
  const fg = kind === 'danger' ? color.state.danger : color.text.primary;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={() => {
        haptic.light();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        kind === 'secondary' && { borderColor: color.border.default, borderWidth: StyleSheet.hairlineWidth },
      ]}>
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text variant="title" style={{ color: fg, fontSize: 16 }}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function StatusDot({ tone }: { tone: 'success' | 'warning' | 'danger' | 'muted' }) {
  const bg = tone === 'muted' ? color.text.tertiary : color.state[tone];
  return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: bg }} />;
}

export function Pill({ children }: { children: ReactNode }) {
  return <View style={styles.pill}>{children}</View>;
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg.base },
  content: { padding: space[5], gap: space[4], paddingBottom: space[14] },
  card: {
    backgroundColor: color.surface[1],
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.border.subtle,
    padding: space[5],
    gap: space[3],
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 28 },
  button: { height: 52, borderRadius: radius.row, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[5] },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    alignSelf: 'flex-start',
    paddingHorizontal: space[3],
    paddingVertical: space[1] + 2,
    borderRadius: radius.pill,
    backgroundColor: color.surface[2],
  },
});
