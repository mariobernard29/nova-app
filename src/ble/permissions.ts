import { PermissionsAndroid, Platform } from 'react-native';

export type PermissionResult = 'granted' | 'denied' | 'blocked';

/**
 * Android 12+: BLUETOOTH_SCAN (declared with neverForLocation) + BLUETOOTH_CONNECT.
 * Android ≤ 11: ACCESS_FINE_LOCATION is required to scan.
 * iOS: the system prompt appears when the central manager starts; denial shows up as state 'unauthorized'.
 */
export async function requestBlePermissions(): Promise<PermissionResult> {
  if (Platform.OS !== 'android') return 'granted';
  const api = typeof Platform.Version === 'number' ? Platform.Version : parseInt(String(Platform.Version), 10);
  const P = PermissionsAndroid.PERMISSIONS;
  const wanted = api >= 31 ? [P.BLUETOOTH_SCAN, P.BLUETOOTH_CONNECT] : [P.ACCESS_FINE_LOCATION];
  const res = await PermissionsAndroid.requestMultiple(wanted);
  const values = wanted.map((p) => res[p]);
  if (values.every((v) => v === PermissionsAndroid.RESULTS.GRANTED)) return 'granted';
  if (values.some((v) => v === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN)) return 'blocked';
  return 'denied';
}

export async function hasBlePermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const api = typeof Platform.Version === 'number' ? Platform.Version : parseInt(String(Platform.Version), 10);
  const P = PermissionsAndroid.PERMISSIONS;
  const wanted = api >= 31 ? [P.BLUETOOTH_SCAN, P.BLUETOOTH_CONNECT] : [P.ACCESS_FINE_LOCATION];
  const checks = await Promise.all(wanted.map((p) => PermissionsAndroid.check(p)));
  return checks.every(Boolean);
}
