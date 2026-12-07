import * as Crypto from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { NutritionRepo } from '@/db/nutritionRepo';
import { backToLog } from '@/features/nutrition/nav';
import { defaultMeal, fmtKcal } from '@/features/nutrition/useEnergyDay';
import { localDateOf } from '@/lib/dates';
import { portion } from '@/nutrition/portion';
import { MEALS, type Food, type FoodEntry, type Meal } from '@/nutrition/types';
import { useNutrition } from '@/stores/nutritionStore';
import { useSync } from '@/stores/syncStore';
import { color, radius, space } from '@/theme/tokens';
import { ScreenHeader, SegmentedTabs } from '@/ui/blocks';
import { Button, Card, haptic, Screen, Text } from '@/ui/primitives';

type Unit = 'serving' | 'grams';

/** Per-100 g values implied by a logged entry (when its food is no longer cached). */
const per100OfEntry = (e: FoodEntry): Food['per100'] => {
  const f = e.grams > 0 ? 100 / e.grams : 0;
  return { kcal: e.kcal * f, protein: e.protein * f, carbs: e.carbs * f, fat: e.fat * f, fiber: null };
};

const parseQty = (s: string) => {
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Portion: how much of a food, for which meal; also edits an existing entry. */
export default function FoodPortionScreen() {
  const p = useLocalSearchParams<{ id: string; date?: string; meal?: Meal; entry?: string }>();
  const repoOf = useSync((s) => s.repo);
  const bump = useNutrition((s) => s.bump);
  const [food, setFood] = useState<Pick<Food, 'name' | 'brand' | 'per100' | 'serving'> | null>(null);
  const [entry, setEntry] = useState<FoodEntry | null>(null);
  const [unit, setUnit] = useState<Unit>('grams');
  const [qty, setQty] = useState('');
  const [meal, setMeal] = useState<Meal>(p.meal ?? defaultMeal());
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    void repoOf().then((r) => {
      const n = new NutritionRepo(r.db);
      const e = p.entry ? n.entry(p.entry) : null;
      const f = p.id && p.id !== 'none' ? n.food(p.id) : null;
      if (!f && !e) return setMissing(true);
      const base = f ?? { name: e!.name, brand: null, per100: per100OfEntry(e!), serving: null };
      setFood(base);
      setEntry(e);
      if (e) {
        setMeal(e.meal);
        setUnit('grams');
        setQty(String(Math.round(e.grams)));
      } else if (base.serving) {
        setUnit('serving');
        setQty('1');
      } else {
        setQty(String(Math.round((f && n.lastGrams(f.id)) || 100)));
      }
    });
  }, [p.id, p.entry, repoOf]);

  if (missing)
    return (
      <Screen>
        <ScreenHeader title="Alimento" />
        <Text tone="secondary">No encontramos este alimento.</Text>
      </Screen>
    );
  if (!food) return <Screen>{null}</Screen>;

  const grams = unit === 'serving' && food.serving ? parseQty(qty) * food.serving.grams : parseQty(qty);
  const n = portion(food, grams);

  const save = async () => {
    const r = await repoOf();
    const repo = new NutritionRepo(r.db);
    if (entry) repo.updateEntry(entry.id, { meal, grams, ...n });
    else
      repo.addEntry({
        id: Crypto.randomUUID(),
        date: p.date ?? localDateOf(new Date()),
        meal,
        foodId: p.id,
        name: food.brand ? `${food.name} (${food.brand})` : food.name,
        grams,
        ...n,
      });
    haptic.success();
    bump();
    backToLog();
  };

  const remove = async () => {
    if (!entry) return;
    const r = await repoOf();
    new NutritionRepo(r.db).softDelete(entry.id);
    haptic.light();
    bump();
    backToLog();
  };

  return (
    <Screen>
      <ScreenHeader title={entry ? 'Editar' : 'Cantidad'} />
      <View style={{ gap: 2 }}>
        <Text variant="h2">{food.name}</Text>
        <Text variant="label" tone="secondary">
          {[food.brand, `${Math.round(food.per100.kcal)} kcal por 100 g`].filter(Boolean).join(' · ')}
        </Text>
      </View>

      {food.serving && (
        <SegmentedTabs<Unit>
          options={[
            { key: 'serving', label: `Porciones (${food.serving.label})` },
            { key: 'grams', label: 'Gramos' },
          ]}
          value={unit}
          onChange={(u) => {
            if (u === unit || !food.serving) return;
            const g = grams;
            setUnit(u);
            setQty(u === 'grams' ? String(Math.round(g)) : String(Math.round((g / food.serving.grams) * 4) / 4 || 1));
          }}
        />
      )}

      <View style={[s.field, { backgroundColor: color.surface[1], borderColor: color.border.default }]}>
        <TextInput
          value={qty}
          onChangeText={(t) => setQty(t.replace(/[^0-9.,]/g, ''))}
          keyboardType="decimal-pad"
          selectTextOnFocus
          maxLength={6}
          accessibilityLabel={unit === 'grams' ? 'Gramos' : 'Porciones'}
          style={[s.input, { color: color.text.primary }]}
        />
        <Text variant="title" tone="secondary">
          {unit === 'grams' ? 'g' : food.serving && parseQty(qty) === 1 ? 'porción' : 'porciones'}
        </Text>
      </View>
      {unit === 'serving' && food.serving && (
        <Text variant="caption" tone="tertiary">
          = {Math.round(grams)} g
        </Text>
      )}

      <Card>
        <Text variant="display" style={{ fontVariant: ['tabular-nums'], fontSize: 48, lineHeight: 54 }}>
          {fmtKcal(n.kcal)}
          <Text variant="title" tone="secondary">
            {' '}
            kcal
          </Text>
        </Text>
        <View style={{ flexDirection: 'row', gap: space[4] }}>
          <Text variant="label" tone="secondary">
            Proteína {n.protein} g
          </Text>
          <Text variant="label" tone="secondary">
            Carbs {n.carbs} g
          </Text>
          <Text variant="label" tone="secondary">
            Grasa {n.fat} g
          </Text>
        </View>
      </Card>

      <SegmentedTabs<Meal> options={MEALS} value={meal} onChange={setMeal} />

      <Button title={entry ? 'Guardar cambios' : 'Agregar'} disabled={grams <= 0} onPress={() => void save()} />
      {entry && <Button title="Quitar del registro" kind="danger" onPress={() => void remove()} />}
    </Screen>
  );
}

const s = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: 64,
    paddingHorizontal: space[4],
    borderRadius: radius.row,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, fontSize: 32, fontWeight: '600', paddingVertical: space[2] },
});
