import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { api, ApiError } from './api';

/** Reads one API path; `every` re-reads it (ms) while the screen is open, for offers and live rides. */
export function useApi<T>(path: string | null, every?: number) {
  const [got, setGot] = useState<{ path: string; data: T | null; error: ApiError | null } | null>(null);
  const alive = useRef(true);

  /** Reads again; resolves with the new data (null when the read failed). */
  const load = useCallback(async (): Promise<T | null> => {
    if (!path) return null;
    try {
      const d = await api<T>(path);
      if (alive.current) setGot({ path, data: d, error: null });
      return d;
    } catch (e) {
      if (alive.current) setGot((g) => ({ path, data: g?.path === path ? g.data : null, error: e as ApiError }));
      return null;
    }
  }, [path]);

  useEffect(() => {
    alive.current = true;
    const first = setTimeout(load, 0);
    // Repeated reads pause while the app is in the background (no calls every few seconds from a pocket).
    const t = every && path ? setInterval(() => { if (AppState.currentState === 'active') load(); }, every) : undefined;
    return () => {
      alive.current = false;
      clearTimeout(first);
      if (t) clearInterval(t);
    };
  }, [path, every, load]);

  const mine = got && got.path === path ? got : null;
  return { data: mine?.data ?? null, error: mine?.error ?? null, loading: Boolean(path) && !mine, reload: load };
}
