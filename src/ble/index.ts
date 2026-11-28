import { MockTransport } from '@/devices/mock/MockTransport';

import type { BleTransport } from './types';

/** Web has no BLE: always the simulated Y25 (UI preview only). Native: index.native.ts. */
export function createTransport(): BleTransport {
  return new MockTransport();
}
