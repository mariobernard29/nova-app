/** Low-battery alerts (pure; unit-tested): one at 20 %, one more at 10 %, re-armed after charging. */
export const LOW_BATTERY = { warn: 20, critical: 10, rearm: 30 } as const;

export interface LowBatteryState {
  warned: boolean;
  critical: boolean;
}

export const NO_ALERTS: LowBatteryState = { warned: false, critical: false };

export function lowBatteryAlert(
  level: number,
  charging: boolean,
  st: LowBatteryState,
): { alert: 'warn' | 'critical' | null; next: LowBatteryState } {
  if (charging || level >= LOW_BATTERY.rearm) return { alert: null, next: NO_ALERTS };
  if (level <= LOW_BATTERY.critical && !st.critical) return { alert: 'critical', next: { warned: true, critical: true } };
  if (level <= LOW_BATTERY.warn && !st.warned) return { alert: 'warn', next: { ...st, warned: true } };
  return { alert: null, next: st };
}

export function lowBatteryText(alert: 'warn' | 'critical', level: number, name: string) {
  return alert === 'critical'
    ? { title: `Tu ${name} está por apagarse`, body: `Le queda ${level} %. Cárgala para no perder tu sueño ni tus alarmas.` }
    : { title: `Batería baja: ${level} %`, body: `Carga tu ${name} pronto para que siga midiendo tu día y tu noche.` };
}
