import { Storage } from 'expo-sqlite/kv-store';

/** Small persistent key-value store (non-sensitive settings only; health data goes to the encrypted DB in M3). */
export const kv = {
  get: (key: string) => Storage.getItemAsync(key),
  set: (key: string, value: string) => Storage.setItemAsync(key, value),
  remove: (key: string) => Storage.removeItemAsync(key).then(() => undefined),
};
