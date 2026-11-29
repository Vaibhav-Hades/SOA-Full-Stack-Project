import { useCallback, useState } from 'react';
import { Pause, Play, Radar } from 'lucide-react';
import { ApiError, requestRaw, type RequestOptions } from '../api/http';
import { useAuth } from '../context/AuthContext';
import { useInterval } from '../hooks';

// Real HTTP requests through the API Gateway, exactly like the customer site makes them.
interface Probe { id: string; label: string; path: string; opts: RequestOptions; expect: number; note: string }
const PROBES: Probe[] = [
  { id: 'auth', label: 'Auth · who am I', path: '/auth/me', opts: { silent401: true, quiet: true }, expect: 200, note: 'GET /api/auth/me' },
  { id: 'restaurants', label: 'Restaurants list', path: '/restaurants', opts: { silent401: true, quiet: true }, expect: 200, note: 'GET /api/restaurants' },
  { id: 'orders', label: 'Order instance', path: '/orders/instance', opts: { silent401: true, quiet: true }, expect: 200, note: 'GET /api/orders/instance' },
  { id: 'payments', label: 'Payments list', path: '/payments', opts: { silent401: true, quiet: true }, expect: 200, note: 'GET /api/payments' },
  { id: 'noauth', label: 'Security: no token', path: '/restaurants', opts: { auth: false, silent401: true, quiet: true }, expect: 401, note: 'GET /api/restaurants without JWT → expect 401' },
];

interface Result { status: number | null; ms: number | null; ok: boolean; text: string; at: number }

export function Probes() {
  const { user } = useAuth();
  const [results, setResults] = useState<Record<string, Result>>({});
  const [auto, setAuto] = useState(true);

  const runAll = useCallback(async () => {
    await Promise.all(PROBES.map(async (p) => {
      if (p.opts.auth !== false && !user) return;
      const t0 = performance.now();
      try {
        const r = await requestRaw<unknown>(p.path, p.opts);
        const text = typeof r.data === 'string' ? r.data : Array.isArray(r.data) ? `${r.data.length} records` : 'OK';
        setResults((s) => ({ ...s, [p.id]: { status: r.status, ms: r.ms, ok: r.status === p.expect, text, at: Date.now() } }));
      } catch (e) {
        const ae = e instanceof ApiError ? e : null;
        setResults((s) => ({ ...s, [p.id]: { status: ae?.status ?? null, ms: Math.round(performance.now() - t0), ok: ae?.status === p.expect, text: ae?.status === p.expect ? 'Rejected as expected' : (e as Error).message, at: Date.now() } }));
      }
    }));
  }, [user]);

  useInterval(runAll, auto ? 4000 : null);

  return (
    <section className="ops-section">
      <div className="ops-section__head">
        <div><h2><Radar size={18} /> Live gateway probes</h2><p>Real requests through <code>localhost:8080</code> every 4 s{user ? ` using ${user.username}'s JWT` : ''}.</p></div>
        <button className="ops-btn" onClick={() => setAuto(!auto)}>{auto ? <><Pause size={14} /> Pause</> : <><Play size={14} /> Resume</>}</button>
      </div>
      {!user && <div className="ops-alert">Sign in on the customer site (same browser) to enable authenticated probes and the load-balancing test.</div>}
      <div className="probes">
        {PROBES.map((p) => {
          const r = results[p.id];
          const locked = p.opts.auth !== false && !user;
          return (
            <div key={p.id} className={`probe ${locked ? 'probe--locked' : !r ? '' : r.ok ? 'probe--ok' : 'probe--bad'}`}>
              <div className="probe__top"><strong>{p.label}</strong><span className="ops-mono">{r ? (r.status ?? 'ERR') : '…'}</span></div>
              <span className="ops-mono small">{p.note}</span>
              <span className="probe__text">{locked ? 'needs customer sign-in' : r ? `${r.text}${r.ms !== null ? ` · ${r.ms} ms` : ''}` : 'waiting…'}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
