import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, View } from 'react-native';

import { BackgroundCard } from '@/features/device/BackgroundCard';
import { BatteryGauge } from '@/features/device/BatteryGauge';
import { ago, statusLabel, statusTone } from '@/features/device/status';
import { useDevice } from '@/stores/deviceStore';
import { useSync } from '@/stores/syncStore';
import { space } from '@/theme/tokens';
import { Button, Card, haptic, Pill, Row, Screen, StatusDot, Text } from '@/ui/primitives';
import { ScreenHeader } from '@/ui/blocks';

/** Device & settings: status, battery, firmware, reconnect, find, background sync, unpair. */
export default function DeviceScreen() {
  const d = useDevice();
  const sync = useSync();
  const [, tick] = useState(0);
  const [finding, setFinding] = useState(false);

  // Re-render every second while a retry countdown is visible.
  useEffect(() => {
    if (d.status !== 'reconnecting') return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [d.status]);

  useEffect(() => {
    if (d.status === 'connected') haptic.success();
  }, [d.status]);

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
    await d.findDevice().finally(() => setTimeout(() => setFinding(false), 1500));
  };

  return (
    <Screen>
      <ScreenHeader title="Tu pulsera" />

      {d.transportKind === 'mock' && (
        <Pill>
          <StatusDot tone="warning" />
          <Text variant="caption" tone="secondary">
            Modo simulador · pulsera simulada
          </Text>
        </Pill>
      )}

      {d.ready && d.bluetooth !== 'on' && d.permission === 'granted' && (
        <Card>
          <Text variant="title">Bluetooth {d.bluetooth === 'unauthorized' ? 'sin permiso' : 'apagado'}</Text>
          <Text variant="label" tone="secondary">
            {d.bluetooth === 'unauthorized'
              ? 'Permite el acceso a Bluetooth para NŌVA en Ajustes del sistema.'
              : 'Enciende el Bluetooth para conectar tu pulsera.'}
          </Text>
        </Card>
      )}

      {!d.remembered ? (
        <Card>
          <Text variant="overline" tone="secondary">
            Tu pulsera
          </Text>
          <Text variant="h2">Vincula tu NŌVA Band</Text>
          <Text variant="label" tone="secondary">
            Conecta tu pulsera para ver tu batería, tu frecuencia cardiaca y, pronto, tu Readiness, sueño y Strain.
          </Text>
          <View style={{ height: space[2] }} />
          <Button title="Vincular pulsera" onPress={() => router.push('/pair')} />
        </Card>
      ) : (
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text variant="overline" tone="secondary">
              Tu pulsera
            </Text>
            <Pill>
              <StatusDot tone={statusTone(d.status)} />
              <Text variant="caption">{statusLabel(d.status, d.nextRetryAt)}</Text>
            </Pill>
          </View>
          <Text variant="h2">{d.remembered.name}</Text>

          <View style={{ gap: space[1] }}>
            <Row
              label="Batería"
              value={d.battery ? <BatteryGauge level={d.battery.level} charging={d.battery.charging} /> : '—'}
            />
            {d.battery && <Row label="Actualizada" value={ago(d.battery.at)} tone="secondary" />}
            <Row label="Firmware" value={d.info?.firmware ?? '—'} />
            <Row label="Hardware" value={d.info?.hardware ?? '—'} />
            <Row label="Modelo" value="Yawell Y25" />
            <Row
              label="Sincronización"
              value={sync.status === 'syncing' ? 'Sincronizando…' : sync.last ? ago(sync.last.at) : '—'}
              tone="secondary"
            />
          </View>

          {d.lastError && d.status !== 'connected' && (
            <Text variant="label" tone="warning">
              {d.lastError}
            </Text>
          )}

          <View style={{ gap: space[3], marginTop: space[2] }}>
            {d.status === 'connected' ? (
              <>
                <Button title="Frecuencia cardiaca en vivo" onPress={() => router.push('/live-hr')} />
                <Button title="Actualizar batería" kind="secondary" onPress={() => void d.refreshBattery()} />
                <Button title={finding ? 'Vibrando…' : 'Buscar pulsera'} kind="secondary" loading={finding} onPress={find} />
              </>
            ) : (
              <Button
                title="Reconectar ahora"
                loading={d.status === 'connecting'}
                disabled={d.bluetooth !== 'on'}
                onPress={() => void d.reconnectNow()}
              />
            )}
            <Button title="Tus datos" kind="secondary" onPress={() => router.push('/data')} />
            <Button title="Perfil" kind="secondary" onPress={() => router.push('/profile')} />
            <Button title="Cuenta, nube y privacidad" kind="secondary" onPress={() => router.push('/account')} />
            <Button title="Desvincular" kind="danger" onPress={confirmUnpair} />
            {d.transportKind === 'mock' && d.status === 'connected' && (
              <Button title="Simular desconexión (dev)" kind="ghost" onPress={() => d.simulateDrop()} />
            )}
          </View>
        </Card>
      )}

      {d.remembered && <BackgroundCard />}

      <Text variant="caption" tone="tertiary" style={{ textAlign: 'center', marginTop: space[4] }}>
        NŌVA ofrece estimaciones de bienestar; no es un dispositivo médico.
      </Text>
    </Screen>
  );
}
