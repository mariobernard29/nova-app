import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { HeartPulse } from '@/features/heart/HeartPulse';
import { HrChart } from '@/features/heart/HrChart';
import { GlowRing } from '@/ui/visuals';
import { formatDuration } from '@/features/heart/liveSeries';
import { useDevice } from '@/stores/deviceStore';
import { useHeartRate, type LivePhase } from '@/stores/heartRateStore';
import { color, space } from '@/theme/tokens';
import { ScreenHeader } from '@/ui/blocks';
import { Button, Card, haptic, Pill, Row, Screen, StatusDot, Text } from '@/ui/primitives';

const SPOT_EXPECTED_S = 30;

function phaseLabel(phase: LivePhase, status: string): string {
  if (status === 'worn_incorrectly') return 'Ajusta la pulsera';
  switch (phase) {
    case 'starting':
      return 'Iniciando…';
    case 'warming':
      return 'Calentando sensor (~10 s)…';
    case 'live':
      return 'En vivo';
    case 'waiting_device':
      return 'Esperando a la pulsera…';
    default:
      return 'Detenido';
  }
}

/** Keeps the screen on while `on`; deactivates only after activation resolved (avoids a race on fast toggles). */
function useScreenAwake(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const tag = 'live-hr';
    const activated = activateKeepAwakeAsync(tag).then(
      () => true,
      () => false,
    );
    return () => {
      void activated.then((ok) => (ok ? deactivateKeepAwake(tag).catch(() => undefined) : undefined));
    };
  }, [on]);
}

/** Live HR (0x69 type 6, ~1 Hz) + one-off measurement (0x69 type 1). `?mode=spot` opens measuring right away. */
export default function LiveHrScreen() {
  const spotFirst = useLocalSearchParams<{ mode?: string }>().mode === 'spot';
  const connected = useDevice((s) => s.status === 'connected');
  const { live, spot, startLive, stopLive, measureSpot, cancelSpot } = useHeartRate();
  const [now, setNow] = useState(() => Date.now());
  const running = live.phase !== 'idle';
  const measuring = spot.phase === 'measuring';
  useScreenAwake(running || measuring);

  // Start on open, stop on leave.
  useEffect(() => {
    if (useDevice.getState().status === 'connected') {
      if (spotFirst) void useHeartRate.getState().measureSpot();
      else startLive();
    }
    return () => {
      void useHeartRate.getState().stopLive();
      void useHeartRate.getState().cancelSpot();
    };
  }, [startLive, spotFirst]);

  useEffect(() => {
    if (!running && !measuring) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running, measuring]);

  useEffect(() => {
    if (live.phase === 'live') haptic.light();
  }, [live.phase]);

  useEffect(() => {
    if (spot.phase === 'done') haptic.success();
    if (spot.phase === 'error') haptic.warning();
  }, [spot.phase]);

  const tone = live.status === 'worn_incorrectly' ? 'warning' : live.phase === 'live' ? 'success' : running ? 'warning' : 'muted';
  const elapsedSpot = spot.startedAt ? Math.floor((now - spot.startedAt) / 1000) : 0;

  return (
    <Screen>
      <ScreenHeader title="Frecuencia cardiaca" />

      <View style={{ flexDirection: spotFirst ? 'column-reverse' : 'column', gap: space[4] }}>
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Pill>
              <StatusDot tone={tone} />
              <Text variant="caption">{phaseLabel(live.phase, live.status)}</Text>
            </Pill>
            {live.startedAt && running && (
              <Text variant="caption" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
                {formatDuration(now - live.startedAt)}
              </Text>
            )}
          </View>

          <View
            style={{ alignItems: 'center', paddingVertical: space[2] }}
            accessible
            accessibilityLabel={live.bpm ? `${live.bpm} latidos por minuto` : 'Sin lectura'}>
            <GlowRing size={240} active={live.phase === 'live'}>
              <Text
                variant="caption"
                style={{
                  fontWeight: '700',
                  letterSpacing: 1.8,
                  color: live.phase === 'live' ? color.text.primary : color.text.secondary,
                }}>
                {live.phase === 'live' ? 'EN VIVO' : phaseLabel(live.phase, live.status).toUpperCase()}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                <HeartPulse bpm={live.phase === 'live' ? live.bpm : null} size={28} />
                <Text
                  variant="display"
                  style={{ fontSize: 64, lineHeight: 70, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
                  {live.phase === 'live' && live.bpm ? live.bpm : '--'}
                </Text>
              </View>
              <Text variant="label" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
                lpm{live.startedAt && running ? ` · ${formatDuration(now - live.startedAt)}` : ''}
              </Text>
            </GlowRing>
          </View>

          <HrChart points={live.series.points} now={Math.max(now, live.series.points.at(-1)?.t ?? 0)} />

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: space[2] }}>
            {(
              [
                ['Mín', live.stats.min],
                ['Prom', live.stats.avg],
                ['Máx', live.stats.max],
              ] as const
            ).map(([label, v]) => (
              <View key={label} style={{ alignItems: 'center', flex: 1 }}>
                <Text variant="overline" tone="secondary">
                  {label}
                </Text>
                <Text variant="title" style={{ fontVariant: ['tabular-nums'] }}>
                  {v ?? '—'}
                </Text>
              </View>
            ))}
          </View>

          {running ? (
            <Button title="Detener" kind="secondary" onPress={() => void stopLive()} />
          ) : (
            <Button title="Iniciar en vivo" disabled={!connected || measuring} onPress={startLive} />
          )}
          {live.restarts > 0 && (
            <Text variant="caption" tone="tertiary">
              El sensor se reinició {live.restarts} {live.restarts === 1 ? 'vez' : 'veces'} por falta de datos.
            </Text>
          )}
        </Card>

        <Card>
          <Text variant="overline" tone="secondary">
            Medición puntual
          </Text>
          <Text variant="label" tone="secondary">
            Una lectura más estable, como la de QRing. Tarda unos {SPOT_EXPECTED_S} s; quédate quieto con la pulsera firme.
          </Text>
          {measuring && <Row label="Midiendo…" value={`${elapsedSpot} s`} />}
          {spot.phase === 'done' && spot.bpm && <Row label="Resultado" value={`${spot.bpm} lpm`} />}
          {spot.phase === 'error' && spot.error && (
            <Text variant="label" tone="warning">
              {spot.error}
            </Text>
          )}
          {measuring ? (
            <Button title="Cancelar" kind="ghost" onPress={() => void cancelSpot()} />
          ) : (
            <Button
              title={spot.phase === 'done' ? 'Medir de nuevo' : 'Medir'}
              kind="secondary"
              disabled={!connected}
              onPress={() => void measureSpot()}
            />
          )}
          {running && !measuring && (
            <Text variant="caption" tone="tertiary">
              Medir detiene la FC en vivo.
            </Text>
          )}
        </Card>
      </View>

      {!connected && (
        <Text variant="label" tone="warning">
          Tu pulsera no está conectada. Vuelve a la pantalla anterior para reconectarla.
        </Text>
      )}

      <Text variant="caption" tone="tertiary" style={{ textAlign: 'center', marginTop: space[4] }}>
        NŌVA ofrece estimaciones de bienestar; no es un dispositivo médico.
      </Text>
    </Screen>
  );
}
