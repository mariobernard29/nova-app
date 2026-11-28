import { useEffect } from 'react';
import { AppState, Switch, View } from 'react-native';

import { NovaBackground } from '../../../modules/nova-background';
import { useBackground } from '@/stores/backgroundStore';
import { color, space } from '@/theme/tokens';
import { Button, Card, Text } from '@/ui/primitives';

import { ago } from './status';

/** Android: background sync switch, service status and the battery-optimization hint. */
export function BackgroundCard() {
  const bg = useBackground();

  // Re-read native state when coming back from system settings.
  useEffect(() => {
    bg.refresh();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && useBackground.getState().refresh());
    return () => sub.remove();
  }, [bg.refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!bg.supported) return null;

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[3] }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="title">Sincronizar en segundo plano</Text>
          <Text variant="caption" tone="secondary">
            Cada ~30 min, aunque cierres la app. Verás una notificación fija de NŌVA.
          </Text>
        </View>
        <Switch
          value={bg.enabled}
          onValueChange={(v) => void bg.setEnabled(v)}
          trackColor={{ true: color.brand[500], false: color.surface[3] }}
          thumbColor={color.text.primary}
          accessibilityLabel="Sincronizar en segundo plano"
        />
      </View>
      {bg.enabled && (
        <Text variant="caption" tone="tertiary">
          {bg.running ? 'Servicio activo' : 'Servicio detenido'}
          {bg.lastTickAt ? ` · último despertar ${ago(bg.lastTickAt)}` : ''}
        </Text>
      )}
      {bg.enabled && !bg.batteryUnrestricted && (
        <>
          <Text variant="label" tone="warning">
            Tu teléfono puede pausar NŌVA para ahorrar batería. Elige «Sin restricciones» o «Permitir» para NŌVA. En Infinix/XOS
            activa también «Inicio automático».
          </Text>
          <Button title="Abrir ajustes de batería" kind="secondary" onPress={bg.openBatterySettings} />
        </>
      )}
      {__DEV__ && bg.running && (
        <Button title="Probar segundo plano en 60 s (dev)" kind="ghost" onPress={() => NovaBackground.scheduleTickIn(60)} />
      )}
    </Card>
  );
}
