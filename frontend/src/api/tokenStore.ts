// JWT storage. localStorage is used so the customer site and the jury dashboard (often separate tabs)
// share one session. The token is never logged or rendered, React escapes all output, and the token is
// discarded as soon as it expires or the gateway rejects it.
const KEY = 'thaali.jwt';

interface JwtPayload { sub?: string; exp?: number; iat?: number }

/** Decode one segment of a JWT (0 = header, 1 = payload). Decoding is not verification. */
export function decodeJwtPart<T = Record<string, unknown>>(token: string, index: 0 | 1): T | null {
  try {
    const part = token.split('.')[index];
    if (!part) return null;
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

function decode(token: string): JwtPayload | null {
  return decodeJwtPart<JwtPayload>(token, 1);
}

export const tokenStore = {
  get(): string | null {
    try { return localStorage.getItem(KEY); } catch { return null; }
  },
  set(token: string) {
    try { localStorage.setItem(KEY, token); } catch { /* storage blocked */ }
  },
  clear() {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  },
  payload(token: string | null = localStorage.getItem(KEY)): JwtPayload | null {
    return token ? decode(token) : null;
  },
  /** Expiry in ms since epoch, or null if unknown. */
  expiresAt(token: string | null = localStorage.getItem(KEY)): number | null {
    const exp = token ? decode(token)?.exp : undefined;
    return exp ? exp * 1000 : null;
  },
  isExpired(token: string | null = localStorage.getItem(KEY)): boolean {
    if (!token) return true;
    const p = decode(token);
    if (!p) return true;
    return !!p.exp && p.exp * 1000 <= Date.now() + 5_000;
  },
};

export function looksLikeJwt(value: unknown): value is string {
  return typeof value === 'string' && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(value.trim());
}
