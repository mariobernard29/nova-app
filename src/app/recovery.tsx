import { View } from 'react-native';

import { MetricsRepo } from '@/db/metricsRepo';
import { vitalsFor } from '@/features/scores/health';
import { RECOVERY_LABEL, ZONE_COLOR } from '@/features/scores/labels';
import { useHealthData } from '@/features/scores/useHealthData';
import { nightDateFor, weekOf } from '@/features/scores/week';
import { localDateOf } from '@/lib/dates';
import { color } from '@/theme/tokens';
import { Disclaimer, ScreenHeader, StatTile, TileGrid } from '@/ui/blocks';
import { WeeklyBars } from '@/ui/charts';
import { Card, Screen, Text } from '@/ui/primitives';
import { ScoreRing } from '@/ui/ScoreRing';

const delta = (v: number | null, base: number | undefined, digits = 0, unit = '') =>
  v === null || base === undefined ? undefined : `${v - base >= 0 ? '+' : ''}${(v - base).toFixed(digits)}${unit} vs tu media`;

export default function RecoveryScreen() {
  const today = localDateOf(new Date());
  const { data } = useHealthData((repo) => {
    const d = nightDateFor(repo.db, today);
    return { row: new MetricsRepo(repo.db).get(d), vitals: vitalsFor(repo.db, d).vitals, week: weekOf(repo.db, today) };
  });
  const row = data?.row ?? null;
  const v = (k: 'hrv' | 'rhr' | 'temp') => data?.vitals.find((x) => x.key === k);

  return (
    <Screen tone="recovery">
      <ScreenHeader title="Recovery" />
      <View style={{ alignItems: 'center' }}>
        <ScoreRing
          value={row?.recovery ?? null}
          label="Recovery"
          size="md"
          format={(x) => `${Math.round(x)}%`}
          caption={row?.recovery_zone ? `Recuperación ${RECOVERY_LABEL[row.recovery_zone].toLowerCase()}` : 'Calibrando'}
          tint={row?.recovery_zone ? ZONE_COLOR[row.recovery_zone] : undefined}
          captionTint={row?.recovery_zone ? ZONE_COLOR[row.recovery_zone] : undefined}
        />
      </View>
      <Card>
        <Text variant="label" tone="secondary">
          Recovery compara tu noche con tu línea base de 30 días: una HRV más alta y una FC en reposo más baja de lo habitual
          indican que tu cuerpo se recuperó bien. Los cambios de temperatura restan.
        </Text>
      </Card>
      <TileGrid>
        <StatTile
          label="HRV"
          value={row?.hrv != null ? Math.round(row.hrv) : null}
          unit="ms"
          sub={delta(row?.hrv ?? null, v('hrv')?.baseline?.mean, 0, ' ms')}
        />
        <StatTile
          label="FC en reposo"
          value={row?.rhr != null ? Math.round(row.rhr) : null}
          unit="lpm"
          sub={delta(row?.rhr ?? null, v('rhr')?.baseline?.mean, 0, ' lpm')}
        />
        <StatTile
          label="Temperatura"
          value={row?.temp_dev != null ? `${row.temp_dev >= 0 ? '+' : ''}${row.temp_dev.toFixed(1)}` : null}
          unit="°C"
          sub="Desviación de tu media"
        />
        <StatTile label="SpO₂" value={row?.spo2 != null ? Math.round(row.spo2) : null} unit="%" sub="Promedio nocturno" />
      </TileGrid>
      {data && (
        <Card>
          <Text variant="overline" tone="secondary">
            Últimos 7 días
          </Text>
          <WeeklyBars
            data={data.week.map((d) => ({ label: d.label, detail: d.detail, value: d.row?.recovery ?? null }))}
            max={100}
            tickSteps={[50]}
            tint={color.accent.recovery}
            format={(x) => `${x}%`}
          />
        </Card>
      )}
      <Disclaimer />
    </Screen>
  );
}
