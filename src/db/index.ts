/**
 * Web (simulator UI only): expo-sqlite's wa-sqlite build, unencrypted (no SQLCipher on web).
 * Needs the COOP/COEP headers set in metro.config.js.
 */
import * as SQLite from 'expo-sqlite';

import { HealthRepo } from './healthRepo';
import { migrate } from './migrations';
import type { SqlDb, SqlValue } from './sql';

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

let repo: Promise<HealthRepo> | null = null;
let rawDb: SQLite.SQLiteDatabase | null = null;

export async function wipeHealthData(): Promise<void> {
  await rawDb?.closeAsync().catch(() => undefined);
  rawDb = null;
  repo = null;
  await SQLite.deleteDatabaseAsync('nova-web.db').catch(() => undefined);
}

export function getHealthRepo(): Promise<HealthRepo> {
  repo ??= (async () => {
    if (typeof SharedArrayBuffer === 'undefined') {
      // Expo CLI serves exactly "/" without the COOP/COEP headers (every other route has them):
      // reload through "/home", which redirects back to "/" client-side.
      if (typeof window !== 'undefined' && window.location.pathname === '/' && !sessionStorage.getItem('nova.isolationReload')) {
        sessionStorage.setItem('nova.isolationReload', '1');
        window.location.replace('/home' + window.location.search);
      }
      throw new Error('El simulador web necesita aislamiento entre orígenes: recarga la página (Ctrl+Shift+R).');
    }
    sessionStorage.removeItem('nova.isolationReload');
    // Await the async open so the wa-sqlite worker is loaded before the sync API is used.
    rawDb = await SQLite.openDatabaseAsync('nova-web.db');
    const sql = wrap(rawDb);
    migrate(sql);
    return new HealthRepo(sql);
  })().catch((e) => {
    repo = null;
    throw e;
  });
  return repo;
}

export const DB_ENCRYPTED = false;
