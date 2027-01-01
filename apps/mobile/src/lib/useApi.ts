import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';

/** Reads one API path; `every` re-reads it (ms) while the screen is open, for offers and live rides. */
export function useApi<T>(path: string | null, every?: number) {
  const [got, setGot] = useState<{ path: string; data: T | null; error: ApiError | null } | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    if (!path) return;
    try {
      const d = await api<T>(path);
      if (alive.current) setGot({ path, data: d, error: null });
    } catch (e) {
      if (alive.current) setGot((g) => ({ path, data: g?.path === path ? g.data : null, error: e as ApiError }));
    }
  }, [path]);

  useEffect(() => {
    alive.current = true;
    const first = setTimeout(load, 0);
    const t = every && path ? setInterval(load, every) : undefined;
    return () => {
      alive.current = false;
      clearTimeout(first);
      if (t) clearInterval(t);
    };
  }, [path, every, load]);

  const mine = got && got.path === path ? got : null;
  return { data: mine?.data ?? null, error: mine?.error ?? null, loading: Boolean(path) && !mine, reload: load };
}
