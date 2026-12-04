/**
 * Encrypted local database (SQLCipher via expo-sqlite `useSQLCipher`).
 * The 256-bit key is random, generated once and kept in the Keychain/Keystore (expo-secure-store);
 * it never leaves the device. If the file can't be opened with the key (e.g. an OS backup restored
 * the DB but not the key), the DB is recreated: the band still holds the last 7 days.
 */
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';

import { HealthRepo } from './healthRepo';
import { migrate } from './migrations';
import type { SqlDb, SqlValue } from './sql';

const DB_NAME = 'nova.db';
const KEY_ID = 'nova.db.key.v1';

export class DatabaseNotEncryptedError extends Error {
  constructor() {
    super('SQLCipher no está compilado en esta app: la base de datos no estaría cifrada.');
    this.name = 'DatabaseNotEncryptedError';
  }
}

function wrap(db: SQLite.SQLiteDatabase): SqlDb {
  let depth = 0;
  return {
    exec: (sql) => db.execSync(sql),
    run: (sql, params: SqlValue[] = []) => ({ changes: db.runSync(sql, params).changes }),
    all: <T>(sql: string, params: SqlValue[] = []) => db.getAllSync<T>(sql, params),
    tx<T>(fn: () => T): T {
      if (depth > 0) return fn();
      let out!: T;
      depth++;
      try {
        db.withTransactionSync(() => {
          out = fn();
        });
      } finally {
        depth--;
      }
      return out;
    },
  };
}

async function loadKey(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_ID);
  if (existing) return existing;
  const key = Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
  // AFTER_FIRST_UNLOCK: background sync must be able to open the DB while the phone is locked.
  await SecureStore.setItemAsync(KEY_ID, key, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
  return key;
}

function openWithKey(key: string): SQLite.SQLiteDatabase {
  const db = SQLite.openDatabaseSync(DB_NAME, { enableChangeListener: true });
  db.execSync(`PRAGMA key = "x'${key}'"`);
  db.getAllSync('SELECT count(*) FROM sqlite_master'); // throws if the key doesn't match
  return db;
}

async function open(): Promise<HealthRepo> {
  const key = await loadKey();
  let db: SQLite.SQLiteDatabase;
  try {
    db = openWithKey(key);
  } catch {
    try {
      SQLite.deleteDatabaseSync(DB_NAME);
    } catch {
      // nothing to delete
    }
    db = openWithKey(key);
  }
  const cipher = db.getFirstSync<{ cipher_version: string }>('PRAGMA cipher_version');
  if (!cipher?.cipher_version) throw new DatabaseNotEncryptedError();
  db.execSync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  rawDb = db;
  const sql = wrap(db);
  migrate(sql);
  return new HealthRepo(sql);
}

let repo: Promise<HealthRepo> | null = null;
let rawDb: SQLite.SQLiteDatabase | null = null;

/** Deletes every health record on this phone: the encrypted DB file and its key (Ajustes → Privacidad). */
export async function wipeHealthData(): Promise<void> {
  try {
    rawDb?.closeSync();
  } catch {
    // already closed
  }
  rawDb = null;
  repo = null;
  try {
    SQLite.deleteDatabaseSync(DB_NAME);
  } catch {
    // nothing to delete
  }
  await SecureStore.deleteItemAsync(KEY_ID);
}

export function getHealthRepo(): Promise<HealthRepo> {
  repo ??= open().catch((e) => {
    repo = null; // allow a retry later
    throw e;
  });
  return repo;
}

export const DB_ENCRYPTED = true;
