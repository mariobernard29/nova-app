import type { ScanResult } from '@/ble/types';

import type { DeviceAdapter, DeviceModel } from './types';
import { createY25Adapter } from './yawell/Y25Adapter';

export const adapters: DeviceAdapter[] = [createY25Adapter()];

export const adapterFor = (r: Pick<ScanResult, 'name'>) => adapters.find((a) => a.matches(r)) ?? null;
export const adapterByModel = (m: DeviceModel) => adapters.find((a) => a.model === m) ?? null;
export const allNamePrefixes = () => adapters.flatMap((a) => a.namePrefixes);
