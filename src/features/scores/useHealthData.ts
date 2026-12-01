import { useEffect, useState } from 'react';

import type { HealthRepo } from '@/db/healthRepo';
import { useSync } from '@/stores/syncStore';

/** Runs `read(repo)` once the DB is open and again after every sync. */
export function useHealthData<T>(read: (repo: HealthRepo) => T, deps: unknown[] = []): { data: T | null; error: string | null } {
  const dataVersion = useSync((s) => s.dataVersion);
  const repoOf = useSync((s) => s.repo);
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });

  useEffect(() => {
    let alive = true;
    repoOf()
      .then((repo) => alive && setState({ data: read(repo), error: null }))
      .catch((e: unknown) => alive && setState({ data: null, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      alive = false;
    };
  }, [dataVersion, repoOf, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps

  return state;
}
