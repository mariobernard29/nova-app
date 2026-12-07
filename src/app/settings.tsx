import Constants from 'expo-constants';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, View } from 'react-native';

import { PRIVACY_URL } from '@/lib/links';
import { RING_METRICS, RING_ORDER, useRings, type RingKey } from '@/features/scores/rings';
import { useAuth } from '@/stores/authStore';
import { useBackground } from '@/stores/backgroundStore';
import { useDevice } from '@/stores/deviceStore';
import { ageOf, useProfile } from '@/stores/profileStore';
import { useTheme, type ThemePref } from '@/stores/themeStore';
import { otaEnabled, runningUpdate, useUpdates } from '@/stores/updateStore';
import { color, space } from '@/theme/tokens';
import { Disclaimer, ScreenHeader, SegmentedTabs } from '@/ui/blocks';
import { Glass, glass } from '@/ui/glass';
import { Icon } from '@/ui/icons';
import { Section, SettingRow, Toggle } from '@/ui/list';
import { haptic, Screen, Text } from '@/ui/primitives';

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
  const updates = useUpdates();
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
        <SettingRow icon="alarm" title="Alarmas" onPress={() => router.push('/alarms' as Href)} />
        <SettingRow icon="bed" title="Planificador de sueño" onPress={() => router.push('/sleep-planner' as Href)} />
        <SettingRow icon="pulse" title="Frecuencia cardiaca en vivo" onPress={() => router.push('/live-hr')} />
        {bg.supported && (
          <SettingRow
            icon="activity"
            title="Sincronizar en segundo plano"
            right={<Toggle value={bg.enabled} onChange={(v) => void bg.setEnabled(v)} label="Sincronizar en segundo plano" />}
          />
        )}
        <SettingRow icon="trends" title="Datos sincronizados" onPress={() => router.push('/data')} last />
      </Section>

      <Section title="Apariencia">
        <View style={{ padding: space[4], gap: space[3] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            <Icon name="sun" size={20} tint={color.text.primary} />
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

      <Section title="Actualizaciones">
        <SettingRow
          icon="sync"
          title={updates.checking ? 'Buscando…' : 'Buscar actualizaciones'}
          subtitle={updateSubtitle(updates.lastCheckedAt, updates.error)}
          onPress={updates.checking ? undefined : () => void updates.check({ manual: true })}
        />
        {updates.pending && (
          <SettingRow icon="sync" title="Reiniciar para actualizar" tint={color.icon} onPress={() => void updates.restart()} />
        )}
        {updates.apk && (
          <SettingRow
            icon="sync"
            title={`Descargar versión ${updates.apk.version}`}
            subtitle="Esta versión trae cambios nativos: instala el APK nuevo"
            tint={color.icon}
            onPress={() => void updates.openApk()}
          />
        )}
        <SettingRow
          icon="info"
          title="En uso"
          value={
            !otaEnabled
              ? 'Desarrollo'
              : runningUpdate.embedded
                ? 'Versión instalada'
                : `${runningUpdate.updateId?.slice(0, 8) ?? ''} · ${runningUpdate.createdAt?.toLocaleDateString('es') ?? ''}`
          }
          subtitle={runningUpdate.channel ? `Canal ${runningUpdate.channel}` : undefined}
          last
        />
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

function updateSubtitle(at: number | null, error: string | null) {
  if (error) return 'No se pudo comprobar · revisa tu conexión';
  if (at === null) return 'Se instalan solas al abrir la app';
  return `Última revisión ${new Date(at).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}`;
}

const s = StyleSheet.create({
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
