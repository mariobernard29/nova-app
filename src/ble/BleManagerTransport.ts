import BleManager, { BleState } from 'react-native-ble-manager';
import { Platform } from 'react-native';

import {
  normalizeUuid,
  type AdapterState,
  type BleTransport,
  type ScanOptions,
  type ScanResult,
  type Unsubscribe,
} from './types';

const RESTORE_ID = 'nova-central';

function mapState(s: BleState | string): AdapterState {
  switch (s) {
    case BleState.On:
      return 'on';
    case BleState.Off:
    case BleState.TurningOff:
    case BleState.TurningOn:
      return 'off';
    case BleState.Unauthorized:
      return 'unauthorized';
    case BleState.Unsupported:
      return 'unsupported';
    default:
      return 'unknown';
  }
}

/** react-native-ble-manager 13 (New Architecture). Assumes permissions were granted (see permissions.ts). */
export class BleManagerTransport implements BleTransport {
  readonly kind = 'native' as const;
  private started: Promise<void> | null = null;
  private scanDone: (() => void) | null = null;

  start() {
    this.started ??= BleManager.start({ showAlert: false, restoreIdentifierKey: RESTORE_ID, logLevel: 'normal' });
    return this.started;
  }

  async state() {
    return mapState(await BleManager.checkState());
  }

  onStateChange(cb: (s: AdapterState) => void): Unsubscribe {
    const sub = BleManager.onDidUpdateState((e) => cb(mapState(e.state)));
    return () => sub.remove();
  }

  async scan(opts: ScanOptions, onResult: (r: ScanResult) => void) {
    const seen = new Set<string>();
    const sub = BleManager.onDiscoverPeripheral((p) => {
      const name = p.advertising?.localName ?? p.name ?? '';
      if (opts.namePrefixes && !opts.namePrefixes.some((pre) => name.startsWith(pre))) return;
      if (!seen.has(p.id)) seen.add(p.id);
      onResult({ id: p.id, name, rssi: p.rssi });
    });
    const done = new Promise<void>((resolve) => {
      this.scanDone = resolve;
    });
    const stopSub = BleManager.onStopScan(() => this.scanDone?.());
    try {
      await BleManager.scan({ seconds: opts.seconds, allowDuplicates: false });
      await done;
    } finally {
      sub.remove();
      stopSub.remove();
      this.scanDone = null;
    }
  }

  async stopScan() {
    await BleManager.stopScan();
    this.scanDone?.();
  }

  connect(id: string, opts?: { autoConnect?: boolean }) {
    return BleManager.connect(id, { autoconnect: opts?.autoConnect ?? false });
  }

  disconnect(id: string) {
    return BleManager.disconnect(id, true);
  }

  isConnected(id: string) {
    return BleManager.isPeripheralConnected(id, []);
  }

  async discover(id: string) {
    const info = await BleManager.retrieveServices(id);
    return (info.services ?? []).map((s) => normalizeUuid(s.uuid));
  }

  async requestMtu(id: string, mtu: number) {
    if (Platform.OS !== 'android') return null; // iOS negotiates by itself
    try {
      return await BleManager.requestMTU(id, mtu);
    } catch {
      return null;
    }
  }

  async read(id: string, service: string, characteristic: string) {
    const data = await BleManager.read(id, service, characteristic);
    return Uint8Array.from(data);
  }

  write(id: string, service: string, characteristic: string, data: Uint8Array, withResponse = false) {
    const bytes = Array.from(data);
    return withResponse
      ? BleManager.write(id, service, characteristic, bytes, bytes.length)
      : BleManager.writeWithoutResponse(id, service, characteristic, bytes, bytes.length);
  }

  async subscribe(id: string, service: string, characteristic: string, cb: (d: Uint8Array) => void) {
    const want = normalizeUuid(characteristic);
    const sub = BleManager.onDidUpdateValueForCharacteristic((e) => {
      if (e.peripheral === id && normalizeUuid(e.characteristic) === want) cb(Uint8Array.from(e.value));
    });
    try {
      await BleManager.startNotification(id, service, characteristic);
    } catch (err) {
      sub.remove();
      throw err;
    }
    return () => {
      sub.remove();
      BleManager.stopNotification(id, service, characteristic).catch(() => {});
    };
  }

  onDisconnect(cb: (id: string) => void): Unsubscribe {
    const sub = BleManager.onDisconnectPeripheral((e) => cb(e.peripheral));
    return () => sub.remove();
  }

  onRestore(cb: (ids: string[]) => void): Unsubscribe {
    const sub = BleManager.onCentralManagerWillRestoreState((e) => cb(e.peripherals.map((p) => p.id)));
    return () => sub.remove();
  }
}
