import { router, type Href } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { MetricsRepo } from '@/db/metricsRepo';
import { ago } from '@/features/device/status';
import { vitalsFor, type Vital } from '@/features/scores/health';
import { DayHrChart } from '@/features/data/DayHrChart';
import { sleepSummary, type SleepSummary } from '@/features/data/summary';
import { READINESS_LABEL, READINESS_PHRASE, ZONE_COLOR } from '@/features/scores/labels';
import { RING_METRICS, useRings } from '@/features/scores/rings';
import { useHealthData } from '@/features/scores/useHealthData';
import { nightDateFor } from '@/features/scores/week';
import { addDays, localDateOf, localTimeMs, toSec } from '@/lib/dates';
import { BASELINE } from '@/metrics/config';
import { useDevice } from '@/stores/deviceStore';
import { useProfile } from '@/stores/profileStore';
import { useSync } from '@/stores/syncStore';
import { color, space } from '@/theme/tokens';
import { BandButton } from '@/ui/BandButton';
import { Disclaimer } from '@/ui/blocks';
import { Glass, glass } from '@/ui/glass';
import { fmtKcal, useNutritionDay } from '@/features/nutrition/useEnergyDay';
import { useTodaySteps } from '@/stores/liveActivityStore';
import { GoalBar } from '@/ui/GoalBar';
import { Icon, type IconName } from '@/ui/icons';
import { Button, Card, haptic, Screen, Text } from '@/ui/primitives';
import { ScoreRing } from '@/ui/ScoreRing';
import { HeartArt, ParticleOrb, StressGauge } from '@/ui/visuals';
import { Wordmark } from '@/ui/Wordmark';

/** Deep enough for white text on both themes. */
const HEART_SOLID = '#D42A45';

