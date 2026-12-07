import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { NutritionRepo } from '@/db/nutritionRepo';
import { FoodRow } from '@/features/nutrition/FoodRow';
import { openCustom, openFood, openScan } from '@/features/nutrition/nav';
import { defaultMeal } from '@/features/nutrition/useEnergyDay';
import { localDateOf } from '@/lib/dates';
import { searchGeneric } from '@/nutrition/genericFoods';
import { searchFoods } from '@/nutrition/openFoodFacts';
import type { Food, Meal } from '@/nutrition/types';
import { useSync } from '@/stores/syncStore';
import { color, radius, space } from '@/theme/tokens';
import { ScreenHeader } from '@/ui/blocks';
import { Glass } from '@/ui/glass';
import { Icon } from '@/ui/icons';
import { Screen, Text } from '@/ui/primitives';

function Group({ title, foods, onPick }: { title: string; foods: Food[]; onPick: (f: Food) => void }) {
  if (foods.length === 0) return null;
  return (
    <View style={{ gap: space[2] }}>
      <Text variant="overline" tone="secondary">
        {title}
      </Text>
      <Glass padding={0} radius={22}>
        {foods.map((f, i) => (
          <FoodRow key={f.id} food={f} onPress={() => onPick(f)} last={i === foods.length - 1} />
        ))}
      </Glass>
    </View>
  );
}

/** Search: recent foods, the built-in list (instant) and Open Food Facts (on submit). */
export default function FoodSearchScreen() {
  const p = useLocalSearchParams<{ date?: string; meal?: Meal }>();
  const date = p.date ?? localDateOf(new Date());
  const meal = p.meal ?? defaultMeal();
  const repoOf = useSync((s) => s.repo);
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<Food[]>([]);
  const [cached, setCached] = useState<Food[]>([]);
  const [online, setOnline] = useState<{ q: string; foods: Food[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void repoOf().then((r) => setRecent(new NutritionRepo(r.db).recentFoods()));
  }, [repoOf]);

  useEffect(() => {
    const q = query.trim();
    let alive = true;
    void repoOf().then((r) => {
      if (alive) setCached(q.length < 2 ? [] : new NutritionRepo(r.db).searchCached(q).filter((f) => f.source !== 'generic'));
    });
    return () => {
      alive = false;
    };
  }, [query, repoOf]);

  const generic = useMemo(() => searchGeneric(query), [query]);

  const searchOnline = async () => {
    const q = query.trim();
    if (q.length < 2) return;
    setLoading(true);
    setError(null);
    try {
      setOnline({ q, foods: await searchFoods(q) });
    } catch {
      setError('No pudimos buscar en línea. Revisa tu conexión.');
    } finally {
      setLoading(false);
    }
  };

  const pick = async (f: Food) => {
    const r = await repoOf();
    new NutritionRepo(r.db).upsertFood(f);
    openFood(f.id, date, meal);
  };

  const q = query.trim();
  const seen = new Set([...cached, ...generic].map((f) => f.id));
  const onlineFoods = online && online.q === q ? online.foods.filter((f) => !seen.has(f.id)) : [];

  return (
    <Screen>
      <ScreenHeader
        title="Agregar alimento"
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Escanear código de barras"
            hitSlop={10}
            onPress={() => openScan(date, meal)}>
            <Icon name="scan" size={24} tint={color.icon} />
          </Pressable>
        }
      />
      <View style={[s.search, { backgroundColor: color.surface[1], borderColor: color.border.default }]}>
        <Icon name="search" size={18} tint={color.text.tertiary} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => void searchOnline()}
          returnKeyType="search"
          autoFocus
          autoCorrect={false}
          placeholder="Tortilla, yogur, Coca-Cola…"
          placeholderTextColor={color.text.tertiary}
          accessibilityLabel="Buscar alimento"
          style={[s.input, { color: color.text.primary }]}
        />
      </View>

      {q.length === 0 && <Group title="Recientes" foods={recent} onPick={(f) => void pick(f)} />}
      <Group title="Tus alimentos y escaneados" foods={cached} onPick={(f) => void pick(f)} />
      <Group title="Alimentos comunes" foods={generic} onPick={(f) => void pick(f)} />

      {q.length >= 2 && (
        <View style={{ gap: space[2] }}>
          {online?.q !== q && !loading && (
            <Pressable
              accessibilityRole="button"
              onPress={() => void searchOnline()}
              style={[s.more, { borderColor: color.border.default }]}>
              <Text variant="label" style={{ color: color.icon, fontWeight: '600' }}>
                Buscar “{q}” en productos (Open Food Facts)
              </Text>
            </Pressable>
          )}
          {loading && <ActivityIndicator color={color.icon} />}
          {error && (
            <Text variant="caption" tone="warning">
              {error}
            </Text>
          )}
          {online?.q === q && onlineFoods.length === 0 && !loading && (
            <Text variant="caption" tone="tertiary">
              Sin resultados de productos para “{q}”.
            </Text>
          )}
          <Group title="Productos" foods={onlineFoods} onPick={(f) => void pick(f)} />
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        onPress={() => openCustom(date, meal)}
        style={[s.more, { borderColor: color.border.default }]}>
        <Icon name="plus" size={18} tint={color.icon} />
        <Text variant="label" style={{ color: color.icon, fontWeight: '600' }}>
          Crear alimento con su etiqueta
        </Text>
      </Pressable>
    </Screen>
  );
}

const s = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: 52,
    paddingHorizontal: space[4],
    borderRadius: radius.row,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, fontSize: 17, paddingVertical: space[3] },
  more: {
    flexDirection: 'row',
    gap: space[2],
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: radius.row,
    borderWidth: StyleSheet.hairlineWidth,
    borderStyle: 'dashed',
  },
});
