import { View } from 'react-native';

import { vitalsFor, type VitalKey } from '@/features/scores/health';
import { HEALTH_COLOR, HEALTH_LABEL } from '@/features/scores/labels';
import { useHealthData } from '@/features/scores/useHealthData';
import { nightDateFor } from '@/features/scores/week';
import { localDateOf } from '@/lib/dates';
import { space } from '@/theme/tokens';
import { Disclaimer, ScreenHeader } from '@/ui/blocks';
import { Card, Screen, Text } from '@/ui/primitives';

const META: Record<VitalKey, { title: string; unit: string; digits: number; hint: string }> = {
  rhr: { title: 'FC en reposo', unit: 'lpm', digits: 0, hint: 'Lo más bajo de tu FC durante el sueño.' },
  hrv: { title: 'HRV', unit: 'ms', digits: 0, hint: 'Variabilidad de tu ritmo cardiaco durante el sueño.' },
  spo2: { title: 'SpO₂', unit: '%', digits: 0, hint: 'Oxígeno en sangre promedio durante la noche.' },
  temp: { title: 'Temperatura', unit: '°C', digits: 1, hint: 'Temperatura nocturna estimada por la pulsera.' },
};

/** Health monitor: tonight's vitals vs the personal range (μ ± 1.5σ of 30 nights). */
export default function HealthScreen() {
  const today = localDateOf(new Date());
  const { data } = useHealthData((repo) => vitalsFor(repo.db, nightDateFor(repo.db, today)));

  return (
    <Screen tone="calm">
      <ScreenHeader title="Salud" />
      <Text variant="h2">
        {!data
          ? '—'
          : data.outOfRange > 0
            ? `${data.outOfRange} fuera de tu rango`
            : data.allNormal
              ? 'Todo en tu rango'
              : 'Calibrando tus rangos'}
      </Text>
      <Text variant="label" tone="secondary">
        Comparamos cada noche con tu rango personal de los últimos 30 días. Un valor fuera de rango no es un diagnóstico, pero
        puede indicar estrés, mala recuperación o el inicio de una enfermedad.
      </Text>
      {data?.vitals.map((v) => {
        const m = META[v.key];
        return (
          <Card key={v.key}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text variant="title">{m.title}</Text>
              <Text variant="label" style={{ color: HEALTH_COLOR[v.status] }}>
                {HEALTH_LABEL[v.status]}
              </Text>
            </View>
            <Text variant="h1" style={{ fontVariant: ['tabular-nums'] }}>
              {v.value === null ? '—' : v.value.toFixed(m.digits)}
              <Text variant="label" tone="secondary">
                {' '}
                {m.unit}
              </Text>
            </Text>
            <Text variant="caption" tone="secondary">
              {v.range
                ? `Tu rango: ${v.range[0].toFixed(m.digits)}–${v.range[1].toFixed(m.digits)} ${m.unit}`
                : 'Necesitamos 4 noches para conocer tu rango.'}
            </Text>
            <Text variant="caption" tone="tertiary">
              {m.hint}
            </Text>
          </Card>
        );
      })}
      <Card>
        <Text variant="title">Frecuencia respiratoria</Text>
        <Text variant="caption" tone="tertiary">
          Tu pulsera no la registra. La mostraremos cuando haya una fuente disponible.
        </Text>
      </Card>
      <View style={{ height: space[2] }} />
      <Disclaimer />
    </Screen>
  );
}