const greeting = (h: number) => (h < 6 ? 'Buenas noches' : h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches');

const hhmm = (sec: number) => new Date(sec * 1000).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
const hm = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;

/** Today's steps: the bar itself fills toward the daily goal. */
function StepsActivity({ steps, goal }: { steps: number; goal: number }) {
  return (
    <GoalBar
      icon="walk"
      label="Pasos"
      value={steps.toLocaleString('es')}
      fraction={goal > 0 ? steps / goal : 0}
      goal={`Meta ${goal.toLocaleString('es')}`}
      detail={steps >= goal ? '¡Meta cumplida!' : `Faltan ${(goal - steps).toLocaleString('es')}`}
      fill={color.bar.steps}
      a11y={`Pasos: ${steps} de ${goal}`}
      onPress={() => router.push('/activity' as Href)}
    />
  );
}

/** Last night's sleep against the sleep you needed. */
function SleepActivity({ sleep, needMin }: { sleep: SleepSummary; needMin: number }) {
  return (
    <GoalBar
      icon="moon"
      label="Sueño"
      value={hm(sleep.asleepMin)}
      fraction={sleep.asleepMin / needMin}
      goal={`Meta ${hm(needMin)}`}
      detail={`${hhmm(sleep.startTs)} – ${hhmm(sleep.endTs)}`}
      fill={color.bar.sleep}
      a11y={`Sueño: ${hm(sleep.asleepMin)} de ${hm(needMin)} horas`}
      onPress={() => router.push('/sleep')}
    />
  );
}

/** Today's food: kcal eaten against the daily target, with the balance against what you burned so far. */
function FoodActivity({ date }: { date: string }) {
  const { data } = useNutritionDay(date);
  const e = data?.energy;
  const eaten = Math.round(data?.totals.kcal ?? 0);
  const detail =
    !e || eaten === 0
      ? 'Registra tu comida'
      : e.remaining < 0
        ? `${fmtKcal(-e.remaining)} sobre tu meta`
        : `${e.balance < 0 ? 'Déficit' : 'Superávit'} ${fmtKcal(Math.abs(e.balance))}`;
  return (
    <GoalBar
      icon="food"
      label="Comida"
      value={fmtKcal(eaten)}
      fraction={e && e.target > 0 ? eaten / e.target : 0}
      goal={e ? `Meta ${fmtKcal(e.target)} kcal` : 'kcal'}
      detail={detail}
      fill={color.bar.food}
      a11y={`Comida: ${eaten} ${e ? `de ${Math.round(e.target)} ` : ''}kilocalorías. ${detail}`}
      onPress={() => router.push('/food' as Href)}
    />
  );
}

function Eyebrow({ children, right }: { children: string; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text variant="caption" style={{ fontWeight: '700', letterSpacing: 1.4, color: color.text.secondary }}>
        {children.toUpperCase()}
      </Text>
      {right}
    </View>
  );
}

/** Dashboard row: metric · value, with your 30-day average and an arrow (green when it is the better side). */
function DashRow({
  icon,
  tint,
  label,
  value,
  avg,
  better,
  diff,
  last,
}: {
  icon: IconName;
  tint: string;
  label: string;
  value: string;
  avg?: string;
  /** +1 if higher is better, −1 if lower is better. */
  better?: 1 | -1;
  /** value − average, to pick the arrow. */
  diff?: number | null;
  last?: boolean;
}) {
  const up = diff != null && diff > 0;
  const showArrow = diff != null && Math.abs(diff) > 0.0001;
  const good = showArrow && better ? (up ? better === 1 : better === -1) : null;
  return (
    <View
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: space[3], paddingHorizontal: space[1] },
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.border.subtle },
      ]}>
      <Icon name={icon} size={20} tint={tint} />
      <Text variant="caption" style={{ flex: 1, fontWeight: '700', letterSpacing: 1.2, color: color.text.secondary }}>
        {label.toUpperCase()}
      </Text>
      <View style={{ alignItems: 'flex-end' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text variant="title" style={{ fontVariant: ['tabular-nums'], fontWeight: '700' }}>
            {value}
          </Text>
          {showArrow && (
            <Text
              style={{
                fontSize: 10,
                color: good === null ? color.text.tertiary : good ? color.state.success : color.state.warning,
              }}>
              {up ? '▲' : '▼'}
            </Text>
          )}
        </View>
        {avg ? (
          <Text variant="caption" tone="tertiary" style={{ fontVariant: ['tabular-nums'] }}>
            {avg}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function HeartButton({ icon, title, solid, onPress }: { icon: IconName; title: string; solid?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        haptic.light();
        onPress();
      }}
      style={({ pressed }) => [
        s.heartBtn,
        { backgroundColor: solid ? HEART_SOLID : glass.fillStrong, opacity: pressed ? 0.75 : 1 },
      ]}>
      <Icon name={icon} size={18} tint={solid ? '#FFFFFF' : color.accent.heart} />
      <Text variant="label" style={{ fontWeight: '700', color: solid ? '#FFFFFF' : color.text.primary }}>
        {title}
      </Text>
    </Pressable>
  );
}

const VITAL_META: Record<'rhr' | 'hrv' | 'spo2' | 'temp', { short: string; icon: IconName; tint: () => string }> = {
  rhr: { short: 'FC REP', icon: 'heart', tint: () => color.accent.heart },
  hrv: { short: 'VFC', icon: 'pulse', tint: () => color.accent.recovery },
  spo2: { short: 'SpO₂', icon: 'drop', tint: () => color.accent.steps },
  temp: { short: 'TEMP', icon: 'sun', tint: () => color.accent.strain },
};

/** Health monitor: each vital with a check when it sits inside your personal range. */
function HealthMonitor({ vitals }: { vitals: Vital[] }) {
  const counted = vitals.filter((v) => v.status !== 'no_data' && v.status !== 'calibrating');
  const within = counted.filter((v) => v.status === 'within').length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Monitor de salud: ${within} de ${counted.length} en rango`}
      onPress={() => router.push('/health')}>
      <Glass padding={16} style={{ gap: space[3] }}>
        <Eyebrow right={<Icon name="chevron" size={14} tint={color.text.tertiary} />}>Monitor de salud</Eyebrow>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {vitals.map((v) => {
            const ok = v.status === 'within';
            const off = v.status === 'elevated' || v.status === 'low';
            const tint = ok ? color.state.success : off ? color.state.warning : color.text.tertiary;
            return (
              <View key={v.key} style={{ alignItems: 'center', gap: 6, flex: 1 }}>
                <Text
                  variant="caption"
                  style={{ fontWeight: '700', letterSpacing: 1, color: color.text.secondary, fontSize: 10 }}>
                  {VITAL_META[v.key].short}
                </Text>
                <Icon name={VITAL_META[v.key].icon} size={22} tint={VITAL_META[v.key].tint()} />
                <View style={[s.check, { borderColor: tint, backgroundColor: ok ? tint : 'transparent' }]}>
                  <Text style={{ fontSize: 10, fontWeight: '800', color: ok ? color.bg.base : tint, lineHeight: 12 }}>
                    {ok ? '✓' : off ? '!' : '·'}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
        <View style={[s.tag, { backgroundColor: glass.fill, flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
          <Text
            variant="caption"
            style={{
              color: counted.length && within === counted.length ? color.state.success : color.text.secondary,
              fontWeight: '700',
            }}>
            {counted.length === 0 ? 'Calibrando tu rango personal' : `${within}/${counted.length} métricas en tu rango`}
          </Text>
        </View>
      </Glass>
    </Pressable>
  );
}

/** Inicio: readiness orb, three configurable rings, today's activities, heart, stress and vitals. */
export default function TodayScreen() {
  const remembered = useDevice((s) => s.remembered);
  const connected = useDevice((s) => s.status === 'connected');
  const profile = useProfile((s) => s.profile);
  const sync = useSync();
  const rings = useRings((s) => s.rings);
  const loadRings = useRings((s) => s.load);
  const [pulling, setPulling] = useState(false);
  const today = localDateOf(new Date());

  useEffect(() => {
    void loadRings();
  }, [loadRings]);

  const { data } = useHealthData((repo) => {
    const m = new MetricsRepo(repo.db);
    const nightDate = nightDateFor(repo.db, today);
    const calibrationNights = repo.db.all<{ n: number }>(
      'SELECT COUNT(*) AS n FROM daily_metrics WHERE hrv IS NOT NULL AND rhr IS NOT NULL AND date < ?',
      [nightDate],
    )[0].n;
    const a = toSec(localTimeMs(today));
    const b = toSec(localTimeMs(addDays(today, 1)));
    const hr = repo.hrBetween(a, b);
    const stress = repo.seriesBetween('stress_samples', a, b);
    const latestNight = repo.latestNight();
    const prev = m.before(today, 30);
    const avgOf = (xs: (number | null)[]) => {
      const v = xs.filter((x): x is number => x !== null);
      return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null;
    };
    return {
      avg: {
        steps: avgOf(prev.map((r) => r.steps)),
        sleepPerf: avgOf(prev.map((r) => (r.sleep_min && r.sleep_need_min ? r.sleep_min / r.sleep_need_min : null))),
      },
      night: m.get(nightDate),
      today: m.get(today),
      fromYesterday: nightDate !== today,
      health: vitalsFor(repo.db, nightDate),
      calibrationNights,
      hr,
      lastHr: hr.at(-1) ?? null,
      stressNow: stress.at(-1)?.value ?? null,
      stressAvg: stress.length ? Math.round(stress.reduce((x, y) => x + y.value, 0) / stress.length) : null,
      sleep: latestNight ? sleepSummary(latestNight) : null,
      sleepNeedMin: latestNight ? (m.get(latestNight.nightOf)?.sleep_need_min ?? null) : null,
    };
  });

  const night = data?.night ?? null;
  const todayRow = data?.today ?? null;
  const stepsGoal = profile?.stepsGoal ?? 8000;
  const liveSteps = useTodaySteps(todayRow?.steps);
  const ringInput = { night, today: todayRow, stepsGoal };
  const scored = night?.status === 'ok';
  const missingNights = Math.max(0, BASELINE.minNights - (data?.calibrationNights ?? 0));
  const now = new Date();
  const name = profile?.name?.trim().split(/\s+/)[0];
  const orbTint = scored && night?.recovery_zone ? ZONE_COLOR[night.recovery_zone] : color.accent.recovery;
  const sleep = data?.sleep ?? null;
  const vital = (k: 'hrv' | 'rhr' | 'spo2' | 'temp') => data?.health.vitals.find((v) => v.key === k);

  const onRefresh = async () => {
    setPulling(true);
    await sync.syncNow('manual').finally(() => setPulling(false));
  };

  return (
    <Screen
      tabBar
      refreshControl={
        <RefreshControl
          refreshing={pulling}
          onRefresh={connected ? onRefresh : undefined}
          tintColor={color.text.secondary}
          enabled={connected}
        />
      }>
      {/* Header: profile · centered wordmark · band with its battery */}
      <View style={s.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tu perfil y ajustes"
          hitSlop={8}
          onPress={() => router.push('/settings' as Href)}
          style={[s.avatar, { backgroundColor: glass.fillStrong, borderColor: glass.rim }]}>
          {name ? (
            <Text variant="title" style={{ fontSize: 16 }}>
              {name[0].toUpperCase()}
            </Text>
          ) : (
            <Icon name="person" size={19} tint={color.text.primary} />
          )}
        </Pressable>
        <View style={s.headerCenter} pointerEvents="none">
          <Wordmark height={15} />
        </View>
        <BandButton />
      </View>

      <View style={{ gap: 2, marginTop: space[2] }}>
        <Text variant="h2">{name ? `${greeting(now.getHours())}, ${name}` : greeting(now.getHours())}</Text>
        <Text variant="label" tone="secondary">
          {now.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}
        </Text>
      </View>

      {!remembered ? (
        <Card>
          <Wordmark variant="wave" height={24} />
          <Text variant="h2">Vincula tu pulsera</Text>
          <Text variant="label" tone="secondary">
            Conéctala para ver tu recuperación, tu sueño y tu esfuerzo diario.
          </Text>
          <Button title="Vincular pulsera" onPress={() => router.push('/pair')} />
        </Card>
      ) : (
        <>
          {/* Hero: readiness orb */}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/recovery')}
            style={{ alignItems: 'center', marginTop: space[2] }}>
            <ParticleOrb
              tint={orbTint}
              value={scored && night?.readiness != null ? String(night.readiness) : '··'}
              label="Readiness"
              sub={
                scored && night?.readiness_label
                  ? `${READINESS_LABEL[night.readiness_label]}${data?.fromYesterday ? ' · anoche' : ''}`
                  : missingNights > 0
                    ? `Calibrando · ${missingNights === 1 ? 'falta 1 noche' : `faltan ${missingNights} noches`}`
                    : 'Calibrando'
              }
            />
          </Pressable>
          {scored && night?.readiness_label && (
            <Text variant="label" tone="secondary" style={{ textAlign: 'center', marginTop: -space[2] }}>
              {READINESS_PHRASE[night.readiness_label]}
            </Text>
          )}

          {/* Three configurable rings */}
          <View style={s.rings}>
            {rings.map((key) => {
              const m = RING_METRICS[key];
              const { value, max } = m.read(ringInput);
              return (
                <Pressable key={key} accessibilityRole="button" onPress={() => router.push(m.route)} style={s.ringCell}>
                  <ScoreRing value={value} max={max} size="trio" label={m.label} tint={m.tint(ringInput)} format={m.format} />
                  <Text
                    variant="caption"
                    numberOfLines={1}
                    style={{ fontWeight: '700', letterSpacing: 1.2, color: color.text.secondary }}>
                    {m.label.toUpperCase()}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Day in review */}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/data')}
            style={({ pressed }) => [
              s.review,
              { backgroundColor: color.surface[2], borderColor: glass.rim, opacity: pressed ? 0.7 : 1 },
            ]}>
            <Icon name="trends" size={20} tint={color.icon} />
            <Text variant="title" style={{ flex: 1 }}>
              Tu día en resumen
            </Text>
            <Icon name="chevron" size={18} tint={color.text.secondary} />
          </Pressable>

          {/* Today's activities */}
          <Glass padding={16} style={{ gap: space[3] }}>
            <Eyebrow>Actividades de hoy</Eyebrow>
            {sleep ? <SleepActivity sleep={sleep} needMin={data?.sleepNeedMin ?? 480} /> : null}
            <StepsActivity steps={liveSteps} goal={stepsGoal} />
            <FoodActivity date={localDateOf(now)} />
          </Glass>

          {/* Heart: today's curve, and the live / one-off measurements */}
          <Glass padding={18} style={{ gap: space[3] }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Corazón: ver tus signos"
              onPress={() => router.push('/health')}
              style={{ gap: space[3] }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
                <View style={{ flex: 1, gap: space[2] }}>
                  <Eyebrow right={<Icon name="chevron" size={14} tint={color.text.tertiary} />}>Corazón</Eyebrow>
                  <View>
                    <Text variant="caption" tone="secondary">
                      FC en reposo
                    </Text>
                    <Text variant="h1">
                      {night?.rhr != null ? Math.round(night.rhr) : '–'}
                      <Text variant="label" tone="secondary">
                        {' '}
                        lpm
                      </Text>
                    </Text>
                  </View>
                  <Text variant="caption" tone="secondary">
                    {data?.lastHr ? `Última lectura ${data.lastHr.bpm} lpm · ${hhmm(data.lastHr.ts)}` : 'Sin lecturas hoy'}
                  </Text>
                </View>
                <HeartArt size={84} />
              </View>
              {data && data.hr.length > 1 && (
                <DayHrChart points={data.hr} dayStartTs={toSec(localTimeMs(today))} height={84} compact />
              )}
            </Pressable>
            <View style={{ flexDirection: 'row', gap: space[2] }}>
              <HeartButton icon="heart" title="Medir FC" onPress={() => router.push('/live-hr?mode=spot' as Href)} />
              <HeartButton icon="pulse" title="Sesión en vivo" onPress={() => router.push('/live-hr')} solid />
            </View>
          </Glass>

          {/* Stress */}
          {data?.stressNow != null && (
            <Glass padding={18} style={{ alignItems: 'center', gap: space[2] }}>
              <Text variant="caption" style={{ fontWeight: '700', letterSpacing: 1.6, color: color.text.primary }}>
                MONITOR DE ESTRÉS
              </Text>
              <StressGauge value={data.stressNow} />
              <Text variant="caption" tone="tertiary">
                Promedio de hoy {data.stressAvg}
              </Text>
            </Glass>
          )}

          {/* Health monitor */}
          {data && <HealthMonitor vitals={data.health.vitals} />}

          {/* My dashboard: value vs your 30-day average */}
          <View style={{ gap: space[2] }}>
            <Eyebrow>Mi tablero</Eyebrow>
            <Glass padding={12} style={{ gap: 0 }}>
              <DashRow
                icon="pulse"
                tint={color.accent.recovery}
                label="Variabilidad cardiaca"
                value={night?.hrv != null ? `${Math.round(night.hrv)} ms` : '–'}
                avg={vital('hrv')?.baseline ? `${Math.round(vital('hrv')!.baseline!.mean)} ms` : undefined}
                better={1}
                diff={
                  night?.hrv != null && vital('hrv')?.baseline
                    ? Math.round(night.hrv) - Math.round(vital('hrv')!.baseline!.mean)
                    : null
                }
              />
              <DashRow
                icon="heart"
                tint={color.accent.heart}
                label="FC en reposo"
                value={night?.rhr != null ? `${Math.round(night.rhr)} lpm` : '–'}
                avg={vital('rhr')?.baseline ? `${Math.round(vital('rhr')!.baseline!.mean)} lpm` : undefined}
                better={-1}
                diff={
                  night?.rhr != null && vital('rhr')?.baseline
                    ? Math.round(night.rhr) - Math.round(vital('rhr')!.baseline!.mean)
                    : null
                }
              />
              <DashRow
                icon="walk"
                tint={color.accent.steps}
                label="Pasos"
                value={todayRow?.steps != null ? todayRow.steps.toLocaleString('es') : '–'}
                avg={data?.avg.steps != null ? Math.round(data.avg.steps).toLocaleString('es') : undefined}
                better={1}
                diff={todayRow?.steps != null && data?.avg.steps != null ? todayRow.steps - data.avg.steps : null}
              />
              <DashRow
                icon="moon"
                tint={color.accent.sleep}
                label="Rendimiento del sueño"
                value={
                  night?.sleep_min && night.sleep_need_min
                    ? `${Math.round((night.sleep_min / night.sleep_need_min) * 100)}%`
                    : '–'
                }
                avg={data?.avg.sleepPerf != null ? `${Math.round(data.avg.sleepPerf * 100)}%` : undefined}
                better={1}
                diff={
                  night?.sleep_min && night.sleep_need_min && data?.avg.sleepPerf != null
                    ? Math.round((night.sleep_min / night.sleep_need_min) * 100) - Math.round(data.avg.sleepPerf * 100)
                    : null
                }
              />
              <DashRow
                icon="sun"
                tint={color.accent.strain}
                label="Temperatura"
                value={
                  night?.temp_dev != null
                    ? `${Math.abs(night.temp_dev) < 0.05 ? '' : night.temp_dev > 0 ? '+' : '−'}${Math.abs(night.temp_dev).toFixed(1)} °C`
                    : '–'
                }
                avg="vs tu media"
                last
              />
            </Glass>
            <Text variant="caption" tone="tertiary" style={{ paddingHorizontal: space[1] }}>
              Abajo, tu promedio de 30 días.
            </Text>
          </View>

          <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
            {sync.status === 'syncing'
              ? 'Sincronizando…'
              : sync.last
                ? `Sincronizado ${ago(sync.last.at)}${connected ? ' · desliza para actualizar' : ''}`
                : 'Desliza hacia abajo para sincronizar'}
          </Text>
        </>
      )}
      <Disclaimer />
    </Screen>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  headerCenter: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  rings: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space[1] },
  review: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingHorizontal: space[4],
    height: 56,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  heartBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  tag: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  check: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  ringCell: { alignItems: 'center', gap: space[2], flex: 1 },
});
