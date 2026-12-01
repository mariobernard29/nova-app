import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { HABITS, JournalRepo, type HabitKey, type JournalEntry } from '@/db/journalRepo';
import { useHealthData } from '@/features/scores/useHealthData';
import { addDays, localDateOf, localTimeMs } from '@/lib/dates';
import { useSync } from '@/stores/syncStore';
import { color, radius, space } from '@/theme/tokens';
import { haptic, Screen, Text } from '@/ui/primitives';

const MOODS = [
  { v: 1, emoji: '😴', label: 'Cansado' },
  { v: 2, emoji: '😐', label: 'Normal' },
  { v: 3, emoji: '🙂', label: 'Bien' },
  { v: 4, emoji: '😄', label: 'Genial' },
] as const;

/** Journal: how you feel + habits + notes per day; later correlated with Recovery and Sleep. */
export default function JournalScreen() {
  const today = localDateOf(new Date());
  const [date, setDate] = useState(today);
  const repo = useSync((s) => s.repo);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const { data } = useHealthData((r) => new JournalRepo(r.db).datesWithEntries(days[0], today), [date]);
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
    <Screen>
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
              style={[s.day, active && { backgroundColor: color.surface[3], borderColor: color.border.default }]}>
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
              style={[s.mood, active && { borderColor: color.brand[300], backgroundColor: color.surface[2] }]}>
              <Text style={{ fontSize: 28 }}>{m.emoji}</Text>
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
              style={[s.chip, on && { backgroundColor: color.brand[500], borderColor: color.brand[500] }]}>
              <Text variant="label">{h.label}</Text>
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
        Se guarda automáticamente y solo en este teléfono. Más adelante relacionaremos tus hábitos con tu Recovery y tu sueño.
      </Text>
    </Screen>
  );
}

const s = StyleSheet.create({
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
    backgroundColor: color.surface[1],
    borderWidth: 1,
    borderColor: color.border.subtle,
  },
  chip: {
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    borderRadius: radius.pill,
    backgroundColor: color.surface[1],
    borderWidth: 1,
    borderColor: color.border.default,
  },
  notes: {
    minHeight: 110,
    padding: space[4],
    borderRadius: radius.row,
    backgroundColor: color.surface[1],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.border.default,
    color: color.text.primary,
    fontSize: 16,
    textAlignVertical: 'top',
  },
});
