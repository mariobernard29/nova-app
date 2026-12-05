import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';

import { fmtClock, fmtIn, nextWake, suggestedBedtime } from '@/features/alarms/plan';
import { SleepStagesBar, StageLegend } from '@/features/data/SleepStagesBar';
import { sleepSummary } from '@/features/data/summary';
import { fmtDuration, sleepLabel } from '@/features/scores/labels';
import { useHealthData } from '@/features/scores/useHealthData';
import { weekOf } from '@/features/scores/week';
import { localDateOf, localTimeMs } from '@/lib/dates';
import { MetricsRepo } from '@/db/metricsRepo';
import { useNow } from '@/lib/useNow';
import { planNeedMin, useAlarms } from '@/stores/alarmStore';
import { color, space } from '@/theme/tokens';
import { Disclaimer, ScreenHeader, StatTile, TileGrid } from '@/ui/blocks';
import { WeeklyBars } from '@/ui/charts';
import { Glass } from '@/ui/glass';
import { Icon } from '@/ui/icons';
import { Card, haptic, Screen, Text } from '@/ui/primitives';
import { ScoreRing } from '@/ui/ScoreRing';

const hhmm = (ts: number) => new Date(ts * 1000).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });

/** Planner summary: tonight's suggested bedtime and the next wake-up; opens the planner. */
function PlannerCard() {
  const alarms = useAlarms();
  useEffect(() => {
    void alarms.load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = alarms.plan;
  const bed = suggestedBedtime(plan.wake, planNeedMin());
  const now = useNow();
  const next = nextWake(plan, new Date(now));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Planificador de sueño"
      onPress={() => {
        haptic.light();
        router.push('/sleep-planner' as Href);
      }}>
      <Glass style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <Icon name="bed" size={24} tint={color.accent.sleep} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="caption" style={{ fontWeight: '700', letterSpacing: 1.4, color: color.text.secondary }}>
            PLANIFICADOR DE SUEÑO
          </Text>
          <Text variant="title">
            {plan.enabled ? `Acuéstate a las ${fmtClock(bed)}` : 'Planea tu noche'}
          </Text>
          <Text variant="caption" tone="tertiary">
            {plan.enabled && next
              ? `${plan.windowMin ? 'Despertar inteligente' : 'Alarma'} ${fmtClock(plan.wake)} · ${fmtIn(next.wake.getTime() - now)}`
              : 'Hora de dormir sugerida y alarma en sueño ligero'}
          </Text>
        </View>
        <Icon name="chevron" size={16} tint={color.text.tertiary} />
      </Glass>
    </Pressable>
  );
}

export default function SleepScreen() {
  const today = localDateOf(new Date());
  const { data } = useHealthData((repo) => {
    const latest = repo.latestNight();
    const night = latest ? sleepSummary(latest) : null;
    const row = night ? new MetricsRepo(repo.db).get(night.nightOf) : null;
    return { night, row, week: weekOf(repo.db, today) };
  });
  const night = data?.night ?? null;
  const row = data?.row ?? null;
  const isToday = night?.nightOf === today;

  return (
    <Screen tone="sleep">
      <ScreenHeader title="Sueño" />
      <View style={{ alignItems: 'center', gap: space[1] }}>
        <ScoreRing
          value={row?.sleep_score ?? null}
          label="Sueño"
          caption={sleepLabel(row?.sleep_score ?? null)}
          tint={color.accent.sleep}
          size="md"
        />
        {night && (
          <Text variant="label" tone="secondary">
            {isToday
              ? 'Anoche'
              : new Date(localTimeMs(night.nightOf)).toLocaleDateString('es', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'short',
                })}{' '}
            · {hhmm(night.startTs)} – {hhmm(night.endTs)}
          </Text>
        )}
      </View>

      <PlannerCard />

      {night ? (
        <>
          <Card>
            <Text variant="overline" tone="secondary">
              Duración
            </Text>
            <Text variant="h1">{fmtDuration(night.asleepMin)}</Text>
            <SleepStagesBar segments={night.segments} />
            <StageLegend byStage={night.byStage} asleepMin={night.asleepMin} />
          </Card>
          <TileGrid>
            <StatTile label="Eficiencia" value={Math.round(night.efficiency * 100)} unit="%" sub="Dormido / en cama" />
            <StatTile label="Latencia" value={row?.latency_min ?? 0} unit="min" sub="Para quedarte dormido" />
            <StatTile label="Profundo" value={fmtDuration(night.byStage.deep)} sub="Recuperación física" />
            <StatTile label="REM" value={fmtDuration(night.byStage.rem)} sub="Recuperación mental" />
            <StatTile
              label="Necesidad"
              value={fmtDuration(row?.sleep_need_min ?? null)}
              sub={row?.sleep_need_min ? `Dormiste ${Math.round((night.asleepMin / row.sleep_need_min) * 100)} %` : undefined}
            />
            <StatTile
              label="Consistencia"
              value={row?.consistency ?? null}
              unit={row?.consistency != null ? '/100' : undefined}
              sub={row?.consistency != null ? 'Regularidad de horario' : 'Se mide con 3+ noches'}
            />
          </TileGrid>
        </>
      ) : (
        <Card>
          <Text variant="label" tone="secondary">
            Aún no hay noches registradas. Duerme con la pulsera puesta y sincroniza por la mañana.
          </Text>
        </Card>
      )}

      {data && (
        <Card>
          <Text variant="overline" tone="secondary">
            Últimos 7 días
          </Text>
          <WeeklyBars
            data={data.week.map((d) => ({ label: d.label, value: d.row?.sleep_min ?? null }))}
            max={Math.max(600, ...data.week.map((d) => d.row?.sleep_min ?? 0))}
            tint={color.accent.sleep}
            format={(v) => `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}`}
          />
        </Card>
      )}
      <Disclaimer />
    </Screen>
  );
}
