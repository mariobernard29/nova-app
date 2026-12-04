import type { SupabaseClient } from '@supabase/supabase-js';

import type { CloudApi } from './sync';

/** CloudApi over supabase-js. RLS limits every query to the signed-in user's rows. */
export function supabaseCloud(client: SupabaseClient): CloudApi {
  return {
    async upsert(table, rows, onConflict) {
      if (rows.length === 0) return;
      const { error } = await client.from(table).upsert(rows, { onConflict });
      if (error) throw new Error(`${table}: ${error.message}`);
    },
    async select<T>(table: Parameters<CloudApi['select']>[0], since?: { column: string; value: string }) {
      let q = client.from(table).select('*');
      if (since) q = q.gte(since.column, since.value);
      const { data, error } = await q;
      if (error) throw new Error(`${table}: ${error.message}`);
      return (data ?? []) as T[];
    },
  };
}
