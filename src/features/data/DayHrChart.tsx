import { color } from '@/theme/tokens';
import { AreaChart } from '@/ui/AreaChart';

const clock = (sec: number) => new Date(sec * 1000).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });

/** HR of one local day from midnight to midnight; more than 20 min without readings shows as a gap. */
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
  return (
    <AreaChart
      points={points.map((p) => ({ x: p.ts, y: p.bpm }))}
      domain={[dayStartTs, dayStartTs + 86_400]}
      maxGap={1200}
      minSpan={20}
      tint={color.accent.heart}
      height={height}
      compact={compact}
      formatY={(v) => `${Math.round(v)} lpm`}
      formatX={clock}
      xLabels={['0 h', '6 h', '12 h', '18 h', '24 h']}
      label="Frecuencia cardiaca de hoy"
    />
  );
}
