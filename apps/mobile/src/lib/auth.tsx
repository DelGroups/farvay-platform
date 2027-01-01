import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, authCall, setToken } from './api';
import { forgetAll, loadToken, saveToken } from './store';
import type { Me } from './types';

type Auth = {
  ready: boolean;
  me: Me | null;
  sendCode: (email: string) => Promise<void>;
  signIn: (email: string, code: string) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
};

const Ctx = createContext<Auth | null>(null);

/** Sign-in is the site's email code (ADR 0005): six numbers by email, no password. The session comes back as a bearer token. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Me | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ me: Me }>('/api/v1/me');
      setMe(r.me);
    } catch (e) {
      if ((e as { status?: number }).status === 401) {
        setToken(null);
        await saveToken(null);
        setMe(null);
      }
    }
  }, []);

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
        setToken(null);
        await saveToken(null);
        await forgetAll();
        setMe(null);
      },
    }),
    [ready, me, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): Auth {
  const a = useContext(Ctx);
  if (!a) throw new Error('useAuth outside AuthProvider');
  return a;
}
