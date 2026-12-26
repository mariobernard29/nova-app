import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Image, Platform, Pressable, StyleSheet, View } from 'react-native';

import { BackgroundCard } from '@/features/device/BackgroundCard';
import { ago, statusLabel } from '@/features/device/status';
import { daysLabel, fmtClock } from '@/features/alarms/plan';
import { notificationsAllowed, requestNotifications } from '@/lib/notifications';
import { useAlarms } from '@/stores/alarmStore';
import { useBackground } from '@/stores/backgroundStore';
import { useDevice } from '@/stores/deviceStore';
import { useSync } from '@/stores/syncStore';
import { color, space, themed } from '@/theme/tokens';
import { SegmentedTabs } from '@/ui/blocks';
import { glass } from '@/ui/glass';
import { Icon } from '@/ui/icons';
import { Section, SettingRow, Toggle } from '@/ui/list';
import { Button, haptic, Screen, Text } from '@/ui/primitives';

const BAND_PHOTO = require('../../assets/brand/band.png');
export const BAND_MODEL = 'Nova Band Y25';

const hhmm = (ts: number) => new Date(ts).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });

function BigBattery({ level, charging }: { level: number | null; charging: boolean }) {
  const tint = level === null ? color.text.tertiary : level <= 20 ? color.state.warning : color.state.success;
  return (
    <View style={{ alignItems: 'flex-end', gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={[s.cell, { borderColor: color.text.secondary }]}>
          <View style={{ width: `${level ?? 0}%`, height: '100%', backgroundColor: tint, borderRadius: 2 }} />
        </View>
        <View style={[s.nub, { backgroundColor: color.text.secondary }]} />
      </View>
      <Text style={{ fontSize: 44, lineHeight: 48, fontWeight: '700', color: color.text.primary, fontVariant: ['tabular-nums'] }}>
        {level === null ? '––' : `${level}`}
        <Text style={{ fontSize: 20, fontWeight: '600', color: color.text.secondary }}> %</Text>
      </Text>
      <Text variant="caption" style={{ fontWeight: '600', color: charging ? color.state.success : color.text.secondary }}>
        {charging ? 'Cargando' : 'Batería'}
      </Text>
    </View>
  );
}

/** Band page: connection, last sync, the band itself with its battery, alarms and settings. */
export default function DeviceScreen() {
  const d = useDevice();
  const sync = useSync();
  const bg = useBackground();
  const alarms = useAlarms();
  const [tab, setTab] = useState<'status' | 'advanced'>('status');
  const [finding, setFinding] = useState(false);
  const [notify, setNotify] = useState<boolean | null>(null);
  const [, tick] = useState(0);

  useEffect(() => {
    void alarms.load();
    void notificationsAllowed().then(setNotify);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (d.status !== 'reconnecting') return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [d.status]);

  const connected = d.status === 'connected';
  const activeAlarms = alarms.alarms.filter((a) => a.enabled);
  const nextAlarm = activeAlarms.sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute))[0];

  const confirmUnpair = () => {
    const go = () => void d.unpair();
    if (Platform.OS === 'web') return go();
    Alert.alert('¿Desvincular la pulsera?', 'NŌVA dejará de sincronizar con ella. Podrás vincularla de nuevo cuando quieras.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Desvincular', style: 'destructive', onPress: go },
    ]);
  };

  const find = async () => {
    setFinding(true);
    haptic.light();
    await d.findDevice().finally(() => setTimeout(() => setFinding(false), 1500));
  };

  return (
    <Screen>
      {/* Header: close · title · info */}
      <View style={s.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          hitSlop={12}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
          <Icon name="close" size={24} tint={color.text.primary} />
        </Pressable>
        <Text variant="title" accessibilityRole="header">
          Ajustes de la pulsera
        </Text>
        <View style={{ width: 24 }} />
      </View>

      {!d.remembered ? (
        <View style={{ alignItems: 'center', gap: space[4], marginTop: space[4] }}>
          <Image source={BAND_PHOTO} style={{ width: 220, height: 292 }} resizeMode="contain" accessibilityIgnoresInvertColors />
          <Text variant="h2" style={{ textAlign: 'center' }}>
            Vincula tu {BAND_MODEL}
          </Text>
          <Text variant="label" tone="secondary" style={{ textAlign: 'center' }}>
            Conecta tu pulsera para medir tu sueño, tu recuperación y tu esfuerzo, y para usar alarmas que vibran en tu muñeca.
          </Text>
          <Button title="Vincular pulsera" onPress={() => router.push('/pair')} />
        </View>
      ) : (
        <>
          {/* Connection + last sync */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space[3] }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="caption" style={{ fontWeight: '600', color: connected ? color.state.success : color.text.tertiary }}>
                {connected ? 'Conectada a' : statusLabel(d.status, d.nextRetryAt)}
              </Text>
              <Text variant="title" style={{ fontWeight: '700' }}>
                {BAND_MODEL}
              </Text>
              <Text variant="caption" tone="tertiary">
                {d.remembered.name}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sincronizar ahora"
              disabled={!connected || sync.status === 'syncing'}
              onPress={() => {
                haptic.light();
                void sync.syncNow('manual');
              }}
              style={{ alignItems: 'flex-end', gap: 2 }}>
              <Text variant="caption" tone="secondary">
                Última sincronización
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text variant="title" style={{ fontVariant: ['tabular-nums'] }}>
                  {sync.status === 'syncing' ? 'Ahora…' : sync.last ? hhmm(sync.last.at) : '––'}
                </Text>
                <Icon name="sync" size={18} tint={connected ? color.text.primary : color.text.tertiary} />
              </View>
            </Pressable>
          </View>

          <SegmentedTabs
            options={[
              { key: 'status', label: 'Estado' },
              { key: 'advanced', label: 'Avanzado' },
            ]}
            value={tab}
            onChange={setTab}
          />

          {tab === 'status' ? (
            <>
              {/* The band with its battery */}
              <View style={s.hero}>
                <View style={[s.glow, { backgroundColor: connected ? color.state.success : color.text.tertiary }]} />
                <Image source={BAND_PHOTO} style={s.photo} resizeMode="contain" accessibilityIgnoresInvertColors />
                <View style={s.battery}>
                  <BigBattery level={d.battery?.level ?? null} charging={d.battery?.charging ?? false} />
                  {d.battery && (
                    <Text variant="caption" tone="tertiary" style={{ marginTop: 2 }}>
                      {ago(d.battery.at)}
                    </Text>
                  )}
                </View>
              </View>

              {d.lastError && !connected && (
                <Text variant="label" tone="warning">
                  {d.lastError}
                </Text>
              )}
              {!connected && (
                <Button
                  title="Reconectar ahora"
                  loading={d.status === 'connecting'}
                  disabled={d.bluetooth !== 'on'}
                  onPress={() => void d.reconnectNow()}
                />
              )}

              <Section title="En tu muñeca">
                <SettingRow
                  icon="alarm"
                  title="Alarmas"
                  subtitle={
                    nextAlarm
                      ? `${fmtClock(nextAlarm)} · ${daysLabel(nextAlarm.days)}`
                      : 'Vibran en tu pulsera; apágalas con su botón'
                  }
                  value={activeAlarms.length ? `${activeAlarms.length} activa${activeAlarms.length > 1 ? 's' : ''}` : undefined}
                  onPress={() => router.push('/alarms' as Href)}
                />
                <SettingRow
                  icon="bed"
                  title="Planificador de sueño"
                  subtitle={
                    alarms.plan.enabled
                      ? `Despertar ${alarms.plan.windowMin ? 'inteligente' : 'a las'} ${fmtClock(alarms.plan.wake)}`
                      : 'Hora de dormir y despertar inteligente'
                  }
                  onPress={() => router.push('/sleep-planner' as Href)}
                />
                <SettingRow
                  icon="vibrate"
                  title={finding ? 'Vibrando…' : 'Buscar mi pulsera'}
                  onPress={connected ? find : undefined}
                />
                <SettingRow icon="pulse" title="Frecuencia cardiaca en vivo" onPress={() => router.push('/live-hr')} last />
              </Section>

              <Section title="Avisos">
                <SettingRow
                  icon="bell"
                  title="Batería baja"
                  subtitle="Te avisamos al 20 % y al 10 %"
                  right={
                    notify === null ? null : (
                      <Toggle
                        value={notify}
                        label="Avisos de batería baja"
                        onChange={(v) => {
                          if (v) void requestNotifications().then(setNotify);
                          else setNotify(false);
                        }}
                      />
                    )
                  }
                />
                {bg.supported && (
                  <SettingRow
                    icon="sync"
                    title="Sincronizar en segundo plano"
                    subtitle="Necesario para el despertar inteligente"
                    right={
                      <Toggle value={bg.enabled} onChange={(v) => void bg.setEnabled(v)} label="Sincronizar en segundo plano" />
                    }
                    last
                  />
                )}
              </Section>
            </>
          ) : (
            <>
              <Section title="Dispositivo">
                <SettingRow title="Modelo" value={BAND_MODEL} />
                <SettingRow title="Nombre Bluetooth" value={d.remembered.name} />
                <SettingRow title="Firmware" value={d.info?.firmware ?? '—'} />
                <SettingRow title="Hardware" value={d.info?.hardware ?? '—'} />
                <SettingRow title="Estado" value={statusLabel(d.status, d.nextRetryAt)} />
                <SettingRow
                  title="Alarmas en la pulsera"
                  value={
                    alarms.band === 'ok' && alarms.lastBandSync
                      ? `Enviadas ${ago(alarms.lastBandSync)}`
                      : alarms.band === 'pending'
                        ? 'Al conectar'
                        : alarms.band === 'error'
                          ? 'Error'
                          : '—'
                  }
                  last
                />
              </Section>
              <Section title="Datos">
                <SettingRow icon="trends" title="Datos sincronizados" onPress={() => router.push('/data')} />
                {connected && (
                  <SettingRow icon="battery" title="Actualizar batería" onPress={() => void d.refreshBattery()} last />
                )}
              </Section>
              {d.remembered && <BackgroundCard />}
              <Button title="Desvincular pulsera" kind="danger" onPress={confirmUnpair} />
              {d.transportKind === 'mock' && connected && (
                <Button title="Simular desconexión (dev)" kind="ghost" onPress={() => d.simulateDrop()} />
              )}
            </>
          )}
        </>
      )}

      <Text variant="caption" tone="tertiary" style={{ textAlign: 'center', marginTop: space[2] }}>
        NŌVA ofrece estimaciones de bienestar; no es un dispositivo médico.
      </Text>
    </Screen>
  );
}

const s = themed(() =>
  StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 40 },
    hero: { height: 340, justifyContent: 'center' },
    glow: { position: 'absolute', left: 30, top: 70, width: 200, height: 200, borderRadius: 100, opacity: 0.08 },
    photo: { width: 230, height: 306, marginLeft: 10 },
    battery: { position: 'absolute', right: 4, bottom: 18 },
    cell: { width: 34, height: 16, borderRadius: 4, borderWidth: 1.5, padding: 2 },
    nub: { width: 3, height: 7, borderRadius: 1.5 },
    chip: { borderColor: glass.rim },
  }),
);
