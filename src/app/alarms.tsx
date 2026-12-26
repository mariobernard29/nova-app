import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';

import { useNow } from '@/lib/useNow';
import { Alert, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { daysLabel, fmtClock, fmtIn, nextOccurrence, windowStart, type UserAlarm } from '@/features/alarms/plan';
import { MAX_BAND_ALARMS } from '@/protocol';
import { newAlarmId, useAlarms } from '@/stores/alarmStore';
import { useDevice } from '@/stores/deviceStore';
import { color, radius, space, themed } from '@/theme/tokens';
import { ScreenHeader } from '@/ui/blocks';
import { Glass, glass } from '@/ui/glass';
import { Icon } from '@/ui/icons';
import { Section, SettingRow, Toggle } from '@/ui/list';
import { Button, haptic, Screen, Text } from '@/ui/primitives';
import { DayChips, TimePicker } from '@/ui/TimePicker';

const blank = (): UserAlarm => ({ id: newAlarmId(), enabled: true, hour: 7, minute: 0, days: [0, 1, 2, 3, 4], label: '' });

function AlarmSheet({ alarm, onClose }: { alarm: UserAlarm | null; onClose: () => void }) {
  const store = useAlarms();
  const [draft, setDraft] = useState<UserAlarm | null>(alarm);
  const now = useNow();
  if (!draft) return null;
  const isNew = !store.alarms.some((a) => a.id === draft.id);
  const at = nextOccurrence(draft, draft.days, new Date(now));

  const remove = () => {
    const go = () => {
      void store.removeAlarm(draft.id);
      onClose();
    };
    if (Platform.OS === 'web') return go();
    Alert.alert('¿Eliminar esta alarma?', undefined, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: go },
    ]);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.5)' }]}
        onPress={onClose}
        accessibilityLabel="Cerrar"
      />
      <View style={s.sheet}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={10}>
            <Text variant="label" tone="secondary">
              Cancelar
            </Text>
          </Pressable>
          <Text variant="title">{isNew ? 'Nueva alarma' : 'Editar alarma'}</Text>
          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => {
              haptic.success();
              void store.saveAlarm({ ...draft, enabled: true });
              onClose();
            }}>
            <Text variant="label" style={{ color: color.state.success, fontWeight: '700' }}>
              Guardar
            </Text>
          </Pressable>
        </View>

        <TimePicker value={draft} onChange={(c) => setDraft({ ...draft, ...c })} />
        {at && (
          <Text variant="caption" tone="tertiary" style={{ textAlign: 'center', marginTop: -space[2] }}>
            Sonará {fmtIn(at.getTime() - now)}
          </Text>
        )}

        <View style={{ gap: space[2] }}>
          <Text variant="label" tone="secondary">
            Repetir · {daysLabel(draft.days)}
          </Text>
          <DayChips days={draft.days} onChange={(days) => setDraft({ ...draft, days })} />
        </View>

        <View style={{ gap: space[1] }}>
          <Text variant="label" tone="secondary">
            Nombre (opcional)
          </Text>
          <TextInput
            value={draft.label}
            onChangeText={(label) => setDraft({ ...draft, label: label.slice(0, 20) })}
            placeholder="Por ejemplo: Gym"
            placeholderTextColor={color.text.tertiary}
            accessibilityLabel="Nombre de la alarma"
            style={s.input}
          />
        </View>

        {!isNew && <Button title="Eliminar alarma" kind="ghost" onPress={remove} />}
      </View>
    </Modal>
  );
}

