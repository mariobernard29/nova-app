import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Defs, Line, Pattern, Rect } from 'react-native-svg';

import { NovaBackground } from '../../modules/nova-background';
import {
  daysLabel,
  fmtClock,
  fmtIn,
  FALL_ASLEEP_MIN,
  fromMinutes,
  REMINDER_LEAD_MIN,
  toMinutes,
  nextWake,
  suggestedBedtime,
  windowStart,
  WINDOW_OPTIONS,
} from '@/features/alarms/plan';
import { fmtDuration } from '@/features/scores/labels';
import { useNow } from '@/lib/useNow';
import { planNeedMin, useAlarms } from '@/stores/alarmStore';
import { useBackground } from '@/stores/backgroundStore';
import { useProfile } from '@/stores/profileStore';
import { color, space, themed } from '@/theme/tokens';
import { ScreenHeader } from '@/ui/blocks';
import { Glass, glass } from '@/ui/glass';
import { Icon } from '@/ui/icons';
import { Section, SettingRow, Toggle } from '@/ui/list';
import { Button, haptic, Screen, Text } from '@/ui/primitives';
import { DayChips, TimePicker } from '@/ui/TimePicker';

/** Hatched "time in bed" bar with the two ends marked and the duration in the middle. */
function TimeInBedBar({ minutes }: { minutes: number }) {
  return (
    <View style={{ height: 44, justifyContent: 'center' }}>
      <View style={{ height: 14, borderRadius: 7, overflow: 'hidden', marginHorizontal: 6 }}>
        <Svg width="100%" height={14}>
          <Defs>
            <Pattern id="bedHatch" patternUnits="userSpaceOnUse" width={6} height={6} patternTransform="rotate(45)">
              <Line x1={0} y1={0} x2={0} y2={6} stroke={color.text.secondary} strokeWidth={2} />
            </Pattern>
          </Defs>
          <Rect x={0} y={0} width="100%" height={14} fill="url(#bedHatch)" opacity={0.55} />
        </Svg>
      </View>
      <View style={[s.end, { left: 0 }]} />
      <View style={[s.end, { right: 0 }]} />
      <View style={s.durationPill}>
        <Text style={{ fontWeight: '700', fontSize: 16, color: color.text.primary, fontVariant: ['tabular-nums'] }}>
          {Math.floor(minutes / 60)}:{String(minutes % 60).padStart(2, '0')}
        </Text>
      </View>
    </View>
  );
}

