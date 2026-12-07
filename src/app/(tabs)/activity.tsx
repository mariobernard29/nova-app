import { router } from 'expo-router';
import { View } from 'react-native';

import { useHealthData } from '@/features/scores/useHealthData';
import { addDays, localDateOf, localTimeMs, toSec } from '@/lib/dates';
import { useDevice } from '@/stores/deviceStore';
import { useTodaySteps } from '@/stores/liveActivityStore';
import { useProfile } from '@/stores/profileStore';
import { color, radius, space } from '@/theme/tokens';
import { MetricRow, StatTile, TileGrid } from '@/ui/blocks';
import { WeeklyBars } from '@/ui/charts';
import { Card, Screen, Text } from '@/ui/primitives';

/** Activity: today's steps vs goal, hourly steps, and entry points to live/spot HR. */
export default function ActivityScreen() {
  const today = localDateOf(new Date());
  const goal = useProfile((s) => s.profile?.stepsGoal ?? 8000);
  const connected = useDevice((s) => s.status === 'connected');
  const { data } = useHealthData((repo) => {
    const a = toSec(localTimeMs(today));
    const b = toSec(localTimeMs(addDays(today, 1)));
    const hours = repo.activityBetween(a, b);
    const totals = repo.activityTotals(a, b);
    const blocks = Array.from({ length: 6 }, (_, k) => {
      const steps = hours.filter((h) => Math.floor((h.ts - a) / 3600 / 4) === k).reduce((s, h) => s + h.steps, 0);
      return { label: `${k * 4}h`, value: steps || null };
    });
    return { totals, blocks };
  });
  const steps = useTodaySteps(data?.totals.steps);
  const pct = Math.min(1, steps / goal);

  return (
    <Screen tabBar>
      <Text variant="h1" accessibilityRole="header">
        Actividad
      </Text>
      <Card>
        <Text variant="overline" tone="secondary">
          Pasos de hoy
        </Text>
        <Text variant="display" style={{ fontVariant: ['tabular-nums'] }}>
          {steps.toLocaleString('es')}
        </Text>
        <View
          style={{ height: 10, borderRadius: radius.pill, backgroundColor: color.surface[3], overflow: 'hidden' }}
          accessibilityLabel={`${Math.round(pct * 100)} % de tu meta de ${goal} pasos`}>
          <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: color.state.info }} />
        </View>
        <Text variant="caption" tone="secondary">
          Meta {goal.toLocaleString('es')} · {Math.round(pct * 100)} %
        </Text>
      </Card>
      <TileGrid>
        <StatTile
          label="Calorías"
          value={data?.totals.kcal != null ? Math.round(data.totals.kcal) : null}
          unit="kcal"
          sub="Activas, según la pulsera"
        />
        <StatTile
          label="Distancia"
          value={data?.totals.distance_m != null ? (data.totals.distance_m / 1000).toFixed(1) : null}
          unit="km"
        />
      </TileGrid>
      {data && (
        <Card>
          <Text variant="overline" tone="secondary">
            Pasos por bloque de 4 h
          </Text>
          <WeeklyBars
            data={data.blocks}
            max={Math.max(2000, ...data.blocks.map((b) => b.value ?? 0))}
            tint={color.state.info}
            format={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v))}
          />
        </Card>
      )}
      <View style={{ gap: space[3] }}>
        <MetricRow
          icon="heart"
          title="Frecuencia cardiaca en vivo"
          subtitle={connected ? 'Para entrenar o medir ahora' : 'Conecta tu pulsera'}
          value=""
          onPress={() => router.push('/live-hr')}
        />
        <MetricRow
          icon="trends"
          title="Tus datos"
          subtitle="Historial crudo sincronizado"
          value=""
          onPress={() => router.push('/data')}
        />
      </View>
      <Text variant="caption" tone="tertiary">
        Próximamente: entrenamientos de fuerza con series, repeticiones y su aporte al Strain.
      </Text>
    </Screen>
  );
}
