/** Spanish labels, colors and copy for scores (shared by Today, details and Trends). */
import type { DailyMetricsRow } from '@/db/metricsRepo';
import type { HealthStatus } from '@/metrics/scores';
import { color } from '@/theme/tokens';

export const READINESS_LABEL = { optimal: 'Óptimo', good: 'Bueno', fair: 'Regular', attention: 'Pon atención' } as const;
export const READINESS_PHRASE = {
  optimal: 'Tu cuerpo está listo para exigirse hoy.',
  good: 'Buen día para entrenar con normalidad.',
  fair: 'Ve con calma: prioriza técnica y recuperación.',
  attention: 'Tu cuerpo pide descanso. Considera un día suave.',
} as const;
export const RECOVERY_LABEL = { high: 'Alta', medium: 'Media', low: 'Baja' } as const;
/** Live getters: resolve against the active theme at render time. */
export const ZONE_COLOR = {
  get high() {
    return color.state.success;
  },
  get medium() {
    return color.state.warning;
  },
  get low() {
    return color.state.danger;
  },
};
export const STRAIN_LABEL = { light: 'Ligero', moderate: 'Moderado', high: 'Alto', all_out: 'Máximo' } as const;
export const HEALTH_LABEL: Record<HealthStatus, string> = {
  within: 'En tu rango',
  elevated: 'Elevado',
  low: 'Bajo',
  calibrating: 'Calibrando',
  no_data: 'Sin datos',
};
export const HEALTH_COLOR: Record<HealthStatus, string> = {
  get within() {
    return color.state.success;
  },
  get elevated() {
    return color.state.warning;
  },
  get low() {
    return color.state.warning;
  },
  get calibrating() {
    return color.text.tertiary;
  },
  get no_data() {
    return color.text.tertiary;
  },
};

export function sleepLabel(score: number | null): string {
  if (score === null) return 'Sin datos';
  return score >= 85 ? 'Excelente' : score >= 70 ? 'Bueno' : score >= 50 ? 'Regular' : 'Insuficiente';
}

export const fmtDuration = (min: number | null) =>
  min === null
    ? '—'
    : min >= 60
      ? `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')} min`
      : `${Math.round(min)} min`;

export const isScored = (r: DailyMetricsRow | null | undefined): r is DailyMetricsRow => !!r && r.status === 'ok';
