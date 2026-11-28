import { router } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';

import { useDevice } from '@/stores/deviceStore';
import { color, radius, space } from '@/theme/tokens';
import { Button, Card, haptic, Screen, Text } from '@/ui/primitives';

function signal(rssi: number) {
  return rssi > -60 ? 'Muy cerca' : rssi > -75 ? 'Cerca' : 'Lejos';
}

/** Pairing flow: explain + request Bluetooth permission, scan for Y25_*, connect and remember. */
export default function PairScreen() {
  const d = useDevice();
  const needsPermission = d.permission !== 'granted';

  useEffect(() => {
    if (!needsPermission && d.bluetooth === 'on' && d.status !== 'scanning' && d.status !== 'connecting') void d.startScan();
    return () => void useDevice.getState().stopScan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsPermission, d.bluetooth]);

  if (needsPermission) {
    return (
      <Screen>
        <Text variant="h1" style={{ marginTop: space[6] }}>
          Conecta tu pulsera
        </Text>
        <Text variant="body" tone="secondary">
          NŌVA usa Bluetooth para encontrar tu pulsera cerca de ti y sincronizar tu frecuencia cardiaca, sueño y actividad. No
          usamos tu ubicación.
        </Text>
        <Card>
          <Text variant="label" tone="secondary">
            Te pediremos permiso para buscar y conectar dispositivos cercanos.
          </Text>
          {d.permission === 'blocked' ? (
            <Button title="Abrir Ajustes" onPress={() => void Linking.openSettings()} />
          ) : (
            <Button title="Permitir Bluetooth" onPress={() => void d.requestPermission()} />
          )}
          {d.permission === 'denied' && (
            <Text variant="label" tone="warning">
              Sin este permiso no podemos conectar tu pulsera.
            </Text>
          )}
        </Card>
        <Button title="Ahora no" kind="ghost" onPress={() => router.back()} />
      </Screen>
    );
  }

  const pair = async (r: (typeof d.found)[number]) => {
    haptic.selection();
    if (await d.pair(r)) router.back();
    else haptic.warning();
  };

  return (
    <Screen>
      <Text variant="h1" style={{ marginTop: space[6] }}>
        Buscando tu pulsera
      </Text>
      <Text variant="body" tone="secondary">
        Mantén la pulsera cerca del teléfono. Si usabas la app QRing, ciérrala o desvincula la pulsera ahí: solo una app puede
        conectarse a la vez.
      </Text>

      {d.bluetooth !== 'on' && (
        <Card>
          <Text variant="title">Enciende el Bluetooth</Text>
        </Card>
      )}

      <View style={{ gap: space[3] }}>
        {d.found.map((r) => (
          <Pressable
            key={r.id}
            accessibilityRole="button"
            disabled={d.status === 'connecting'}
            onPress={() => void pair(r)}
            style={({ pressed }) => ({
              backgroundColor: pressed ? color.surface[2] : color.surface[1],
              borderRadius: radius.row,
              borderWidth: 1,
              borderColor: color.border.default,
              padding: space[4],
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            })}>
            <View>
              <Text variant="title">{r.name}</Text>
              <Text variant="caption" tone="secondary">
                Yawell Y25 · {signal(r.rssi)}
              </Text>
            </View>
            {d.status === 'connecting' ? <ActivityIndicator color={color.text.primary} /> : <Text tone="brand">Conectar</Text>}
          </Pressable>
        ))}
      </View>

      {d.status === 'scanning' && (
        <View style={{ flexDirection: 'row', gap: space[3], alignItems: 'center', paddingVertical: space[2] }}>
          <ActivityIndicator color={color.text.secondary} />
          <Text variant="label" tone="secondary">
            Buscando dispositivos Y25…
          </Text>
        </View>
      )}

      {d.status !== 'scanning' && d.status !== 'connecting' && d.found.length === 0 && (
        <Text variant="label" tone="secondary">
          No encontramos ninguna pulsera.
        </Text>
      )}

      {d.lastError && (
        <Text variant="label" tone="warning">
          {d.lastError}
        </Text>
      )}

      {d.status !== 'scanning' && d.status !== 'connecting' && (
        <Button title="Buscar de nuevo" kind="secondary" onPress={() => void d.startScan()} />
      )}
      <Button title="Cancelar" kind="ghost" onPress={() => router.back()} />
    </Screen>
  );
}
