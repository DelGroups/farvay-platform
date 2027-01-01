import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, authCall, setToken } from './api';
import { forgetReminders } from './remind';
import { forgetAll, loadMe, loadToken, saveMe, saveToken } from './store';
import type { Me } from './types';

type Auth = {
  ready: boolean;
  me: Me | null;
  /** true when `me` comes from the phone because the server could not be reached. */
  offline: boolean;
  sendCode: (email: string) => Promise<void>;
  signIn: (email: string, code: string) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  refresh: () => Promise<void>;
};

const Ctx = createContext<Auth | null>(null);

/** Sign-in is the site's email code (ADR 0005): six numbers by email, no password. The session comes back as a bearer token. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [offline, setOffline] = useState(false);

  const forget = useCallback(async () => {
    setToken(null);
    await saveToken(null);
    await forgetAll();
    await forgetReminders();
    setMe(null);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ me: Me }>('/api/v1/me');
      // Another person than the one the phone remembers: the old tickets must not show for them.
      const last = await loadMe();
      if (last && last.id !== r.me.id) {
        await forgetAll();
        await forgetReminders();
      }
      await saveMe(r.me);
      setMe(r.me);
      setOffline(false);
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 401) await forget();
      else if (status === 0) {
        // No internet: keep showing the last traveller's saved tickets.
        const last = await loadMe();
        if (last) {
          setMe({ id: last.id, email: last.email, name: '', guest: false });
          setOffline(true);
        }
      }
    }
  }, [forget]);

  useEffect(() => {
    (async () => {
      const t = await loadToken();
      if (t) {
        setToken(t);
        await refresh();
      }
      setReady(true);
    })();
  }, [refresh]);

  const value = useMemo<Auth>(
    () => ({
      ready,
      me,
      offline,
      refresh,
      sendCode: async (email) => {
        await authCall('/email-otp/send-verification-otp', { email, type: 'sign-in' });
      },
      signIn: async (email, code) => {
        const { token } = await authCall('/sign-in/email-otp', { email, otp: code });
        if (!token) throw new Error('Sign-in did not finish. Please try again.');
        setToken(token);
        await saveToken(token);
        await refresh();
      },
      signOut: async () => {
        try {
          await authCall('/sign-out', {});
        } catch {
          /* the phone forgets the session either way */
        }
        await forget();
      },
      // The account is deleted on the server (signing in within 30 days brings it back), then the phone forgets everything.
      deleteAccount: async () => {
        await api('/api/v1/me', { method: 'DELETE' });
        await forget();
      },
    }),
    [ready, me, offline, refresh, forget],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): Auth {
  const a = useContext(Ctx);
  if (!a) throw new Error('useAuth outside AuthProvider');
  return a;
}
