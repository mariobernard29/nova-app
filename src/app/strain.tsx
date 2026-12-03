import { router } from 'expo-router';
import { View } from 'react-native';

import { MetricsRepo } from '@/db/metricsRepo';
import { STRAIN_LABEL } from '@/features/scores/labels';
import { useHealthData } from '@/features/scores/useHealthData';
import { weekOf } from '@/features/scores/week';
import { localDateOf } from '@/lib/dates';
import { color, space } from '@/theme/tokens';
import { Disclaimer, ScreenHeader, StatTile, TileGrid } from '@/ui/blocks';
import { WeeklyBars } from '@/ui/charts';
import { Button, Card, Screen, Text } from '@/ui/primitives';
import { ScoreRing } from '@/ui/ScoreRing';

export default function StrainScreen() {
  const today = localDateOf(new Date());
  const { data } = useHealthData((repo) => ({ row: new MetricsRepo(repo.db).get(today), week: weekOf(repo.db, today) }));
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
          theme="strain"
          format={(x) => x.toFixed(1)}
          caption={row?.strain_level ? `Esfuerzo ${STRAIN_LABEL[row.strain_level].toLowerCase()}` : 'Sin datos'}
        />
      </View>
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
