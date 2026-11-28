/**
 * Simulated BLE world with one fake Y25 that speaks the real byte protocol.
 * Lets the real Y25Adapter run in the iOS simulator, Android emulator, web and tests.
 */
import {
  normalizeUuid,
  type AdapterState,
  type BleTransport,
  type ScanOptions,
  type ScanResult,
  type Unsubscribe,
} from '@/ble/types';
import { UUID } from '@/protocol';

import { FakeY25, type FakeY25Options } from './FakeY25';

export interface MockTransportOptions extends FakeY25Options {
  /** Simulated latency for connect/discover (ms). */
  latencyMs?: number;
  initialState?: AdapterState;
}

const wait = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

export class MockTransport implements BleTransport {
  readonly kind = 'mock' as const;
  readonly device: FakeY25;
  private adapterState: AdapterState;
  private connected = false;
  private stateCbs = new Set<(s: AdapterState) => void>();
  private disconnectCbs = new Set<(id: string) => void>();
  private notifyCbs = new Map<string, (d: Uint8Array) => void>();
  private scanTimer: ReturnType<typeof setTimeout> | null = null;
  private scanResolve: (() => void) | null = null;
  private readonly latency: number;

  constructor(opts: MockTransportOptions = {}) {
    this.latency = opts.latencyMs ?? 300;
    this.adapterState = opts.initialState ?? 'on';
    this.device = new FakeY25(opts, (char, data) => this.notifyCbs.get(normalizeUuid(char))?.(data));
  }

  // ---- test / dev controls
  setAdapterState(s: AdapterState) {
    this.adapterState = s;
    if (s !== 'on' && this.connected) this.dropConnection();
    this.stateCbs.forEach((cb) => cb(s));
  }
  /** Simulate the band going out of range or being taken by another phone. */
  dropConnection() {
    if (!this.connected) return;
    this.connected = false;
    this.notifyCbs.clear();
    this.device.onDisconnect();
    this.disconnectCbs.forEach((cb) => cb(this.device.id));
  }

  // ---- BleTransport
  async start() {}
  async state() {
    return this.adapterState;
  }
  onStateChange(cb: (s: AdapterState) => void): Unsubscribe {
    this.stateCbs.add(cb);
    return () => this.stateCbs.delete(cb);
  }

  scan(opts: ScanOptions, onResult: (r: ScanResult) => void): Promise<void> {
    if (this.adapterState !== 'on') return Promise.reject(new Error('Bluetooth is off'));
    return new Promise((resolve) => {
      this.scanResolve = resolve;
      setTimeout(
        () => {
          if (!this.connected && this.device.advertising) {
            const r = { id: this.device.id, name: this.device.name, rssi: -48 };
            if (!opts.namePrefixes || opts.namePrefixes.some((p) => r.name.startsWith(p))) onResult(r);
          }
        },
        Math.min(this.latency * 2, 800),
      );
      this.scanTimer = setTimeout(() => this.finishScan(), opts.seconds * 1000);
    });
  }
  private finishScan() {
    if (this.scanTimer) clearTimeout(this.scanTimer);
    this.scanTimer = null;
    this.scanResolve?.();
    this.scanResolve = null;
  }
  async stopScan() {
    this.finishScan();
  }

  async connect(id: string) {
    await wait(this.latency);
    if (this.adapterState !== 'on') throw new Error('Bluetooth is off');
    if (id !== this.device.id || !this.device.advertising) throw new Error('Device not found');
    this.connected = true;
  }
  async disconnect(id: string) {
    if (id === this.device.id && this.connected) {
      this.connected = false;
      this.notifyCbs.clear();
      this.device.onDisconnect();
      this.disconnectCbs.forEach((cb) => cb(id));
    }
  }
  async isConnected(id: string) {
    return this.connected && id === this.device.id;
  }
  async discover() {
    await wait(this.latency / 2);
    this.assertConnected();
    return [UUID.uartService, UUID.bigService, UUID.deviceInfoService];
  }
  async requestMtu() {
    return 247;
  }
  async read(_id: string, _svc: string, ch: string) {
    this.assertConnected();
    const c = normalizeUuid(ch);
    const s = c === UUID.firmwareRevision ? this.device.firmware : c === UUID.hardwareRevision ? this.device.hardware : '';
    return Uint8Array.from(s, (x) => x.charCodeAt(0));
  }
  async write(_id: string, _svc: string, ch: string, data: Uint8Array) {
    this.assertConnected();
    this.device.receive(normalizeUuid(ch), data);
  }
  async subscribe(_id: string, _svc: string, ch: string, cb: (d: Uint8Array) => void) {
    this.assertConnected();
    const key = normalizeUuid(ch);
    this.notifyCbs.set(key, cb);
    return () => this.notifyCbs.delete(key);
  }
  onDisconnect(cb: (id: string) => void): Unsubscribe {
    this.disconnectCbs.add(cb);
    return () => this.disconnectCbs.delete(cb);
  }
  onRestore(): Unsubscribe {
    return () => {};
  }

  private assertConnected() {
    if (!this.connected) throw new Error('Not connected');
  }
}
