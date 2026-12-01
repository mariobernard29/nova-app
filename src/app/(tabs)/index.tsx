import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MetricsRepo } from '@/db/metricsRepo';
import { ago } from '@/features/device/status';
import { vitalsFor } from '@/features/scores/health';
import {
  fmtDuration,
  isScored,
  READINESS_LABEL,
  READINESS_PHRASE,
  RECOVERY_LABEL,
  sleepLabel,
  STRAIN_LABEL,
  ZONE_COLOR,
} from '@/features/scores/labels';
import { useHealthData } from '@/features/scores/useHealthData';
import { nightDateFor } from '@/features/scores/week';
import { localDateOf } from '@/lib/dates';
import { BASELINE } from '@/metrics/config';
import { useDevice } from '@/stores/deviceStore';
import { useSync } from '@/stores/syncStore';
import { color, space } from '@/theme/tokens';
import { Disclaimer, MetricRow } from '@/ui/blocks';
import { Icon } from '@/ui/icons';
import { Button, Card, Pill, StatusDot, styles, Text } from '@/ui/primitives';
import { ScoreRing } from '@/ui/ScoreRing';
import { Wordmark } from '@/ui/Wordmark';

function DevicePill() {
  const d = useDevice();
  if (!d.remembered) return null;
  const tone =
    d.status === 'connected' ? 'success' : d.status === 'reconnecting' || d.status === 'connecting' ? 'warning' : 'muted';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Tu pulsera" onPress={() => router.push('/device')}>
      <Pill>
        <StatusDot tone={tone} />
        <Text variant="caption">
          {d.status === 'connected' ? (d.battery ? `${d.battery.level} %` : 'Conectada') : 'Desconectada'}
        </Text>
      </Pill>
    </Pressable>
  );
}

/** Today: Readiness ring + Sleep / Recovery / Strain / Health rows (docs/PLAN.md §4.3). */
export default function TodayScreen() {
  const remembered = useDevice((s) => s.remembered);
  const connected = useDevice((s) => s.status === 'connected');
  const sync = useSync();
  const [pulling, setPulling] = useState(false);
  const today = localDateOf(new Date());

  const { data } = useHealthData((repo) => {
    const m = new MetricsRepo(repo.db);
    const nightDate = nightDateFor(repo.db, today);
    const row = m.get(nightDate);
    const todayRow = m.get(today);
    const calibrationNights = repo.db.all<{ n: number }>(
      'SELECT COUNT(*) AS n FROM daily_metrics WHERE hrv IS NOT NULL AND rhr IS NOT NULL AND date < ?',
      [nightDate],
    )[0].n;
    return { row, todayRow, fromYesterday: nightDate !== today, health: vitalsFor(repo.db, nightDate), calibrationNights };
  });

  const row = data?.row ?? null;
  const strainRow = data?.todayRow ?? null;
  const scored = isScored(row);
  const missingNights = Math.max(0, BASELINE.minNights - (data?.calibrationNights ?? 0));

  const onRefresh = async () => {
    setPulling(true);
    await sync.syncNow('manual').finally(() => setPulling(false));
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: space[8] }]}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={connected ? onRefresh : undefined}
            tintColor={color.text.secondary}
            enabled={connected}
          />
        }>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Ajustes" hitSlop={12} onPress={() => router.push('/device')}>
            <Icon name="settings" tint={color.text.secondary} />
          </Pressable>
          <Wordmark />
          <DevicePill />
        </View>

        {!remembered ? (
          <Card>
            <Text variant="h2">Vincula tu NŌVA Band</Text>
            <Text variant="label" tone="secondary">
              Conecta tu pulsera para ver tu Readiness, tu sueño, tu recuperación y tu esfuerzo diario.
            </Text>
            <Button title="Vincular pulsera" onPress={() => router.push('/pair')} />
          </Card>
        ) : (
          <>
            <View style={{ alignItems: 'center', gap: space[2], paddingVertical: space[4] }}>
              <ScoreRing
                value={scored ? row.readiness : null}
                label="Readiness"
                caption={
                  scored && row.readiness_label
                    ? `${READINESS_LABEL[row.readiness_label]}${data?.fromYesterday ? ' · anoche' : ''}`
                    : 'Calibrando'
                }
                tint={scored && row.recovery_zone ? ZONE_COLOR[row.recovery_zone] : undefined}
              />
              <Text variant="label" tone="secondary" style={{ textAlign: 'center', maxWidth: 300 }}>
                {scored && row.readiness_label
                  ? READINESS_PHRASE[row.readiness_label]
                  : missingNights > 0
                    ? `Estamos conociendo tu cuerpo: ${missingNights === 1 ? 'falta 1 noche' : `faltan ${missingNights} noches`} con la pulsera puesta.`
                    : 'Duerme con la pulsera esta noche para ver tu Readiness de mañana.'}
              </Text>
            </View>

            <View style={{ gap: space[3] }}>
              <MetricRow
                icon="moon"
                title="Sueño"
                subtitle={
                  row?.sleep_min ? `${fmtDuration(row.sleep_min)} · ${sleepLabel(row.sleep_score)}` : 'Sin datos de anoche'
                }
                value={row?.sleep_score != null ? String(row.sleep_score) : '—'}
                valueTint={color.accent.sleep}
                onPress={() => router.push('/sleep')}
              />
              <MetricRow
                icon="heart"
                title="Recovery"
                subtitle={row?.recovery_zone ? `Recuperación ${RECOVERY_LABEL[row.recovery_zone].toLowerCase()}` : 'Calibrando'}
                value={row?.recovery != null ? `${row.recovery} %` : '—'}
                valueTint={row?.recovery_zone ? ZONE_COLOR[row.recovery_zone] : undefined}
                onPress={() => router.push('/recovery')}
              />
              <MetricRow
                icon="bolt"
                title="Strain"
                subtitle={
                  strainRow?.strain_level
                    ? `Hoy · esfuerzo ${STRAIN_LABEL[strainRow.strain_level].toLowerCase()}`
                    : 'Sin datos de hoy'
                }
                value={strainRow?.strain != null ? strainRow.strain.toFixed(1) : '—'}
                onPress={() => router.push('/strain')}
              />
              <MetricRow
                icon="pulse"
                title="Salud"
                subtitle={
                  !data
                    ? '—'
                    : data.health.outOfRange > 0
                      ? `${data.health.outOfRange} ${data.health.outOfRange === 1 ? 'métrica fuera' : 'métricas fuera'} de tu rango`
                      : data.health.allNormal
                        ? 'Todo en tu rango'
                        : 'Calibrando tus rangos'
                }
                value={data?.health.outOfRange ? '!' : data?.health.allNormal ? '✓' : '—'}
                valueTint={
                  data?.health.outOfRange ? color.state.warning : data?.health.allNormal ? color.state.success : undefined
                }
                onPress={() => router.push('/health')}
              />
            </View>

            <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
              {sync.status === 'syncing'
                ? 'Sincronizando…'
                : sync.last
                  ? `Sincronizado ${ago(sync.last.at)}${connected ? ' · desliza para actualizar' : ''}`
                  : connected
                    ? 'Desliza hacia abajo para sincronizar'
                    : 'Pulsera desconectada'}
            </Text>
          </>
        )}
        <Disclaimer />
      </ScrollView>
    </SafeAreaView>
  );
}
