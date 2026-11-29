import { useState } from 'react';
import { ArrowRight, Copy, Eye, EyeOff, KeyRound, Play, ShieldCheck, ShieldX } from 'lucide-react';
import { Link } from 'react-router-dom';
import { decodeJwtPart, tokenStore } from '../api/tokenStore';
import { logRequest, useRequestLog } from '../api/requestLog';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useNow, ago } from '../hooks';
import { Spinner } from '../components/feedback';

const fmtDate = (sec: number) => new Date(sec * 1000).toLocaleString();
const fmtDuration = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  const m = Math.floor(t / 60);
  return `${m}m ${String(t % 60).padStart(2, '0')}s`;
};
const mask = (s: string) => (s.length <= 14 ? s : `${s.slice(0, 10)}…${s.slice(-4)}`);

type Kind = 'valid' | 'none' | 'tampered';
interface TestResult { kind: Kind; status: number | null; ms: number | null; why: string | null; body: string; expected: number }

const TESTS: { kind: Kind; label: string; sub: string; expected: number }[] = [
  { kind: 'valid', label: 'Valid token', sub: 'real JWT from login', expected: 200 },
  { kind: 'none', label: 'No token', sub: 'Authorization header omitted', expected: 401 },
  { kind: 'tampered', label: 'Tampered token', sub: 'last signature character changed', expected: 401 },
];

