import { View } from 'react-native';

import type { DailyMetricsRow } from '@/db/metricsRepo';
import { localTimeMs } from '@/lib/dates';
import { BASELINE } from '@/metrics/config';
import { color, space } from '@/theme/tokens';
import { Card, Row, Text } from '@/ui/primitives';

import { fmtMin } from './SleepStagesBar';

const READINESS_LABEL = { optimal: 'Óptimo', good: 'Bueno', fair: 'Regular', attention: 'Pon atención' } as const;
const STRAIN_LABEL = { light: 'Ligero', moderate: 'Moderado', high: 'Alto', all_out: 'Máximo' } as const;
const zoneColor = (z: 'high' | 'medium' | 'low') =>
  ({ high: color.state.success, medium: color.state.warning, low: color.state.danger })[z];

const weekday = (date: string) => new Date(localTimeMs(date)).toLocaleDateString('es', { weekday: 'short', day: 'numeric' });

function Mini({ label, value, unit, tint }: { label: string; value: string | number | null; unit?: string; tint?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Text variant="overline" tone="secondary">
        {label}
      </Text>
      <Text
        variant="title"
        style={{ fontVariant: ['tabular-nums'], color: value === null ? color.text.tertiary : (tint ?? color.text.primary) }}>
        {value ?? '—'}
        {value !== null && unit ? (
          <Text variant="caption" tone="secondary">
            {unit}
          </Text>
        ) : null}
      </Text>
    </View>
  );
}

/** M4 debug view of the scores; the real Today/score screens with rings come in M5. */
export function ScoresCard({ scores, calibrationNights }: { scores: DailyMetricsRow[]; calibrationNights: number }) {
  const today = scores.at(-1) ?? null;
  const missing = Math.max(0, BASELINE.minNights - calibrationNights);

  return (
    <Card>
      <Text variant="overline" tone="secondary">
        Scores de hoy · beta
      </Text>
      {today?.status === 'ok' && today.readiness !== null ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space[3] }}>
          <Text variant="display" style={{ fontVariant: ['tabular-nums'] }}>
            {today.readiness}
          </Text>
          <View style={{ paddingBottom: space[3] }}>
            <Text variant="title">Readiness</Text>
            <Text variant="label" tone="secondary">
              {today.readiness_label ? READINESS_LABEL[today.readiness_label] : ''}
            </Text>
          </View>
        </View>
      ) : (
        <View style={{ gap: space[1] }}>
          <Text variant="h2">Calibrando</Text>
          <Text variant="label" tone="secondary">
            {missing > 0
              ? `NŌVA aprende tu línea base: ${missing === 1 ? 'falta 1 noche' : `faltan ${missing} noches`} con la pulsera puesta para calcular Recovery y Readiness.`
              : 'Falta la noche de hoy (HRV y FC en reposo) para calcular Recovery y Readiness.'}
          </Text>
        </View>
      )}
      <View style={{ flexDirection: 'row' }}>
        <Mini
          label="Recovery"
          value={today?.recovery ?? null}
          unit=" %"
          tint={today?.recovery_zone ? zoneColor(today.recovery_zone) : undefined}
        />
        <Mini label="Sueño" value={today?.sleep_score ?? null} tint={color.accent.sleep} />
        <Mini label="Strain" value={today?.strain?.toFixed(1) ?? null} />
      </View>
      {today && (
        <Text variant="caption" tone="tertiary">
          {[
            today.sleep_need_min ? `Necesitas ${fmtMin(today.sleep_need_min)} de sueño` : null,
            today.strain_level ? `esfuerzo ${STRAIN_LABEL[today.strain_level].toLowerCase()}` : null,
            today.rhr ? `FC en reposo ${Math.round(today.rhr)} lpm` : null,
            today.temp_dev !== null ? `temp. ${today.temp_dev >= 0 ? '+' : ''}${today.temp_dev.toFixed(1)} °C` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      )}

      <View style={{ gap: space[1], marginTop: space[2] }}>
        {[...scores].reverse().map((d) => (
          <Row
            key={d.date}
            label={weekday(d.date)}
            value={
              d.status === 'no_data'
                ? 'sin datos'
                : `R ${d.readiness ?? '—'} · Rec ${d.recovery ?? '—'} · S ${d.sleep_score ?? '—'} · St ${d.strain?.toFixed(1) ?? '—'}`
            }
            tone="secondary"
          />
        ))}
      </View>
      <Text variant="caption" tone="tertiary">
        R = Readiness · Rec = Recovery · S = Sueño · St = Strain (0–21). Estimaciones de bienestar, no diagnósticos.
      </Text>
    </Card>
  );
}