/** Band alarms: they vibrate on the band at the set time; its side button silences them. */
export default function AlarmsScreen() {
  const store = useAlarms();
  const connected = useDevice((d) => d.status === 'connected');
  const [editing, setEditing] = useState<UserAlarm | null>(null);
  const [tested, setTested] = useState<boolean | null>(null);

  useEffect(() => {
    void store.load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const sorted = [...store.alarms].sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
  const full = store.alarms.length + (store.plan.enabled && store.plan.bandAlarm ? 1 : 0) >= MAX_BAND_ALARMS;

  return (
    <Screen>
      <ScreenHeader
        title="Alarmas"
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Nueva alarma"
            disabled={full}
            onPress={() => setEditing(blank())}
            style={[s.addBtn, { opacity: full ? 0.4 : 1 }]}>
            <Icon name="plus" size={20} tint={color.text.primary} />
          </Pressable>
        }
      />

      <Glass style={{ flexDirection: 'row', gap: space[3], alignItems: 'center' }}>
        <Icon name="vibrate" size={22} tint={color.text.primary} />
        <Text variant="label" tone="secondary" style={{ flex: 1 }}>
          Tu Nova Band vibra a la hora de cada alarma, aunque el teléfono esté lejos o apagado. Presiona su botón para apagarla.
        </Text>
      </Glass>

      {sorted.length === 0 ? (
        <Glass style={{ alignItems: 'center', gap: space[3], paddingVertical: space[8] }}>
          <Icon name="alarm" size={36} tint={color.text.tertiary} />
          <Text variant="title">Sin alarmas</Text>
          <Button title="Nueva alarma" onPress={() => setEditing(blank())} />
        </Glass>
      ) : (
        <Section title="Tus alarmas">
          {sorted.map((a, i) => (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              accessibilityLabel={`Alarma ${fmtClock(a)}, ${daysLabel(a.days)}${a.label ? `, ${a.label}` : ''}`}
              onPress={() => setEditing(a)}
              style={[
                s.alarm,
                i < sorted.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.border.subtle },
              ]}>
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    fontSize: 40,
                    lineHeight: 46,
                    fontWeight: '700',
                    fontVariant: ['tabular-nums'],
                    color: a.enabled ? color.text.primary : color.text.tertiary,
                  }}>
                  {fmtClock(a)}
                </Text>
                <Text variant="caption" tone={a.enabled ? 'secondary' : 'tertiary'}>
                  {[a.label, daysLabel(a.days)].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <Toggle value={a.enabled} onChange={(v) => void store.toggleAlarm(a.id, v)} label={`Alarma ${fmtClock(a)}`} />
            </Pressable>
          ))}
        </Section>
      )}

      <Section title="Despertar">
        <SettingRow
          icon="bed"
          title="Planificador de sueño"
          subtitle={
            store.plan.enabled
              ? `${store.plan.windowMin ? `Entre ${fmtClock(windowStart(store.plan))} y ` : ''}${fmtClock(store.plan.wake)} · ${daysLabel(store.plan.days)}`
              : 'Despierta en tu sueño más ligero'
          }
          value={store.plan.enabled ? 'Activo' : undefined}
          onPress={() => router.push('/sleep-planner' as Href)}
          last
        />
      </Section>

      <View style={{ gap: space[2] }}>
        <Button
          title={
            store.testing && store.testAt
              ? `Vibrará a las ${fmtClock({ hour: new Date(store.testAt).getHours(), minute: new Date(store.testAt).getMinutes() })}…`
              : 'Probar en mi pulsera'
          }
          kind="secondary"
          disabled={!connected || store.testing}
          onPress={() => void store.testBand().then(setTested)}
        />
        <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
          {!connected
            ? 'Conecta tu pulsera para enviarle las alarmas.'
            : tested === false
              ? 'No pudimos enviar la prueba. Revisa la conexión.'
              : store.band === 'error'
                ? 'Tu pulsera no confirmó las alarmas. Inténtalo de nuevo.'
                : store.band === 'ok'
                  ? 'Alarmas guardadas en tu pulsera.'
                  : 'Las alarmas se guardan en tu pulsera al conectarse.'}
        </Text>
        {store.testReport && (
          <Text variant="caption" tone="secondary" style={{ textAlign: 'center' }}>
            {store.testReport}
          </Text>
        )}
      </View>

      <AlarmSheet key={editing?.id ?? 'none'} alarm={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

const s = themed(() =>
  StyleSheet.create({
    sheet: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      gap: space[5],
      padding: space[5],
      paddingBottom: space[10],
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: color.bg.elevated,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: color.border.default,
    },
    input: {
      height: 48,
      borderRadius: radius.chip + 2,
      paddingHorizontal: space[4],
      color: color.text.primary,
      backgroundColor: glass.fillStrong,
      borderWidth: 1,
      borderColor: glass.rim,
      fontSize: 16,
    },
    alarm: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[4], paddingVertical: space[3], gap: space[3] },
    addBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: glass.fillStrong,
      borderWidth: 1,
      borderColor: glass.rim,
    },
  }),
);
