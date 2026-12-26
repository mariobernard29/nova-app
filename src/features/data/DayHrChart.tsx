import { color } from '@/theme/tokens';
import { AreaChart } from '@/ui/AreaChart';
import { bucketMean } from '@/ui/chartMath';

const clock = (sec: number) => new Date(sec * 1000).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
const HOURS = [0, 6, 12, 18, 24];

/**
 * HR of one local day from midnight to midnight; more than 20 min without readings shows as a gap.
 * The compact preview draws 15-minute averages, so its line stays legible at that size.
 */
export function DayHrChart({
  points,
  dayStartTs,
  height = 180,
  compact,
}: {
  points: { ts: number; bpm: number }[];
  dayStartTs: number;
  height?: number;
  compact?: boolean;
}) {
  const raw = points.map((p) => ({ x: p.ts, y: p.bpm }));
  return (
    <AreaChart
      points={compact ? bucketMean(raw, 900) : raw}
      domain={[dayStartTs, dayStartTs + 86_400]}
      maxGap={compact ? 1800 : 1200}
      minSpan={20}
      tint={color.accent.heart}
      height={height}
      compact={compact}
      formatY={(v) => `${Math.round(v)} lpm`}
      formatX={clock}
      xTicks={HOURS.map((h) => ({ x: dayStartTs + h * 3600, label: `${h} h` }))}
      label="Frecuencia cardiaca de hoy"
    />
  );
}
