/**
 * Minimal BLE central API the app needs. Implemented by BleManagerTransport (react-native-ble-manager)
 * and MockTransport (simulated Y25). Everything above this layer is library-agnostic.
 */

export type Unsubscribe = () => void;

export type AdapterState = 'on' | 'off' | 'unauthorized' | 'unsupported' | 'unknown';

export interface ScanResult {
  id: string;
  name: string;
  rssi: number;
}

export interface ScanOptions {
  seconds: number;
  /** Only report devices whose advertised name starts with one of these. */
  namePrefixes?: string[];
}

export interface BleTransport {
  readonly kind: 'native' | 'mock';
  start(): Promise<void>;
  state(): Promise<AdapterState>;
  onStateChange(cb: (s: AdapterState) => void): Unsubscribe;

  /** Resolves when the scan ends (timeout or stopScan). */
  scan(opts: ScanOptions, onResult: (r: ScanResult) => void): Promise<void>;
  stopScan(): Promise<void>;

  connect(id: string, opts?: { autoConnect?: boolean }): Promise<void>;
  disconnect(id: string): Promise<void>;
  isConnected(id: string): Promise<boolean>;
  /** Discovers services; returns the normalized service UUIDs found. */
  discover(id: string): Promise<string[]>;
  requestMtu(id: string, mtu: number): Promise<number | null>;

  read(id: string, service: string, characteristic: string): Promise<Uint8Array>;
  write(id: string, service: string, characteristic: string, data: Uint8Array, withResponse?: boolean): Promise<void>;
  subscribe(id: string, service: string, characteristic: string, cb: (data: Uint8Array) => void): Promise<Unsubscribe>;

  onDisconnect(cb: (id: string) => void): Unsubscribe;
  /** iOS state restoration: peripherals iOS kept connected while the app was terminated. */
  onRestore(cb: (ids: string[]) => void): Unsubscribe;
}

const BASE_SUFFIX = '-0000-1000-8000-00805f9b34fb';

/** Lowercase; 128-bit UUIDs on the Bluetooth base collapse to their 16-bit form ("2a26"). */
export function normalizeUuid(uuid: string): string {
  const u = uuid.toLowerCase();
  if (u.length === 36 && u.startsWith('0000') && u.endsWith(BASE_SUFFIX)) return u.slice(4, 8);
  return u;
}
