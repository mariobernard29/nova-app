import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { NutritionRepo } from '@/db/nutritionRepo';
import { openEntry, openScan, openSearch } from '@/features/nutrition/nav';
import { defaultMeal, fmtKcal, useNutritionDay } from '@/features/nutrition/useEnergyDay';
import { addDays, localDateOf } from '@/lib/dates';
import { macroSplit, sumNutrients } from '@/nutrition/portion';
import type { EnergyDay } from '@/nutrition/energy';
import { MEALS, type FoodEntry } from '@/nutrition/types';
import { useNutrition } from '@/stores/nutritionStore';
import { useSync } from '@/stores/syncStore';
import { color, radius, space } from '@/theme/tokens';
import { Glass, glass } from '@/ui/glass';
import { Icon } from '@/ui/icons';
import { Card, haptic, Screen, Text } from '@/ui/primitives';
import { ScoreRing } from '@/ui/ScoreRing';

const MACROS = [
  { key: 'protein', label: 'Proteína', tint: '#7FB2FF' },
  { key: 'carbs', label: 'Carbohidratos', tint: '#E8C468' },
  { key: 'fat', label: 'Grasa', tint: '#F2994A' },
] as const;

function dayLabel(date: string, today: string) {
  if (date === today) return 'Hoy';
  if (date === addDays(today, -1)) return 'Ayer';
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'short' });
}

/** Comida: food log by meal, calories vs goal and the energy balance against what you burned. */
export default function FoodScreen() {
  const today = localDateOf(new Date());
  const [date, setDate] = useState(today);
  const { data, error } = useNutritionDay(date);
  const repoOf = useSync((s) => s.repo);
  const bump = useNutrition((s) => s.bump);
  const meal = date === today ? defaultMeal() : 'lunch';
  const e = data?.energy ?? null;
  const split = data ? macroSplit(data.totals) : null;

  const remove = (entry: FoodEntry) =>
    Alert.alert('Quitar alimento', `¿Quitar "${entry.name}" de tu registro?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Quitar',
        style: 'destructive',
        onPress: () =>
          void repoOf().then((r) => {
            new NutritionRepo(r.db).softDelete(entry.id);
            haptic.light();
            bump();
          }),
      },
    ]);

  return (
    <Screen tabBar>
      <Text variant="h1" accessibilityRole="header">
        Comida
      </Text>

      <View style={s.dayRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Día anterior"
          hitSlop={10}
          onPress={() => setDate(addDays(date, -1))}>
          <Icon name="back" size={22} tint={color.text.secondary} />
        </Pressable>
        <Text variant="title" style={{ textTransform: 'capitalize' }}>
          {dayLabel(date, today)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Día siguiente"
          hitSlop={10}
          disabled={date >= today}
          onPress={() => setDate(addDays(date, 1))}
          style={{ opacity: date >= today ? 0.25 : 1 }}>
          <Icon name="chevron" size={22} tint={color.text.secondary} />
        </Pressable>
      </View>

      {error && (
        <Text variant="caption" tone="warning">
          {error}
        </Text>
      )}

      <Card>
        <View style={{ alignItems: 'center' }}>
          <ScoreRing
            value={data ? data.totals.kcal : null}
            max={e?.target ?? 2000}
            size="md"
            tint={e && data && data.totals.kcal > e.target ? color.state.warning : color.accent.recovery}
            format={(v) => fmtKcal(v)}
            label="kcal consumidas"
            caption={e ? `Meta ${fmtKcal(e.target)}` : undefined}
          />
          {e && (
            <Text variant="label" tone="secondary" style={{ marginTop: space[2] }}>
              {e.remaining >= 0 ? `Te quedan ${fmtKcal(e.remaining)} kcal` : `${fmtKcal(-e.remaining)} kcal sobre tu meta`}
            </Text>
          )}
          {e?.floored && (
            <Text variant="caption" tone="tertiary" style={{ textAlign: 'center', marginTop: space[1] }}>
              Tu meta no baja de tu metabolismo basal ({fmtKcal(e.bmr)} kcal) para que el déficit sea seguro.
            </Text>
          )}
        </View>
      </Card>

      {e && <BalanceCard e={e} isToday={date === today} />}

      {data && (
        <Card>
          <Text variant="overline" tone="secondary">
            Macronutrientes
          </Text>
          {MACROS.map((m) => (
            <View key={m.key} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="label">{m.label}</Text>
                <Text variant="label" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
                  {Math.round(data.totals[m.key])} g{split ? ` · ${Math.round(split[m.key] * 100)} %` : ''}
                </Text>
              </View>
              <View style={[s.track, { backgroundColor: glass.track }]}>
                <View
                  style={{
                    width: `${(split?.[m.key] ?? 0) * 100}%`,
                    height: '100%',
                    backgroundColor: m.tint,
                    borderRadius: radius.pill,
                  }}
                />
              </View>
            </View>
          ))}
        </Card>
      )}

      <View style={{ flexDirection: 'row', gap: space[3] }}>
        <ActionButton icon="scan" label="Escanear" onPress={() => openScan(date, meal)} />
        <ActionButton icon="search" label="Buscar alimento" onPress={() => openSearch(date, meal)} />
      </View>

      {MEALS.map((m) => {
        const items = data?.entries.filter((x) => x.meal === m.key) ?? [];
        const total = sumNutrients(items).kcal;
        return (
          <Glass key={m.key} padding={0} radius={22}>
            <View style={s.mealHead}>
              <Text variant="title" style={{ flex: 1 }}>
                {m.label}
              </Text>
              <Text variant="label" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
                {items.length ? `${fmtKcal(total)} kcal` : ''}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Agregar a ${m.label}`}
                hitSlop={10}
                onPress={() => openSearch(date, m.key)}
                style={[s.addBtn, { backgroundColor: glass.fillStrong, borderColor: glass.rim }]}>
                <Icon name="plus" size={18} tint={color.icon} />
              </Pressable>
            </View>
            {items.map((x, i) => (
              <Pressable
                key={x.id}
                accessibilityRole="button"
                accessibilityLabel={`${x.name}, ${Math.round(x.grams)} gramos, ${Math.round(x.kcal)} kilocalorías. Mantén presionado para quitar.`}
                onPress={() => openEntry(x.id, x.foodId)}
                onLongPress={() => remove(x)}
                style={({ pressed }) => [
                  s.entry,
                  { opacity: pressed ? 0.6 : 1, borderTopColor: color.border.subtle },
                  i === items.length - 1 && { paddingBottom: space[4] },
                ]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="body" numberOfLines={1}>
                    {x.name}
                  </Text>
                  <Text variant="caption" tone="tertiary">
                    {Math.round(x.grams)} g · P {Math.round(x.protein)} · C {Math.round(x.carbs)} · G {Math.round(x.fat)}
                  </Text>
                </View>
                <Text variant="label" style={{ fontVariant: ['tabular-nums'] }}>
                  {fmtKcal(x.kcal)}
                </Text>
              </Pressable>
            ))}
          </Glass>
        );
      })}

      <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
        Datos de productos: Open Food Facts (ODbL). Estimaciones de bienestar, no consejo médico.
      </Text>
    </Screen>
  );
}

