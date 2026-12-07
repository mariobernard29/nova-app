import { router, type Href } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { MetricsRepo } from '@/db/metricsRepo';
import { ago } from '@/features/device/status';
import { vitalsFor, type Vital } from '@/features/scores/health';
import { sleepSummary } from '@/features/data/summary';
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
import { Disclaimer } from '@/ui/blocks';
import { Glass, glass } from '@/ui/glass';
import { useNutritionDay } from '@/features/nutrition/useEnergyDay';
import { useTodaySteps } from '@/stores/liveActivityStore';
import { Icon, type IconName } from '@/ui/icons';
import { Button, Card, Screen, Text } from '@/ui/primitives';
import { ScoreRing } from '@/ui/ScoreRing';
import { HeartArt, ParticleOrb, StressGauge } from '@/ui/visuals';
import { Wordmark } from '@/ui/Wordmark';

const greeting = (h: number) => (h < 6 ? 'Buenas noches' : h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches');

const hhmm = (sec: number) => new Date(sec * 1000).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
const hm = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;

/** Today's steps: a blue pill with the count and a bar that fills toward the daily goal. */
function StepsActivity({ steps, goal }: { steps: number; goal: number }) {
  const pct = goal > 0 ? Math.min(1, steps / goal) : 0;
  const blue = color.state.info;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Pasos: ${steps} de ${goal}`}
      onPress={() => router.push('/activity' as Href)}
      style={[s.activity, { backgroundColor: glass.fill, flexDirection: 'column', alignItems: 'stretch', gap: space[2] }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <View style={[s.activityPill, { backgroundColor: blue }]}>
          <Icon name="walk" size={16} tint="#FFFFFF" />
          <Text style={{ color: '#FFFFFF', fontWeight: '700', fontVariant: ['tabular-nums'] }}>{steps.toLocaleString('es')}</Text>
        </View>
        <Text variant="caption" style={{ flex: 1, fontWeight: '700', letterSpacing: 1.2 }}>
          PASOS
        </Text>
        <Text variant="caption" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
          {pct >= 1 ? '¡Meta cumplida!' : `Meta ${goal.toLocaleString('es')}`}
        </Text>
      </View>
      <View
        style={{
          height: 6,
          borderRadius: 3,
          backgroundColor: glass.track,
          overflow: 'hidden',
          marginHorizontal: 4,
          marginBottom: 2,
        }}>
        <View style={{ width: `${Math.round(pct * 100)}%`, height: '100%', borderRadius: 3, backgroundColor: blue }} />
      </View>
    </Pressable>
  );
}

/** Today's food: an orange pill with kcal eaten and the balance against what you burned so far. */
function FoodActivity({ date }: { date: string }) {
  const { data } = useNutritionDay(date);
  const e = data?.energy;
  const orange = color.accent.strain;
  const label =
    !e || e.consumed === 0
      ? 'Registra tu comida'
      : `${e.balance < 0 ? 'Déficit' : 'Superávit'} ${Math.abs(e.balance).toLocaleString('es')}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Comida: ${e?.consumed ?? 0} kilocalorías. ${label}`}
      onPress={() => router.push('/food' as Href)}
      style={[s.activity, { backgroundColor: glass.fill }]}>
      <View style={[s.activityPill, { backgroundColor: orange }]}>
        <Icon name="food" size={15} tint="#FFFFFF" />
        <Text style={{ color: '#FFFFFF', fontWeight: '700', fontVariant: ['tabular-nums'] }}>
          {(e?.consumed ?? 0).toLocaleString('es')}
        </Text>
      </View>
      <Text variant="caption" style={{ flex: 1, fontWeight: '700', letterSpacing: 1.2 }}>
        COMIDA
      </Text>
      <Text variant="caption" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
        {label}
      </Text>
    </Pressable>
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
  label,
  value,
  avg,
  better,
  diff,
  last,
}: {
  icon: IconName;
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
      <Icon name={icon} size={18} tint={color.text.tertiary} />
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

const VITAL_META: Record<'rhr' | 'hrv' | 'spo2' | 'temp', { short: string; icon: IconName }> = {
  rhr: { short: 'FC REP', icon: 'heart' },
  hrv: { short: 'VFC', icon: 'pulse' },
  spo2: { short: 'SpO₂', icon: 'drop' },
  temp: { short: 'TEMP', icon: 'sun' },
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
                <Icon name={VITAL_META[v.key].icon} size={20} tint={color.text.primary} />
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
      lastHr: hr.at(-1) ?? null,
      stressNow: stress.at(-1)?.value ?? null,
      stressAvg: stress.length ? Math.round(stress.reduce((x, y) => x + y.value, 0) / stress.length) : null,
      sleep: latestNight ? sleepSummary(latestNight) : null,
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
      {/* Header: profile · centered wordmark (the band and its battery live in the tab bar) */}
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
        <View style={{ width: 40 }} />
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
            <Icon name="moon" size={20} tint={color.text.secondary} />
            <Text variant="title" style={{ flex: 1 }}>
              Tu día en resumen
            </Text>
            <Icon name="chevron" size={18} tint={color.text.secondary} />
          </Pressable>

          {/* Today's activities */}
          <Glass padding={16} style={{ gap: space[3] }}>
            <Eyebrow>Actividades de hoy</Eyebrow>
            {sleep ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/sleep')}
                style={[s.activity, { backgroundColor: glass.fill }]}>
                <View style={[s.activityPill, { backgroundColor: color.accent.sleep }]}>
                  <Icon name="moon" size={15} tint="#FFFFFF" />
                  <Text style={{ color: '#FFFFFF', fontWeight: '700', fontVariant: ['tabular-nums'] }}>
                    {hm(sleep.asleepMin)}
                  </Text>
                </View>
                <Text variant="caption" style={{ flex: 1, fontWeight: '700', letterSpacing: 1.2 }}>
                  SUEÑO
                </Text>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text variant="caption" tone="secondary">
                    {hhmm(sleep.startTs)}
                  </Text>
                  <Text variant="caption" tone="secondary">
                    {hhmm(sleep.endTs)}
                  </Text>
                </View>
              </Pressable>
            ) : null}
            <StepsActivity steps={liveSteps} goal={stepsGoal} />
            <FoodActivity date={localDateOf(now)} />
            <View style={{ flexDirection: 'row', gap: space[2] }}>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/live-hr')}
                style={[s.actionBtn, { borderColor: glass.rim }]}>
                <Text variant="caption" style={{ fontWeight: '700', letterSpacing: 1 }}>
                  ＋ MEDIR FC
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/live-hr')}
                style={[s.actionBtn, { borderColor: glass.rim }]}>
                <Text variant="caption" style={{ fontWeight: '700', letterSpacing: 1 }}>
                  ◷ SESIÓN EN VIVO
                </Text>
              </Pressable>
            </View>
          </Glass>

          {/* Heart */}
          <Pressable accessibilityRole="button" onPress={() => router.push('/health')}>
            <Glass padding={18} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
              <View style={{ flex: 1, gap: space[2] }}>
                <Eyebrow right={<Icon name="chevron" size={14} tint={color.text.tertiary} />}>Corazón</Eyebrow>
                <View>
                  <Text variant="caption" tone="tertiary" style={{ letterSpacing: 1 }}>
                    FC EN REPOSO
                  </Text>
                  <Text variant="h2" style={{ fontVariant: ['tabular-nums'] }}>
                    {night?.rhr != null ? `${Math.round(night.rhr)} lpm` : '–'}
                  </Text>
                </View>
                <View style={[s.tag, { backgroundColor: glass.fill }]}>
                  <Text variant="caption" style={{ color: color.state.success, fontWeight: '600' }}>
                    {data?.lastHr ? `Última lectura ${data.lastHr.bpm} lpm · ${hhmm(data.lastHr.ts)}` : 'Sin lecturas hoy'}
                  </Text>
                </View>
              </View>
              <HeartArt size={84} />
            </Glass>
          </Pressable>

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
                icon="activity"
                label="Pasos"
                value={todayRow?.steps != null ? todayRow.steps.toLocaleString('es') : '–'}
                avg={data?.avg.steps != null ? Math.round(data.avg.steps).toLocaleString('es') : undefined}
                better={1}
                diff={todayRow?.steps != null && data?.avg.steps != null ? todayRow.steps - data.avg.steps : null}
              />
              <DashRow
                icon="moon"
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
    width: 40,
    height: 40,
    borderRadius: 20,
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
  activity: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: 8, paddingRight: 12, borderRadius: 14 },
  activityPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 36, borderRadius: 10 },
  actionBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tag: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  check: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  ringCell: { alignItems: 'center', gap: space[2], flex: 1 },
});
