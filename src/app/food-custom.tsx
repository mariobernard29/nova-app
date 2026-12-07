import * as Crypto from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { NutritionRepo } from '@/db/nutritionRepo';
import { openFood } from '@/features/nutrition/nav';
import { defaultMeal } from '@/features/nutrition/useEnergyDay';
import { localDateOf } from '@/lib/dates';
import type { Food, Meal } from '@/nutrition/types';
import { useSync } from '@/stores/syncStore';
import { color, radius, space } from '@/theme/tokens';
import { ScreenHeader, SegmentedTabs } from '@/ui/blocks';
import { Button, haptic, Screen, Text } from '@/ui/primitives';

type Basis = 'serving' | '100g';

function Field({
  label,
  value,
  onChange,
  unit,
  keyboard = 'decimal-pad',
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  unit?: string;
  keyboard?: KeyboardTypeOptions;
  placeholder?: string;
}) {
  return (
    <View style={{ gap: space[1], flex: 1 }}>
      <Text variant="label" tone="secondary">
        {label}
      </Text>
      <View style={[s.field, { backgroundColor: color.surface[1], borderColor: color.border.default }]}>
        <TextInput
          value={value}
          onChangeText={keyboard === 'decimal-pad' ? (t) => onChange(t.replace(/[^0-9.,]/g, '')) : onChange}
          keyboardType={keyboard}
          placeholder={placeholder}
          placeholderTextColor={color.text.tertiary}
          accessibilityLabel={label}
          maxLength={keyboard === 'decimal-pad' ? 6 : 80}
          style={[s.input, { color: color.text.primary }]}
        />
        {unit && (
          <Text variant="label" tone="secondary">
            {unit}
          </Text>
        )}
      </View>
    </View>
  );
}

const num = (s: string) => {
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

/** Create a food from its nutrition label (per serving or per 100 g); keeps the scanned barcode. */
export default function CustomFoodScreen() {
  const p = useLocalSearchParams<{ date?: string; meal?: Meal; barcode?: string }>();
  const repoOf = useSync((s) => s.repo);
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [basis, setBasis] = useState<Basis>('serving');
  const [servingG, setServingG] = useState('');
  const [servingLabel, setServingLabel] = useState('');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');

  const g = num(servingG);
  const vals = [kcal, protein || '0', carbs || '0', fat || '0'].map(num);
  const factor = basis === '100g' ? 1 : g > 0 ? 100 / g : NaN;
  const errors = [
    !name.trim() && 'Escribe el nombre',
    !(vals[0] >= 0) || kcal === '' ? 'Escribe las calorías' : null,
    vals.slice(1).some((v) => Number.isNaN(v)) && 'Revisa los macros',
    basis === 'serving' && !(g > 0) && 'Escribe los gramos de la porción',
    vals[0] * factor > 950 && 'Más de 950 kcal por 100 g: revisa las cifras',
  ].filter(Boolean) as string[];

  const save = async () => {
    const r1 = (v: number) => Math.round(v * factor * 10) / 10;
    const food: Food = {
      id: `custom:${Crypto.randomUUID()}`,
      source: 'custom',
      barcode: p.barcode ?? null,
      name: name.trim(),
      brand: brand.trim() || null,
      per100: { kcal: Math.round(vals[0] * factor), protein: r1(vals[1]), carbs: r1(vals[2]), fat: r1(vals[3]), fiber: null },
      serving: basis === 'serving' && g > 0 ? { grams: g, label: servingLabel.trim() || `${g} g` } : null,
      updatedAt: Math.floor(Date.now() / 1000),
    };
    const r = await repoOf();
    new NutritionRepo(r.db).upsertFood(food);
    haptic.success();
    openFood(food.id, p.date ?? localDateOf(new Date()), p.meal ?? defaultMeal(), true);
  };

  return (
    <Screen>
      <ScreenHeader title="Nuevo alimento" />
      {p.barcode ? (
        <Text variant="label" tone="secondary">
          No encontramos el código {p.barcode}. Captura la tabla nutrimental del empaque y la próxima vez lo reconoceremos.
        </Text>
      ) : null}
      <Field label="Nombre" value={name} onChange={setName} keyboard="default" placeholder="Barra de granola" />
      <Field label="Marca (opcional)" value={brand} onChange={setBrand} keyboard="default" />
      <View style={{ gap: space[1] }}>
        <Text variant="label" tone="secondary">
          La etiqueta dice los valores…
        </Text>
        <SegmentedTabs<Basis>
          options={[
            { key: 'serving', label: 'Por porción' },
            { key: '100g', label: 'Por 100 g / ml' },
          ]}
          value={basis}
          onChange={setBasis}
        />
      </View>
      {basis === 'serving' && (
        <View style={{ flexDirection: 'row', gap: space[3] }}>
          <Field label="Porción" value={servingG} onChange={setServingG} unit="g" />
          <Field
            label="Nombre de porción"
            value={servingLabel}
            onChange={setServingLabel}
            keyboard="default"
            placeholder="1 barra"
          />
        </View>
      )}
      <Field label="Contenido energético" value={kcal} onChange={setKcal} unit="kcal" />
      <View style={{ flexDirection: 'row', gap: space[3] }}>
        <Field label="Proteína" value={protein} onChange={setProtein} unit="g" />
        <Field label="Carbs" value={carbs} onChange={setCarbs} unit="g" />
        <Field label="Grasa" value={fat} onChange={setFat} unit="g" />
      </View>
      {errors.length > 0 && (name || kcal) ? (
        <Text variant="caption" tone="warning">
          {errors.join(' · ')}
        </Text>
      ) : null}
      <Button title="Guardar y continuar" disabled={errors.length > 0} onPress={() => void save()} />
    </Screen>
  );
}

const s = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: 52,
    paddingHorizontal: space[4],
    borderRadius: radius.row,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, fontSize: 17, paddingVertical: space[3] },
});
