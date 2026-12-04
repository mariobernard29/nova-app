import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { HABITS, JournalRepo, type HabitKey, type JournalEntry } from '@/db/journalRepo';
import { MetricsRepo } from '@/db/metricsRepo';
import { habitImpacts, MIN_DAYS_EACH } from '@/features/journal/insights';
import { useHealthData } from '@/features/scores/useHealthData';
import { addDays, localDateOf, localTimeMs } from '@/lib/dates';
import { useSync } from '@/stores/syncStore';
import { color, radius, space, themed } from '@/theme/tokens';
import { glass } from '@/ui/glass';
import { Card, haptic, Screen, Text } from '@/ui/primitives';
import { ImpactBar } from '@/ui/visuals';

const MOODS = [
  { v: 1, label: 'Cansado' },
  { v: 2, label: 'Normal' },
  { v: 3, label: 'Bien' },
  { v: 4, label: 'Genial' },
] as const;

/** Four ascending bars, the first `level` lit: a quiet stand-in for mood emojis. */
function Level({ level, on }: { level: number; on: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 22 }}>
      {[1, 2, 3, 4].map((i) => (
        <View
          key={i}
          style={{
            width: 5,
            height: 6 + i * 4,
            borderRadius: 3,
            backgroundColor: i <= level ? (on ? color.accent.recovery : color.text.secondary) : glass.rim,
          }}
        />
      ))}
    </View>
  );
}

/** Journal: how you feel + habits + notes per day; later correlated with Recovery and Sleep. */
export default function JournalScreen() {
  const today = localDateOf(new Date());
  const [date, setDate] = useState(today);
  const repo = useSync((s) => s.repo);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const { data } = useHealthData((r) => new JournalRepo(r.db).datesWithEntries(days[0], today), [date]);
  const { data: impacts } = useHealthData(
    (r) => habitImpacts(new JournalRepo(r.db).all(), new MetricsRepo(r.db).range('1900-01-01', '2999-12-31')),
    [date],
  );
  const filled = new Set(data ?? []);

  const [entry, setEntry] = useState<Omit<JournalEntry, 'updatedAt'>>({ date, mood: null, notes: '', habits: [] });
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let alive = true;
    void repo().then((r) => {
      if (!alive) return;
      const e = new JournalRepo(r.db).get(date);
      setEntry(e ? { date, mood: e.mood, notes: e.notes, habits: e.habits } : { date, mood: null, notes: '', habits: [] });
    });
    return () => {
      alive = false;
    };
  }, [date, repo]);

  const update = (patch: Partial<typeof entry>, debounceMs = 0) => {
    const next = { ...entry, ...patch };
    setEntry(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void repo().then((r) => new JournalRepo(r.db).save(next)), debounceMs);
  };

  const toggleHabit = (k: HabitKey) => {
    haptic.selection();
    update({ habits: entry.habits.includes(k) ? entry.habits.filter((h) => h !== k) : [...entry.habits, k] });
  };

  return (
    <Screen tabBar>
      <Text variant="h1" accessibilityRole="header">
        Diario
      </Text>
      <View style={s.days} accessibilityRole="tablist">
        {days.map((d) => {
          const active = d === date;
          const dt = new Date(localTimeMs(d));
          return (
            <Pressable
              key={d}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={dt.toLocaleDateString('es', { weekday: 'long', day: 'numeric' })}
              onPress={() => {
                haptic.selection();
                setDate(d);
              }}
              style={[s.day, active && { backgroundColor: glass.fillStrong, borderColor: glass.rim }]}>
              <Text variant="caption" tone="secondary">
                {dt.toLocaleDateString('es', { weekday: 'narrow' }).toUpperCase()}
              </Text>
              <Text variant="title">{dt.getDate()}</Text>
              <View style={[s.dot, { backgroundColor: filled.has(d) ? color.brand[300] : 'transparent' }]} />
            </Pressable>
          );
        })}
      </View>

      <Text variant="h2">{date === today ? '¿Cómo te sientes hoy?' : '¿Cómo te sentiste?'}</Text>
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        {MOODS.map((m) => {
          const active = entry.mood === m.v;
          return (
            <Pressable
              key={m.v}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              accessibilityLabel={m.label}
              onPress={() => {
                haptic.light();
                update({ mood: active ? null : m.v });
              }}
              style={[s.mood, active && { borderColor: glass.rim, backgroundColor: glass.fillStrong }]}>
              <Level level={m.v} on={active} />
              <Text variant="caption" tone={active ? 'primary' : 'secondary'}>
                {m.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text variant="overline" tone="secondary">
        Hábitos
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {HABITS.map((h) => {
          const on = entry.habits.includes(h.key);
          return (
            <Pressable
              key={h.key}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() => toggleHabit(h.key)}
              style={[s.chip, on && { backgroundColor: color.text.primary, borderColor: color.text.primary }]}>
              <Text variant="label" style={{ color: on ? color.text.inverse : color.text.primary }}>
                {h.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text variant="overline" tone="secondary">
        Notas
      </Text>
      <TextInput
        value={entry.notes}
        onChangeText={(notes) => update({ notes }, 600)}
        placeholder="¿Algo que quieras recordar de este día?"
        placeholderTextColor={color.text.tertiary}
        multiline
        accessibilityLabel="Notas del día"
        style={s.notes}
      />
      <Text variant="caption" tone="tertiary">
        Se guarda automáticamente.
      </Text>

      <Card style={{ gap: space[3] }}>
        <Text variant="caption" style={{ fontWeight: '700', letterSpacing: 1.4, color: color.text.secondary }}>
          IMPACTO EN TU RECOVERY
        </Text>
        {impacts && impacts.length > 0 ? (
          impacts.map((h) => (
            <View key={h.key} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="caption" style={{ fontWeight: '700', letterSpacing: 0.8 }}>
                  {h.label.toUpperCase()}
                </Text>
                <Text
                  variant="caption"
                  style={{ fontWeight: '700', color: h.deltaPct >= 0 ? color.state.success : color.accent.strain }}>
                  {h.deltaPct > 0 ? '+' : ''}
                  {h.deltaPct}%
                </Text>
              </View>
              <ImpactBar id={h.key} delta={h.deltaPct} />
            </View>
          ))
        ) : (
          <Text variant="label" tone="secondary">
            Marca tus hábitos al menos {MIN_DAYS_EACH} días con y {MIN_DAYS_EACH} sin cada uno, y aquí verás cómo cambian tu
            Recovery del día siguiente.
          </Text>
        )}
      </Card>
    </Screen>
  );
}

const s = themed(() =>
  StyleSheet.create({
    days: { flexDirection: 'row', gap: space[1] },
    day: {
      flex: 1,
      alignItems: 'center',
      gap: 2,
      paddingVertical: space[2],
      borderRadius: radius.chip,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'transparent',
    },
    dot: { width: 5, height: 5, borderRadius: 3 },
    mood: {
      flex: 1,
      alignItems: 'center',
      gap: 4,
      paddingVertical: space[3],
      borderRadius: radius.row,
      backgroundColor: glass.fill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: glass.rimSoft,
    },
    chip: {
      paddingHorizontal: space[3],
      paddingVertical: space[2],
      borderRadius: radius.pill,
      backgroundColor: glass.fill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: glass.rim,
    },
    notes: {
      minHeight: 110,
      padding: space[4],
      borderRadius: radius.row,
      backgroundColor: glass.fill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: glass.rim,
      color: color.text.primary,
      fontSize: 16,
      textAlignVertical: 'top',
    },
  }),
);
