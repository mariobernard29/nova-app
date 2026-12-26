import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { DB_ENCRYPTED } from '@/db';
import { ago } from '@/features/device/status';
import { DayHrChart } from '@/features/data/DayHrChart';
import { ScoresCard } from '@/features/data/ScoresCard';
import { fmtMin, SleepStagesBar, StageLegend } from '@/features/data/SleepStagesBar';
import { buildSummary, type HealthSummary } from '@/features/data/summary';
import { localTimeMs, toSec } from '@/lib/dates';
import { useDevice } from '@/stores/deviceStore';
import { useLiveActivity } from '@/stores/liveActivityStore';
import { stepLabel, useSync } from '@/stores/syncStore';
import { space } from '@/theme/tokens';
import { ScreenHeader } from '@/ui/blocks';
import { Button, Card, Pill, Row, Screen, StatusDot, Text } from '@/ui/primitives';

const time = (ts: number) => new Date(ts * 1000).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
const weekday = (date: string) =>
  new Date(localTimeMs(date)).toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' });
const LOG_STATUS = { ok: 'OK', partial: 'Parcial', error: 'Error', running: 'En curso' } as const;

function Stat({ label, value, unit }: { label: string; value: string | number | null; unit?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Text variant="overline" tone="secondary">
        {label}
      </Text>
      <Text variant="title" style={{ fontVariant: ['tabular-nums'] }}>
        {value ?? '—'}
        {value !== null && unit ? (
          <Text variant="caption" tone="secondary">
            {' '}
            {unit}
          </Text>
        ) : null}
      </Text>
    </View>
  );
}

