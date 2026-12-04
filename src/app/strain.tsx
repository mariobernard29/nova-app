import { router } from 'expo-router';
import { View } from 'react-native';

import { MetricsRepo } from '@/db/metricsRepo';
import { STRAIN_LABEL } from '@/features/scores/labels';
import { useHealthData } from '@/features/scores/useHealthData';
import { weekOf } from '@/features/scores/week';
import { addDays, localDateOf, localTimeMs, toSec } from '@/lib/dates';
import { strainScore } from '@/metrics/scores';
import { ageOf, useProfile } from '@/stores/profileStore';
import { color, space } from '@/theme/tokens';
import { Disclaimer, ScreenHeader, StatTile, TileGrid } from '@/ui/blocks';
import { WeeklyBars } from '@/ui/charts';
import { Button, Card, Screen, Text } from '@/ui/primitives';
import { ScoreRing } from '@/ui/ScoreRing';
import { HatchBar } from '@/ui/visuals';

const ZONES = [
  { label: 'Zona 5 (90–100%)', i: 4 },
  { label: 'Zona 4 (80–90%)', i: 3 },
  { label: 'Zona 3 (70–80%)', i: 2 },
  { label: 'Zona 2 (60–70%)', i: 1 },
  { label: 'Zona 1 (50–60%)', i: 0 },
] as const;
const zoneTint = (i: number) =>
  [color.text.secondary, color.state.info, color.state.success, color.accent.strain, color.state.danger][i];
const hm = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;

export default function StrainScreen() {
  const today = localDateOf(new Date());
  const profile = useProfile((p) => p.profile);
  const { data } = useHealthData((repo) => {
    const row = new MetricsRepo(repo.db).get(today);
    const hr = repo.hrBetween(toSec(localTimeMs(today)), toSec(localTimeMs(addDays(today, 1))));
    const z = strainScore({ hr, hourlySteps: [], age: profile ? ageOf(profile) : undefined, restingHr: row?.rhr });
    // Minutes covered by HR samples (5-min history) that fall below zone 1.
    const covered = hr.length * 5;
    const inZones = z.minutesByZone.reduce((a, b) => a + b, 0);
    return { row, week: weekOf(repo.db, today), zones: z.minutesByZone, restorative: Math.max(0, covered - inZones), covered };
  });
  const row = data?.row ?? null;

  return (
    <Screen tone="strain">
      <ScreenHeader title="Strain" />
      <View style={{ alignItems: 'center' }}>
        <ScoreRing
          value={row?.strain ?? null}
          max={21}
          label="Strain"
          size="md"
          tint={color.accent.strain}
          format={(x) => x.toFixed(1)}
          caption={row?.strain_level ? `Esfuerzo ${STRAIN_LABEL[row.strain_level].toLowerCase()}` : 'Sin datos'}
        />
      </View>
      {data && data.covered > 0 && (
        <Card style={{ gap: space[3] }}>
          <Text variant="caption" style={{ fontWeight: '700', letterSpacing: 1.4, color: color.text.secondary }}>
            TIEMPO EN ZONAS DE FC · HOY
          </Text>
          {[
            ...ZONES.map((z) => ({ label: z.label, min: data.zones[z.i], tint: zoneTint(z.i) })),
            { label: 'Restaurador (<50%)', min: data.restorative, tint: color.text.primary },
          ].map((z) => (
            <View key={z.label} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space[2] }}>
                <Text variant="caption" style={{ fontWeight: '700', letterSpacing: 0.8, flex: 1 }}>
                  {z.label.toUpperCase()}{' '}
                  <Text variant="caption" style={{ color: z.tint }}>
                    {Math.round((z.min / data.covered) * 100)}%
                  </Text>
                </Text>
                <Text variant="label" style={{ fontVariant: ['tabular-nums'], fontWeight: '600' }}>
                  {hm(z.min)}
                </Text>
              </View>
              <HatchBar id={z.label} fraction={z.min / data.covered} tint={z.tint} />
            </View>
          ))}
        </Card>
      )}
      <TileGrid>
        <StatTile label="Carga (TRIMP)" value={row?.trimp ?? null} sub="Zonas de FC y pasos" />
        <StatTile label="Carga semanal" value={row?.training_load ?? null} unit="/100" sub="50 = tu ritmo habitual" />
        <StatTile label="Pasos" value={row?.steps?.toLocaleString('es') ?? null} />
        <StatTile label="Calorías" value={row?.kcal ?? null} unit="kcal" />
      </TileGrid>
      <Card>
        <Text variant="label" tone="secondary">
          Strain mide tu esfuerzo del día en una escala de 0 a 21. Cada hora cuenta lo que más pesó: el tiempo en zonas de
          frecuencia cardiaca o tu volumen de pasos. La pulsera registra tu FC cada 5 minutos; para entrenamientos, usa la FC en
          vivo y el Strain será más preciso.
        </Text>
        <Button title="FC en vivo" kind="secondary" onPress={() => router.push('/live-hr')} />
      </Card>
      {data && (
        <Card>
          <Text variant="overline" tone="secondary">
            Últimos 7 días
          </Text>
          <WeeklyBars
            data={data.week.map((d) => ({ label: d.label, value: d.row?.strain ?? null }))}
            max={21}
            tint={color.accent.sleep}
            format={(x) => x.toFixed(1)}
          />
        </Card>
      )}
      <View style={{ height: space[2] }} />
      <Disclaimer />
    </Screen>
  );
}
