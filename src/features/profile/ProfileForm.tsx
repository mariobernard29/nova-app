import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import type { WeightGoal } from '@/nutrition/types';
import type { Profile } from '@/stores/profileStore';
import { color, radius, space } from '@/theme/tokens';
import { SegmentedTabs } from '@/ui/blocks';
import { Button, Text } from '@/ui/primitives';

const THIS_YEAR = new Date().getFullYear();

function NumberField({
  label,
  value,
  onChange,
  unit,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  unit?: string;
  hint?: string;
}) {
  return (
    <View style={{ gap: space[1] }}>
      <Text variant="label" tone="secondary">
        {label}
      </Text>
      <View style={[s.field, { backgroundColor: color.surface[1], borderColor: color.border.default }]}>
        <TextInput
          value={value}
          onChangeText={(t) => onChange(t.replace(/[^0-9]/g, ''))}
          keyboardType="number-pad"
          maxLength={4}
          accessibilityLabel={label}
          style={[s.input, { color: color.text.primary }]}
          placeholderTextColor={color.text.tertiary}
        />
        {unit && (
          <Text variant="label" tone="secondary">
            {unit}
          </Text>
        )}
      </View>
      {hint && (
        <Text variant="caption" tone="tertiary">
          {hint}
        </Text>
      )}
    </View>
  );
}

function Stepper({
  label,
  value,
  step,
  min,
  max,
  format,
  onChange,
}: {
  label: string;
  value: number;
  step: number;
  min: number;
  max: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const btn = (d: number, sym: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${d > 0 ? 'Aumentar' : 'Disminuir'} ${label}`}
      onPress={() => onChange(Math.max(min, Math.min(max, value + d)))}
      style={s.stepBtn}>
      <Text variant="h2">{sym}</Text>
    </Pressable>
  );
  return (
    <View style={{ gap: space[1] }}>
      <Text variant="label" tone="secondary">
        {label}
      </Text>
      <View
        style={[
          s.field,
          { justifyContent: 'space-between', backgroundColor: color.surface[1], borderColor: color.border.default },
        ]}>
        {btn(-step, '−')}
        <Text variant="title" style={{ fontVariant: ['tabular-nums'] }} accessibilityLiveRegion="polite">
          {format(value)}
        </Text>
        {btn(step, '+')}
      </View>
    </View>
  );
}

/** Profile fields shared by onboarding and Ajustes → Perfil. */
export function ProfileForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial?: Profile | null;
  submitLabel: string;
  onSubmit: (p: Profile) => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [birthYear, setBirthYear] = useState(String(initial?.birthYear ?? ''));
  const [sex, setSex] = useState<Profile['sex']>(initial?.sex ?? 'male');
  const [height, setHeight] = useState(String(initial?.heightCm ?? ''));
  const [weight, setWeight] = useState(String(initial?.weightKg ?? ''));
  const [sleepGoal, setSleepGoal] = useState(initial?.sleepGoalMin ?? 480);
  const [steps, setSteps] = useState(initial?.stepsGoal ?? 8000);
  const [goal, setGoal] = useState<WeightGoal>(initial?.weightGoal ?? 'maintain');
  const [rate, setRate] = useState(initial?.goalRateKgWeek ?? 0.5);

  const by = Number(birthYear);
  const h = Number(height);
  const w = Number(weight);
  const errors = [
    !(by >= THIS_YEAR - 100 && by <= THIS_YEAR - 13) && 'Año de nacimiento entre ' + (THIS_YEAR - 100) + ' y ' + (THIS_YEAR - 13),
    !(h >= 120 && h <= 230) && 'Estatura entre 120 y 230 cm',
    !(w >= 30 && w <= 250) && 'Peso entre 30 y 250 kg',
  ].filter(Boolean) as string[];

  return (
    <View style={{ gap: space[4] }}>
      <View style={{ gap: space[1] }}>
        <Text variant="label" tone="secondary">
          Nombre
        </Text>
        <View style={[s.field, { backgroundColor: color.surface[1], borderColor: color.border.default }]}>
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={40}
            autoCapitalize="words"
            textContentType="givenName"
            accessibilityLabel="Nombre"
            placeholder="¿Cómo te llamamos?"
            placeholderTextColor={color.text.tertiary}
            style={[s.input, { color: color.text.primary }]}
          />
        </View>
      </View>
      <NumberField
        label="Año de nacimiento"
        value={birthYear}
        onChange={setBirthYear}
        hint="Lo usamos para estimar tu FC máxima y tus zonas."
      />
      <View style={{ gap: space[1] }}>
        <Text variant="label" tone="secondary">
          Sexo
        </Text>
        <SegmentedTabs
          options={[
            { key: 'male', label: 'Hombre' },
            { key: 'female', label: 'Mujer' },
            { key: 'other', label: 'Otro' },
          ]}
          value={sex}
          onChange={setSex}
        />
      </View>
      <View style={{ flexDirection: 'row', gap: space[3] }}>
        <View style={{ flex: 1 }}>
          <NumberField label="Estatura" value={height} onChange={setHeight} unit="cm" />
        </View>
        <View style={{ flex: 1 }}>
          <NumberField label="Peso" value={weight} onChange={setWeight} unit="kg" />
        </View>
      </View>
      <Stepper
        label="Meta de sueño"
        value={sleepGoal}
        step={15}
        min={360}
        max={600}
        format={(m) => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`}
        onChange={setSleepGoal}
      />
      <Stepper
        label="Meta de pasos"
        value={steps}
        step={500}
        min={2000}
        max={30000}
        format={(v) => v.toLocaleString('es')}
        onChange={setSteps}
      />
      <View style={{ gap: space[1] }}>
        <Text variant="label" tone="secondary">
          Objetivo de peso
        </Text>
        <SegmentedTabs<WeightGoal>
          options={[
            { key: 'lose', label: 'Bajar' },
            { key: 'maintain', label: 'Mantener' },
            { key: 'gain', label: 'Subir' },
          ]}
          value={goal}
          onChange={setGoal}
        />
        <Text variant="caption" tone="tertiary">
          Con esto fijamos tu meta diaria de calorías en Comida.
        </Text>
      </View>
      {goal !== 'maintain' && (
        <Stepper
          label="Ritmo"
          value={rate}
          step={0.25}
          min={0.25}
          max={goal === 'lose' ? 1 : 0.5}
          format={(v) => `${v.toLocaleString('es')} kg por semana`}
          onChange={setRate}
        />
      )}
      {errors.length > 0 && (birthYear || height || weight) ? (
        <Text variant="caption" tone="warning">
          {errors.join(' · ')}
        </Text>
      ) : null}
      <Button
        title={submitLabel}
        disabled={errors.length > 0}
        onPress={() =>
          onSubmit({
            ...initial,
            name: name.trim() || undefined,
            birthYear: by,
            sex,
            heightCm: h,
            weightKg: w,
            sleepGoalMin: sleepGoal,
            stepsGoal: steps,
            weightGoal: goal,
            goalRateKgWeek: goal === 'lose' ? rate : Math.min(rate, 0.5),
          })
        }
      />
    </View>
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
  input: { flex: 1, fontSize: 18, paddingVertical: space[3] },
  stepBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