/** M3: what has been synced from the band (raw data, before the scores of M4). */
export default function DataScreen() {
  const live = useLiveActivity((st) => st.live);
  const connected = useDevice((s) => s.status === 'connected');
  const sync = useSync();
  const [summary, setSummary] = useState<HealthSummary | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    sync
      .repo()
      .then((repo) => alive && setSummary(buildSummary(repo)))
      .catch((e: unknown) => alive && setDbError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [sync, sync.dataVersion]);

  const syncing = sync.status === 'syncing';
  const night = summary?.lastNight;

  return (
    <Screen>
      <ScreenHeader title="Tus datos" />

      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Pill>
            <StatusDot tone={syncing ? 'warning' : sync.lastError ? 'danger' : sync.last ? 'success' : 'muted'} />
            <Text variant="caption">
              {syncing
                ? `Sincronizando ${sync.progress ? `${stepLabel(sync.progress.step)} (${sync.progress.index + 1}/${sync.progress.total})` : '…'}`
                : sync.last
                  ? `Sincronizado ${ago(sync.last.at)}`
                  : 'Sin sincronizar'}
            </Text>
          </Pill>
          <Text variant="caption" tone="tertiary">
            {DB_ENCRYPTED ? '🔒 Cifrado en el teléfono' : 'Simulador (sin cifrar)'}
          </Text>
        </View>
        {sync.last && !syncing && (
          <Text variant="caption" tone="secondary">
            {sync.last.items === 0
              ? 'Sin datos nuevos en la última sincronización.'
              : `${sync.last.items} registros nuevos o actualizados.`}
          </Text>
        )}
        {(sync.lastError || dbError) && (
          <Text variant="label" tone="warning">
            {dbError ?? sync.lastError}
          </Text>
        )}
        <Button
          title="Sincronizar ahora"
          kind="secondary"
          loading={syncing}
          disabled={!connected}
          onPress={() => void sync.syncNow('manual')}
        />
        {!connected && (
          <Text variant="caption" tone="tertiary">
            Conecta tu pulsera para sincronizar. La pulsera guarda los últimos 7 días.
          </Text>
        )}
      </Card>

      {summary && (
        <>
          <ScoresCard scores={summary.scores} calibrationNights={summary.calibrationNights} />

          <Card>
            <Text variant="overline" tone="secondary">
              Hoy
            </Text>
            <View style={{ flexDirection: 'row' }}>
              <Stat label="Pasos" value={summary.today.steps.toLocaleString('es')} />
              <Stat label="Cal. activas" value={summary.today.kcal} unit="kcal" />
              <Stat label="Distancia" value={(summary.today.distanceM / 1000).toFixed(1)} unit="km" />
            </View>
            {live && live.date === summary.today.date && (
              <Text variant="caption" tone="tertiary">
                En vivo desde la pulsera ({new Date(live.at).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}):{' '}
                {live.steps.toLocaleString('es')} pasos · {Math.round(live.kcal)} kcal · {(live.distanceM / 1000).toFixed(2)} km.
                Compáralo con la pantalla de la pulsera.
              </Text>
            )}
          </Card>

          <Card>
            <Text variant="overline" tone="secondary">
              Frecuencia cardiaca de hoy
            </Text>
            {summary.hrToday.length ? (
              <>
                <DayHrChart points={summary.hrToday} dayStartTs={toSec(localTimeMs(summary.today.date))} />
                <View style={{ flexDirection: 'row' }}>
                  <Stat label="Mín" value={summary.hrStats!.min} unit="lpm" />
                  <Stat label="Prom" value={summary.hrStats!.avg} unit="lpm" />
                  <Stat label="Máx" value={summary.hrStats!.max} unit="lpm" />
                </View>
              </>
            ) : (
              <Text variant="label" tone="secondary">
                Aún no hay lecturas de hoy.
              </Text>
            )}
          </Card>

          <Card>
            <Text variant="overline" tone="secondary">
              Último sueño
            </Text>
            {night ? (
              <>
                <Text variant="h2">{fmtMin(night.asleepMin)}</Text>
                <Text variant="label" tone="secondary">
                  {weekday(night.nightOf)} · {time(night.startTs)} – {time(night.endTs)} · eficiencia{' '}
                  {Math.round(night.efficiency * 100)} %
                </Text>
                <SleepStagesBar segments={night.segments} startTs={night.startTs} endTs={night.endTs} />
                <StageLegend byStage={night.byStage} asleepMin={night.asleepMin} />
              </>
            ) : (
              <Text variant="label" tone="secondary">
                Aún no hay noches registradas.
              </Text>
            )}
          </Card>

          <Card>
            <Text variant="overline" tone="secondary">
              Signos
            </Text>
            <View style={{ flexDirection: 'row' }}>
              <Stat label="SpO₂ noche" value={summary.vitals.spo2} unit="%" />
              <Stat label="HRV noche" value={summary.vitals.hrv} unit="ms" />
            </View>
            <View style={{ flexDirection: 'row' }}>
              <Stat label="Temperatura" value={summary.vitals.temperature?.toFixed(1) ?? null} unit="°C" />
              <Stat label="Estrés" value={summary.vitals.stress} />
            </View>
          </Card>

          <Card>
            <Text variant="overline" tone="secondary">
              Últimos 7 días
            </Text>
            {summary.week.map((d) => (
              <Row
                key={d.date}
                label={weekday(d.date)}
                value={`${d.steps.toLocaleString('es')} pasos · ${d.sleepMin !== null ? fmtMin(d.sleepMin) : '— sueño'} · ${d.hrSamples} FC`}
              />
            ))}
          </Card>

          <Card>
            <Text variant="overline" tone="secondary">
              Sincronizaciones
            </Text>
            {summary.logs.length === 0 && (
              <Text variant="label" tone="secondary">
                Todavía no hay sincronizaciones.
              </Text>
            )}
            {summary.logs.map((l) => (
              <Row
                key={l.id}
                label={`${new Date(l.started_at * 1000).toLocaleString('es', { weekday: 'short', hour: '2-digit', minute: '2-digit' })} · ${l.trigger}`}
                value={`${LOG_STATUS[l.status]} · ${l.items}${l.finished_at ? ` · ${l.finished_at - l.started_at} s` : ''}`}
                tone="secondary"
              />
            ))}
          </Card>
        </>
      )}

      <Text variant="caption" tone="tertiary" style={{ textAlign: 'center', marginTop: space[4] }}>
        NŌVA ofrece estimaciones de bienestar; no es un dispositivo médico.
      </Text>
    </Screen>
  );
}