export function JwtInspector() {
  const { user } = useAuth();
  const toast = useToast();
  const now = useNow(1000);
  const log = useRequestLog();
  const [reveal, setReveal] = useState(false);
  const [running, setRunning] = useState<Kind | null>(null);
  const [results, setResults] = useState<Partial<Record<Kind, TestResult>>>({});

  const token = tokenStore.get();
  const parts = token ? token.split('.') : [];
  const header = token ? decodeJwtPart(token, 0) : null;
  const payload = token ? decodeJwtPart<{ sub?: string; iat?: number; exp?: number }>(token, 1) : null;
  const secondsLeft = payload?.exp ? payload.exp - now / 1000 : null;
  const lifetime = payload?.exp && payload.iat ? payload.exp - payload.iat : null;
  const pctLeft = secondsLeft !== null && lifetime ? Math.max(0, Math.min(100, (secondsLeft / lifetime) * 100)) : 0;

  const copy = async () => {
    if (!token) return;
    try { await navigator.clipboard.writeText(token); toast.success('Token copied', 'Paste it into Swagger → Authorize.'); }
    catch { toast.error('Could not copy', 'Clipboard access was blocked by the browser.'); }
  };

  const run = async (kind: Kind) => {
    if (!token) return;
    setRunning(kind);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (kind === 'valid') headers.Authorization = `Bearer ${token}`;
    if (kind === 'tampered') {
      const last = token.slice(-1);
      headers.Authorization = `Bearer ${token.slice(0, -1)}${last === 'A' ? 'B' : 'A'}`;
    }
    const t0 = performance.now();
    const expected = TESTS.find((t) => t.kind === kind)!.expected;
    try {
      // Plain fetch (not the app client) so a 401 here does NOT sign the operator out.
      const res = await fetch('/api/restaurants', { headers });
      const ms = Math.round(performance.now() - t0);
      const text = await res.text();
      const www = res.headers.get('www-authenticate');
      const why = www
        ? (www.match(/error_description="([^"]+)"/)?.[1] ?? 'No credentials supplied — gateway asks for a Bearer token (WWW-Authenticate: Bearer)')
        : null;
      setResults((r) => ({ ...r, [kind]: { kind, status: res.status, ms, why, body: text.slice(0, 90), expected } }));
      logRequest({ method: 'GET', path: '/api/restaurants', status: res.status, ms, auth: kind !== 'none', service: 'Restaurant Service', note: `inspector test: ${kind}` });
    } catch (e) {
      setResults((r) => ({ ...r, [kind]: { kind, status: null, ms: null, why: (e as Error).message, body: '', expected } }));
    } finally { setRunning(null); }
  };

  return (
    <section id="jwt" className="ops-section">
      <div className="ops-section__head">
        <div>
          <h2><KeyRound size={18} /> JWT inspector</h2>
          <p>Where the token lives, what is inside it, and how the gateway treats it — all from this browser session.</p>
        </div>
        {token && <button className="ops-btn" onClick={copy}><Copy size={14} /> Copy token</button>}
      </div>

      <ol className="jwt-flow">
        <li><b>1 · Login</b><span><code>POST /api/auth/login</code> → Auth Service checks the BCrypt password and signs a token</span></li>
        <li><b>2 · Stored</b><span>Browser keeps it in <code>localStorage["thaali.jwt"]</code></span></li>
        <li><b>3 · Sent</b><span>Every API call adds <code>Authorization: Bearer …</code></span></li>
        <li><b>4 · Checked</b><span>API Gateway verifies signature + expiry before routing</span></li>
        <li><b>5 · Routed</b><span>Valid → service answers · Invalid → <code>401</code>, service never called</span></li>
      </ol>

      {!token || !user ? (
        <div className="ops-alert">No token in this browser. <Link to="/login" target="_blank">Sign in on the customer site</Link> (same browser), then come back — this panel updates automatically.</div>
      ) : (
        <>
          <div className="jwt-grid">
            <div className="jwt-card">
              <div className="jwt-card__head">
                <h3>Raw token</h3>
                <button className="ops-btn" onClick={() => setReveal(!reveal)}>{reveal ? <><EyeOff size={14} /> Hide</> : <><Eye size={14} /> Reveal</>}</button>
              </div>
              <p className="jwt-token ops-mono" aria-label="JSON Web Token">
                <span className="jwt-h">{reveal ? parts[0] : mask(parts[0] ?? '')}</span>.
                <span className="jwt-p">{reveal ? parts[1] : mask(parts[1] ?? '')}</span>.
                <span className="jwt-s">{reveal ? parts[2] : mask(parts[2] ?? '')}</span>
              </p>
              <dl className="jwt-facts">
                <div><dt>Stored in</dt><dd className="ops-mono">localStorage["thaali.jwt"]</dd></div>
                <div><dt>Sent as</dt><dd className="ops-mono">Authorization: Bearer {mask(token)}</dd></div>
                <div><dt>Signed with</dt><dd><b>{String(header?.alg ?? '?')}</b> — HMAC using a secret shared by Auth Service and Gateway</dd></div>
              </dl>
              <p className="ops-muted small">The browser can <b>decode</b> a token but cannot <b>verify</b> it: the secret never leaves the server. Only the gateway can say whether the signature is genuine.</p>
            </div>

            <div className="jwt-card">
              <h3>Decoded contents</h3>
              <div className="jwt-json">
                <span className="jwt-h">HEADER</span>
                <pre>{JSON.stringify(header, null, 2)}</pre>
                <span className="jwt-p">PAYLOAD (claims)</span>
                <pre>{JSON.stringify(payload, null, 2)}</pre>
              </div>
              <dl className="jwt-facts">
                <div><dt>sub</dt><dd>username <b>{payload?.sub}</b> · user #{user.id}</dd></div>
                <div><dt>iat</dt><dd>issued {payload?.iat ? fmtDate(payload.iat) : '—'}</dd></div>
                <div><dt>exp</dt><dd>expires {payload?.exp ? fmtDate(payload.exp) : '—'}{lifetime ? ` (lifetime ${fmtDuration(lifetime)})` : ''}</dd></div>
              </dl>
              <div className="jwt-life">
                <div className="jwt-life__bar"><span style={{ width: `${pctLeft}%` }} className={secondsLeft !== null && secondsLeft < 300 ? 'low' : ''} /></div>
                <strong className="ops-mono">{secondsLeft === null ? '—' : secondsLeft > 0 ? `${fmtDuration(secondsLeft)} left` : 'expired'}</strong>
              </div>
              <p className="ops-muted small">At expiry the website signs you out automatically and the gateway would answer 401.</p>
            </div>
          </div>

          <div className="jwt-card">
            <div className="jwt-card__head">
              <h3>Prove the gateway enforces it</h3>
              <span className="ops-muted small">three real requests to <code>GET /api/restaurants</code></span>
            </div>
            <div className="jwt-tests">
              {TESTS.map((t) => {
                const r = results[t.kind];
                const pass = r && r.status === r.expected;
                return (
                  <div key={t.kind} className={`jwt-test ${r ? (pass ? 'jwt-test--ok' : 'jwt-test--bad') : ''}`}>
                    <div className="jwt-test__top">
                      <div><strong>{t.label}</strong><span className="ops-muted small">{t.sub}</span></div>
                      <button className="ops-btn" disabled={running !== null} onClick={() => run(t.kind)}>{running === t.kind ? <Spinner size={14} /> : <Play size={14} />} Send</button>
                    </div>
                    <div className="jwt-test__expect ops-mono small">expect HTTP {t.expected}</div>
                    {r && (
                      <div className="jwt-test__result">
                        <span className="jwt-test__status ops-mono">{pass ? <ShieldCheck size={15} /> : <ShieldX size={15} />} {r.status ?? 'ERR'}{r.ms !== null ? ` · ${r.ms} ms` : ''}</span>
                        {r.why && <span className="small">Gateway says: <i>{r.why}</i></span>}
                        {r.status === 200 && <span className="ops-muted small ops-mono">{r.body}…</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      <div className="jwt-card">
        <div className="jwt-card__head">
          <h3>Recent API calls from this browser</h3>
          <span className="ops-muted small">background dashboard polling is hidden</span>
        </div>
        <div className="lb__table">
          <table className="ops-table">
            <thead><tr><th>When</th><th>Request</th><th>Bearer token</th><th>Result</th><th>Time</th><th>Note</th></tr></thead>
            <tbody>
              {log.length === 0 && <tr><td colSpan={6} className="ops-muted">No calls yet — browse the customer site or press Send above.</td></tr>}
              {log.slice(0, 12).map((e) => (
                <tr key={e.id} className={e.status !== null && e.status >= 400 ? 'bad' : ''}>
                  <td className="ops-muted">{ago(e.at, now)}</td>
                  <td className="ops-mono">{e.method} {e.path}</td>
                  <td>{e.auth ? <span className="ops-ok">sent <ArrowRight size={11} style={{ verticalAlign: -1 }} /> gateway</span> : <span className="ops-muted">none</span>}</td>
                  <td className="ops-mono">{e.status ?? 'ERR'}</td>
                  <td className="ops-mono">{e.ms !== null ? `${e.ms} ms` : '—'}</td>
                  <td className="ops-muted small">{e.note ?? e.service}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
