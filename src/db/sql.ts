/**
 * Minimal synchronous SQL surface. Implemented by expo-sqlite (SQLCipher) in the app and by
 * node:sqlite in tests, so the repository and its SQL are tested for real.
 */
export type SqlValue = string | number | null;

export interface SqlDb {
  exec(sql: string): void;
  run(sql: string, params?: SqlValue[]): { changes: number };
  all<T>(sql: string, params?: SqlValue[]): T[];
  /** Runs `fn` in a transaction (rolled back if it throws). */
  tx<T>(fn: () => T): T;
}

export function first<T>(db: SqlDb, sql: string, params?: SqlValue[]): T | null {
  return db.all<T>(sql, params)[0] ?? null;
}
