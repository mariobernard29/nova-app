/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';

import { migrate } from '../migrations';
import type { SqlDb, SqlValue } from '../sql';

/** SqlDb over node:sqlite, so the real SQL runs in tests. */
export function nodeSqlDb(path = ':memory:'): SqlDb {
  const db = new DatabaseSync(path);
  let depth = 0;
  const sqlDb: SqlDb = {
    exec: (sql) => db.exec(sql),
    run: (sql, params: SqlValue[] = []) => ({ changes: Number(db.prepare(sql).run(...params).changes) }),
    all: <T>(sql: string, params: SqlValue[] = []) => db.prepare(sql).all(...params) as T[],
    tx<T>(fn: () => T): T {
      if (depth > 0) return fn();
      depth++;
      db.exec('BEGIN');
      try {
        const r = fn();
        db.exec('COMMIT');
        return r;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      } finally {
        depth--;
      }
    },
  };
  return sqlDb;
}

export function migratedDb(): SqlDb {
  const db = nodeSqlDb();
  migrate(db);
  return db;
}
