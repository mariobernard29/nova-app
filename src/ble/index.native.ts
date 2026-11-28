import { MockTransport } from '@/devices/mock/MockTransport';

import { BleManagerTransport } from './BleManagerTransport';
import type { BleTransport } from './types';

/** EXPO_PUBLIC_DEVICE=mock runs the app against the simulated Y25 (iOS simulator / Android emulator). */
export function createTransport(): BleTransport {
  return process.env.EXPO_PUBLIC_DEVICE === 'mock' ? new MockTransport() : new BleManagerTransport();
}
