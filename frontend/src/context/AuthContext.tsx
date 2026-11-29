import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { authApi } from '../api/services';
import { ApiError, setUnauthorizedHandler } from '../api/http';
import { tokenStore } from '../api/tokenStore';
import type { RegisterRequest, User } from '../types';
import { useToast } from './ToastContext';

const USER_KEY = 'thaali.user';

interface AuthState {
  user: User | null;
  /** true while the stored token is being validated on load */
  restoring: boolean;
  login: (username: string, password: string) => Promise<User>;
  register: (body: RegisterRequest) => Promise<User>;
  logout: (reason?: string) => void;
  expiresAt: number | null;
}

const Ctx = createContext<AuthState | null>(null);

function readCachedUser(): User | null {
  try { const v = localStorage.getItem(USER_KEY); return v ? (JSON.parse(v) as User) : null; } catch { return null; }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [user, setUser] = useState<User | null>(() => (tokenStore.isExpired() ? null : readCachedUser()));
  const [restoring, setRestoring] = useState<boolean>(() => !tokenStore.isExpired());
  const [expiresAt, setExpiresAt] = useState<number | null>(() => tokenStore.expiresAt());

  const logout = useCallback((reason?: string) => {
    const hadSession = !!tokenStore.get();
    tokenStore.clear();
    try { localStorage.removeItem(USER_KEY); } catch { /* ignore */ }
    setUser(null);
    setExpiresAt(null);
    if (reason && hadSession) toast.warning('Signed out', reason);
  }, [toast]);

  // Any 401 from the gateway -> drop the session.
  useEffect(() => {
    setUnauthorizedHandler((reason) => logout(reason));
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // Validate a stored token on load (handles expired / revoked tokens).
  useEffect(() => {
    if (tokenStore.isExpired()) { if (tokenStore.get()) logout('Your session has expired. Please sign in again.'); setRestoring(false); return; }
    authApi.me(true)
      .then((u) => { setUser(u); localStorage.setItem(USER_KEY, JSON.stringify(u)); })
      .catch((e) => {
        if (e instanceof ApiError && e.kind === 'UNAUTHORIZED') logout('Your session is no longer valid. Please sign in again.');
        // Auth Service / gateway down: keep the cached profile so the user is not logged out by an outage.
      })
      .finally(() => setRestoring(false));
  }, [logout]);

  // Auto-logout at token expiry.
  useEffect(() => {
    if (!expiresAt) return;
    const ms = expiresAt - Date.now();
    if (ms <= 0) { logout('Your session has expired. Please sign in again.'); return; }
    const t = setTimeout(() => logout('Your session has expired. Please sign in again.'), Math.min(ms, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [expiresAt, logout]);

  // Keep tabs (customer site + jury dashboard) in sync.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'thaali.jwt') {
        if (!e.newValue) { setUser(null); setExpiresAt(null); }
        else { setUser(readCachedUser()); setExpiresAt(tokenStore.expiresAt()); }
      }
      if (e.key === USER_KEY && e.newValue) setUser(readCachedUser());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const token = await authApi.login(username, password);
    tokenStore.set(token);
    try {
      const me = await authApi.me(true);
      localStorage.setItem(USER_KEY, JSON.stringify(me));
      setUser(me);
      setExpiresAt(tokenStore.expiresAt());
      return me;
    } catch (e) {
      tokenStore.clear();
      throw e;
    }
  }, []);

  const register = useCallback((body: RegisterRequest) => authApi.register(body), []);

  const value = useMemo(() => ({ user, restoring, login, register, logout, expiresAt }), [user, restoring, login, register, logout, expiresAt]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}