/** Sleep planner: when to go to bed for your sleep goal, and a wake-up that rings in light sleep. */
export default function SleepPlannerScreen() {
  const store = useAlarms();
  const bg = useBackground();
  const goal = useProfile((p) => p.profile?.sleepGoalMin ?? 480);
  const [editWake, setEditWake] = useState(false);
  const plan = store.plan;
  const need = planNeedMin();
  const bed = suggestedBedtime(plan.wake, need);
  const inBed = need + FALL_ASLEEP_MIN;
  const now = useNow();
  const next = nextWake(plan, new Date(now));

  useEffect(() => {
    void store.load();
    // Back from the system "Alarms & reminders" screen: re-check the permission and re-schedule.
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        store.refreshExact();
        void store.applySchedules();
      }
    });
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch: Parameters<typeof store.setPlan>[0]) => void store.setPlan(patch);

  return (
    <Screen>
      <ScreenHeader
        title="Planificador de sueño"
        right={<Toggle value={plan.enabled} onChange={(enabled) => set({ enabled })} label="Planificador de sueño" />}
      />

      <View style={{ alignItems: 'center', gap: space[2], paddingHorizontal: space[2] }}>
        <Icon name="bed" size={28} tint={color.accent.sleep} />
        <Text variant="h2" style={{ textAlign: 'center' }}>
          Acuéstate a las {fmtClock(bed)} para dormir {fmtDuration(need)} y despertar a las {fmtClock(plan.wake)}.
        </Text>
        {next && plan.enabled && (
          <Text variant="label" tone="secondary">
            Próxima alarma {fmtIn(next.wake.getTime() - now)}
          </Text>
        )}
      </View>

      <Glass style={{ gap: space[4] }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Text style={s.bigTime}>{fmtClock(bed)}</Text>
            <Text variant="caption" style={s.cap}>
              ACUÉSTATE
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Hora de despertar ${fmtClock(plan.wake)}. Cambiar`}
            onPress={() => {
              haptic.light();
              setEditWake((v) => !v);
            }}
            style={{ flex: 1, alignItems: 'flex-end' }}>
            <Text style={[s.bigTime, { textDecorationLine: 'underline', textDecorationColor: color.text.tertiary }]}>
              {fmtClock(plan.wake)}
            </Text>
            <Text variant="caption" numberOfLines={1} style={[s.cap, { textAlign: 'right' }]}>
              {plan.windowMin ? 'DESPIERTA A MÁS TARDAR' : 'DESPIERTA'}
            </Text>
          </Pressable>
        </View>
        <TimeInBedBar minutes={inBed} />
        <Text variant="caption" tone="tertiary" style={{ textAlign: 'center', marginTop: -space[2] }}>
          TIEMPO EN CAMA · meta de sueño {fmtDuration(goal)} + {FALL_ASLEEP_MIN} min para dormirte
        </Text>
        {editWake && (
          <View style={{ gap: space[2] }}>
            <TimePicker value={plan.wake} onChange={(wake) => set({ wake })} />
            <Button title="Listo" kind="secondary" onPress={() => setEditWake(false)} />
          </View>
        )}
      </Glass>

      <Section title="Despertar inteligente">
        <View style={{ padding: space[4], gap: space[3] }}>
          <View style={{ flexDirection: 'row', gap: space[2] }}>
            {WINDOW_OPTIONS.map((m) => {
              const on = plan.windowMin === m;
              return (
                <Pressable
                  key={m}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    haptic.selection();
                    set({ windowMin: m });
                  }}
                  style={[s.chip, on && { backgroundColor: color.text.primary, borderColor: color.text.primary }]}>
                  <Text variant="label" style={{ fontWeight: '700', color: on ? color.bg.base : color.text.secondary }}>
                    {m === 0 ? 'Exacto' : `${m} min`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text variant="label" tone="secondary">
            {plan.windowMin
              ? `Te despertamos entre las ${fmtClock(windowStart(plan))} y las ${fmtClock(plan.wake)}, en cuanto tu pulsera detecte sueño ligero (más movimiento y un pulso más alto). Si no lo detecta, suena a las ${fmtClock(plan.wake)}.`
              : `La alarma suena exactamente a las ${fmtClock(plan.wake)}.`}
          </Text>
          {plan.windowMin > 0 && Platform.OS === 'ios' && (
            <Text variant="caption" tone="tertiary">
              En iPhone, el sistema no deja que la app vigile tu sueño en segundo plano: tu pulsera vibrará a las{' '}
              {fmtClock(plan.wake)}.
            </Text>
          )}
        </View>
      </Section>

      <Section title="Alarma">
        <SettingRow
          icon="vibrate"
          title="Vibrar mi pulsera"
          subtitle="Apágala con el botón de la pulsera"
          right={<Toggle value={plan.bandAlarm} onChange={(bandAlarm) => set({ bandAlarm })} label="Vibrar mi pulsera" />}
        />
        <SettingRow
          icon="phone"
          title="Sonar el teléfono"
          subtitle={Platform.OS === 'ios' ? 'Notificación con sonido' : 'Como alarma, aunque esté en silencio'}
          right={<Toggle value={plan.phoneSound} onChange={(phoneSound) => set({ phoneSound })} label="Sonar el teléfono" />}
        />
        <View style={{ padding: space[4], gap: space[2] }}>
          <Text variant="label" tone="secondary">
            Días · {daysLabel(plan.days)}
          </Text>
          <DayChips days={plan.days} onChange={(days) => set({ days })} />
        </View>
      </Section>

      <Section title="Antes de dormir">
        <SettingRow
          icon="bell"
          title="Recordarme la hora de dormir"
          subtitle={`A las ${fmtClock(fromMinutes(toMinutes(bed) - REMINDER_LEAD_MIN))}, ${REMINDER_LEAD_MIN} min antes`}
          right={
            <Toggle
              value={plan.bedtimeReminder}
              onChange={(bedtimeReminder) => set({ bedtimeReminder })}
              label="Recordatorio de hora de dormir"
            />
          }
        />
        <SettingRow icon="moon" title="Meta de sueño" value={fmtDuration(goal)} onPress={() => router.push('/profile')} last />
      </Section>

      {plan.enabled && Platform.OS === 'android' && !store.exactAllowed && (plan.phoneSound || plan.windowMin > 0) && (
        <Glass style={{ gap: space[2] }}>
          <Text variant="title">Permite las alarmas</Text>
          <Text variant="label" tone="secondary">
            Para que el teléfono suene a tiempo, activa “Alarmas y recordatorios” para NŌVA.
          </Text>
          <Button title="Abrir ajustes" kind="secondary" onPress={() => NovaBackground.openExactAlarmSettings()} />
        </Glass>
      )}
      {plan.enabled && plan.windowMin > 0 && bg.supported && !bg.enabled && (
        <Glass style={{ gap: space[2] }}>
          <Text variant="title">Activa la sincronización en segundo plano</Text>
          <Text variant="label" tone="secondary">
            El despertar inteligente necesita hablar con tu pulsera mientras duermes.
          </Text>
          <Button title="Activar" kind="secondary" onPress={() => void bg.setEnabled(true)} />
        </Glass>
      )}
    </Screen>
  );
}

const s = themed(() =>
  StyleSheet.create({
    bigTime: { fontSize: 34, lineHeight: 40, fontWeight: '700', color: color.text.primary, fontVariant: ['tabular-nums'] },
    cap: { fontWeight: '500', color: color.text.secondary, fontSize: 12 },
    end: {
      position: 'absolute',
      top: 12,
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: color.bg.base,
      borderWidth: 2,
      borderColor: color.text.primary,
    },
    durationPill: {
      position: 'absolute',
      alignSelf: 'center',
      paddingHorizontal: 14,
      height: 32,
      borderRadius: 16,
      justifyContent: 'center',
      backgroundColor: color.bg.elevated,
      borderWidth: 1.5,
      borderColor: color.text.primary,
    },
    chip: {
      flex: 1,
      height: 40,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: glass.fillStrong,
      borderWidth: 1,
      borderColor: glass.rim,
    },
  }),
);
