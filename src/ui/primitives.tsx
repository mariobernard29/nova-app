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
  type ScrollViewProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { color, font, radius, space, type, type TypeVariant } from '@/theme/tokens';

import { Glass, glass } from './glass';
import { useSvgId } from './useGrow';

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

/** Screen background: a lighter gray at the top that settles into the base tone. */
function Backdrop() {
  const id = useSvgId('bg');
  return (
    <Svg style={{ position: 'absolute', top: 0, left: 0, right: 0 }} width="100%" height={460} pointerEvents="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color.bg.top} />
          <Stop offset="1" stopColor={color.bg.base} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height={460} fill={`url(#${id})`} />
    </Svg>
  );
}

/** Fades content scrolling under the status bar. */
function TopScrim({ height }: { height: number }) {
  return (
    <Svg
      style={{ position: 'absolute', top: 0, left: 0, right: 0, height: height + 18 }}
      width="100%"
      height={height + 18}
      pointerEvents="none">
      <Defs>
        <LinearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color.bg.top} stopOpacity={0.96} />
          <Stop offset={String(height / (height + 18))} stopColor={color.bg.top} stopOpacity={0.85} />
          <Stop offset="1" stopColor={color.bg.top} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#scrim)" />
    </Svg>
  );
}

export function Screen({
  children,
  scroll = true,
  tabBar = false,
  refreshControl,
}: {
  children: ReactNode;
  scroll?: boolean;
  /** @deprecated screens no longer tint the background; kept so existing call sites compile. */
  tone?: string;
  /** Leaves room for the floating tab bar. */
  tabBar?: boolean;
  refreshControl?: ScrollViewProps['refreshControl'];
}) {
  const insets = useSafeAreaInsets();
  const pad = [styles.content, { paddingTop: insets.top + space[3], paddingBottom: (tabBar ? 112 : space[14]) + insets.bottom }];
  return (
    <View style={[styles.screen, { backgroundColor: color.bg.base }]}>
      <Backdrop />
      {scroll ? (
        <ScrollView contentContainerStyle={pad} refreshControl={refreshControl} showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
      ) : (
        <View style={pad}>{children}</View>
      )}
      <TopScrim height={insets.top} />
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <Glass style={[{ gap: space[3] }, style]}>{children}</Glass>;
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
  const bg = { primary: color.text.primary, secondary: glass.fillStrong, ghost: 'transparent', danger: 'transparent' }[kind];
  const fg = kind === 'danger' ? color.state.danger : kind === 'primary' ? color.text.inverse : color.text.primary;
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
        kind === 'secondary' && { borderColor: glass.rim, borderWidth: StyleSheet.hairlineWidth },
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
  return <View style={[styles.pill, { backgroundColor: glass.fill, borderColor: glass.rim }]}>{children}</View>;
}

export const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space[5], gap: space[4], paddingBottom: space[14] },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 28 },
  button: { height: 54, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[6] },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    alignSelf: 'flex-start',
    paddingHorizontal: space[3],
    paddingVertical: space[1] + 2,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
