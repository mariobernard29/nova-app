import type { ConnectionStatus } from '@/stores/deviceStore';

export function statusLabel(status: ConnectionStatus, nextRetryAt: number | null, now = Date.now()): string {
  switch (status) {
    case 'connected':
      return 'Conectada';
    case 'connecting':
      return 'Conectando…';
    case 'reconnecting':
      return nextRetryAt && nextRetryAt > now ? `Reintentando en ${Math.ceil((nextRetryAt - now) / 1000)} s` : 'Reconectando…';
    case 'scanning':
      return 'Buscando…';
    case 'disconnected':
      return 'Desconectada';
    default:
      return 'Sin pulsera';
  }
}

export function statusTone(status: ConnectionStatus): 'success' | 'warning' | 'danger' | 'muted' {
  if (status === 'connected') return 'success';
  if (status === 'connecting' || status === 'reconnecting' || status === 'scanning') return 'warning';
  if (status === 'disconnected') return 'danger';
  return 'muted';
}

export function ago(ts: number, now = Date.now()): string {
  const s = Math.round((now - ts) / 1000);
  if (s < 60) return 'hace un momento';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  return `hace ${Math.round(s / 3600)} h`;
}