function BalanceCard({ e, isToday }: { e: EnergyDay; isToday: boolean }) {
  const deficit = e.balance < 0;
  const tint = deficit ? color.state.success : e.balance > 0 ? color.state.warning : color.text.primary;
  return (
    <Card>
      <Text variant="overline" tone="secondary">
        Balance {isToday ? 'hasta ahora' : 'del día'}
      </Text>
      <View style={{ flexDirection: 'row' }}>
        <Figure label="Consumido" value={fmtKcal(e.consumed)} />
        <Figure label="Quemado" value={fmtKcal(e.burned)} />
        <Figure
          label={deficit ? 'Déficit' : 'Superávit'}
          value={`${e.balance > 0 ? '+' : ''}${fmtKcal(e.balance)}`}
          tint={tint}
        />
      </View>
      <Text variant="caption" tone="tertiary">
        Quemado = metabolismo basal{isToday ? ' hasta esta hora' : ''} ({fmtKcal(e.basal)}) + calorías activas de la pulsera (
        {fmtKcal(e.active)}) + digestión ({fmtKcal(e.tef)}).
        {isToday ? ` Si sigues así, hoy gastarás al menos ${fmtKcal(e.projected)} kcal.` : ''}
      </Text>
    </Card>
  );
}

function Figure({ label, value, tint }: { label: string; value: string; tint?: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }} accessible accessibilityLabel={`${label}: ${value} kilocalorías`}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Text variant="h2" style={[{ fontVariant: ['tabular-nums'] }, tint ? { color: tint } : null]}>
        {value}
      </Text>
    </View>
  );
}

function ActionButton({ icon, label, onPress }: { icon: 'scan' | 'search'; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        haptic.light();
        onPress();
      }}
      style={({ pressed }) => [
        s.action,
        { backgroundColor: glass.fillStrong, borderColor: glass.rim, opacity: pressed ? 0.7 : 1 },
      ]}>
      <Icon name={icon} size={20} tint={color.icon} />
      <Text variant="label" style={{ fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space[1] },
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  mealHead: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[4] },
  addBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  action: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
    minHeight: 52,
    borderRadius: radius.row,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
