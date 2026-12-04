import Constants from 'expo-constants';
import { router, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Switch, View } from 'react-native';

import { PRIVACY_URL } from '@/lib/links';
import { RING_METRICS, RING_ORDER, useRings, type RingKey } from '@/features/scores/rings';
import { useAuth } from '@/stores/authStore';
import { useBackground } from '@/stores/backgroundStore';
import { useDevice } from '@/stores/deviceStore';
import { ageOf, useProfile } from '@/stores/profileStore';
import { useTheme, type ThemePref } from '@/stores/themeStore';
import { color, space } from '@/theme/tokens';
import { Disclaimer, ScreenHeader, SegmentedTabs } from '@/ui/blocks';
import { Glass, glass } from '@/ui/glass';
import { Icon, type IconName } from '@/ui/icons';
import { haptic, Screen, Text } from '@/ui/primitives';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space[2] }}>
      <Text variant="overline" tone="secondary" style={{ paddingHorizontal: space[1] }}>
        {title}
      </Text>
      <Glass padding={0} radius={22}>
        {children}
      </Glass>
    </View>
  );
}

function SettingRow({
  icon,
  title,
  value,
  onPress,
  right,
  last,
}: {
  icon: IconName;
  title: string;
  value?: string;
  onPress?: () => void;
  right?: ReactNode;
  last?: boolean;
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
        { opacity: pressed ? 0.6 : 1 },
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.border.subtle },
      ]}>
      <Icon name={icon} size={20} tint={color.icon} />
      <Text variant="body" style={{ flex: 1 }}>
        {title}
      </Text>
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

function RingPicker({ slot, onClose }: { slot: 0 | 1 | 2 | null; onClose: () => void }) {
  const rings = useRings();
  return (
    <Modal visible={slot !== null} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} onPress={onClose} />
      <View style={[s.sheet, { backgroundColor: color.bg.elevated, borderColor: color.border.default }]}>
        <Text variant="title" style={{ marginBottom: space[2] }}>
          Anillo {slot !== null ? slot + 1 : ''}
        </Text>
        {RING_ORDER.map((k: RingKey) => {
          const selected = slot !== null && rings.rings[slot] === k;
          return (
            <Pressable
              key={k}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => {
                if (slot === null) return;
                haptic.selection();
                void rings.setRing(slot, k);
                onClose();
              }}
              style={[s.option, selected && { backgroundColor: glass.fillStrong }]}>
              <Text variant="body" style={{ flex: 1 }}>
                {RING_METRICS[k].label}
              </Text>
              {selected && <Text style={{ color: color.icon, fontWeight: '700' }}>✓</Text>}
            </Pressable>
          );
        })}
      </View>
    </Modal>
  );
}

/** Perfil y ajustes: account, personal data, band, appearance, rings, background sync, privacy, about. */
export default function SettingsScreen() {
  const profile = useProfile((s) => s.profile);
  const auth = useAuth();
  const device = useDevice();
  const bg = useBackground();
  const theme = useTheme();
  const rings = useRings();
  const [slot, setSlot] = useState<0 | 1 | 2 | null>(null);
  const name = profile?.name?.trim();

  useEffect(() => {
    void rings.load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Screen>
      <ScreenHeader title="Perfil y ajustes" />

      <Pressable accessibilityRole="button" onPress={() => router.push('/account')}>
        <Glass style={{ flexDirection: 'row', alignItems: 'center', gap: space[4] }}>
          <View style={[s.avatar, { backgroundColor: glass.fillStrong, borderColor: glass.rim }]}>
            {name ? (
              <Text variant="h2">{name[0].toUpperCase()}</Text>
            ) : (
              <Icon name="person" size={26} tint={color.text.primary} />
            )}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="title">{name || 'Tu perfil'}</Text>
            <Text variant="label" tone="secondary" numberOfLines={1}>
              {auth.email ?? 'Sin cuenta · tus datos viven en este teléfono'}
            </Text>
            {profile && (
              <Text variant="caption" tone="tertiary">
                {ageOf(profile)} años · {profile.heightCm} cm · {profile.weightKg} kg
              </Text>
            )}
          </View>
          <Icon name="chevron" size={16} tint={color.text.tertiary} />
        </Glass>
      </Pressable>

      <Section title="Cuenta">
        <SettingRow icon="person" title="Datos personales" value={name ?? ''} onPress={() => router.push('/profile')} />
        <SettingRow
          icon="shield"
          title="Cuenta, nube y privacidad"
          value={auth.email ? 'Respaldo activo' : 'Sin cuenta'}
          onPress={() => router.push('/account')}
          last
        />
      </Section>

      <Section title="Tu pulsera">
        <SettingRow
          icon="band"
          title={device.remembered?.name ?? 'Vincular pulsera'}
          value={device.battery ? `${device.battery.level}%` : undefined}
          onPress={() => router.push(device.remembered ? '/device' : '/pair')}
        />
        <SettingRow icon="pulse" title="Frecuencia cardiaca en vivo" onPress={() => router.push('/live-hr')} />
        {bg.supported && (
          <SettingRow
            icon="activity"
            title="Sincronizar en segundo plano"
            right={
              <Switch
                value={bg.enabled}
                onValueChange={(v) => void bg.setEnabled(v)}
                trackColor={{ true: color.brand[500], false: color.surface[3] }}
                thumbColor="#FFFFFF"
                accessibilityLabel="Sincronizar en segundo plano"
              />
            }
          />
        )}
        <SettingRow icon="trends" title="Datos sincronizados" onPress={() => router.push('/data')} last />
      </Section>

      <Section title="Apariencia">
        <View style={{ padding: space[4], gap: space[3] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            <Icon name="sun" size={20} tint={color.icon} />
            <Text variant="body">Tema</Text>
          </View>
          <SegmentedTabs<ThemePref>
            options={[
              { key: 'system', label: 'Sistema' },
              { key: 'dark', label: 'Oscuro' },
              { key: 'light', label: 'Claro' },
            ]}
            value={theme.pref}
            onChange={(p) => void theme.setPref(p)}
          />
        </View>
      </Section>

      <Section title="Anillos de Inicio">
        {rings.rings.map((k, i) => (
          <SettingRow
            key={i}
            icon="ring"
            title={`Anillo ${i + 1}`}
            value={RING_METRICS[k].label}
            onPress={() => setSlot(i as 0 | 1 | 2)}
            last={i === 2}
          />
        ))}
      </Section>

      <Section title="Acerca de">
        <SettingRow icon="info" title="Versión" value={Constants.expoConfig?.version ?? '0.1.0'} />
        <SettingRow icon="heart" title="Cómo calculamos tus scores" onPress={() => router.push('/recovery' as Href)} />
        <SettingRow icon="shield" title="Política de privacidad" onPress={() => Linking.openURL(PRIVACY_URL)} last />
      </Section>

      <Disclaimer />
      <RingPicker slot={slot} onClose={() => setSlot(null)} />
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], minHeight: 54 },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: space[5],
    paddingBottom: space[10],
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: space[3], borderRadius: 14 },
});
