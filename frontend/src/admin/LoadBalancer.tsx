import { useRef, useState } from 'react';
import { Scale, Send, Trash2 } from 'lucide-react';
import { orderApi } from '../api/services';
import { ApiError } from '../api/http';
import { useAuth } from '../context/AuthContext';
import type { StatusResponse } from '../api/agent';
import { StateBadge } from './ServicesPanel';
import { Spinner } from '../components/feedback';

interface Row { n: number; port: number | null; ok: boolean; status: number | null; ms: number | null; body: string; at: string }

export function LoadBalancer({ status }: { status: StatusResponse | null }) {
  const { user } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);
  const counter = useRef(0);

  const send = async (count = 10) => {
    setRunning(true);
    for (let i = 0; i < count; i++) {
      const n = ++counter.current;
      const t0 = performance.now();
      try {
        const r = await orderApi.instance();
        const body = String(r.data);
        const port = Number(body.match(/port:\s*(\d+)/i)?.[1]) || null;
        setRows((cur) => [{ n, port, ok: true, status: r.status, ms: r.ms, body, at: new Date().toLocaleTimeString() }, ...cur]);
      } catch (e) {
        const ae = e instanceof ApiError ? e : null;
        setRows((cur) => [{ n, port: null, ok: false, status: ae?.status ?? null, ms: Math.round(performance.now() - t0), body: (e as Error).message, at: new Date().toLocaleTimeString() }, ...cur]);
      }
      await new Promise((r) => setTimeout(r, 180));
    }
    setRunning(false);
  };

  const ok = rows.filter((r) => r.ok);
  const by = (port: number) => ok.filter((r) => r.port === port).length;
  const failed = rows.length - ok.length;
  const max = Math.max(1, by(8092), by(8093), failed);
  const inst = (id: string) => status?.services.find((s) => s.id === id);

  return (
    <section id="loadbalancing" className="ops-section">
      <div className="ops-section__head">
        <div><h2><Scale size={18} /> Load balancing</h2><p><code>GET http://localhost:8080/api/orders/instance</code> — the gateway resolves <code>lb://ORDER-SERVICE</code> via Eureka and picks an instance per request.</p></div>
        <div className="row-gap">
          <button className="ops-btn ops-btn--primary" disabled={!user || running} onClick={() => send(10)}>{running ? <Spinner size={14} /> : <Send size={14} />} Send 10 Requests</button>
          <button className="ops-btn" disabled={running || !rows.length} onClick={() => { setRows([]); counter.current = 0; }}><Trash2 size={14} /> Clear</button>
        </div>
      </div>
      {!user && <div className="ops-alert">Requires a customer JWT — sign in on the customer site in this browser first.</div>}
      <div className="lb">
        <div className="lb__instances">
          {[8092, 8093].map((port) => {
            const s = inst(`order-${port}`);
            return (
              <div key={port} className="lb__inst">
                <div className="lb__inst-head"><strong>Order Service</strong><span className="ops-mono">localhost:{port}</span>{s && <StateBadge state={s.state} />}</div>
                <div className="lb__bar"><span style={{ width: `${(by(port) / max) * 100}%` }} className={port === 8092 ? 'a' : 'b'} /></div>
                <div className="lb__count"><strong>{by(port)}</strong> requests handled</div>
              </div>
            );
          })}
          <div className="lb__inst lb__inst--fail">
            <div className="lb__inst-head"><strong>Failed</strong></div>
            <div className="lb__bar"><span style={{ width: `${(failed / max) * 100}%` }} className="f" /></div>
            <div className="lb__count"><strong>{failed}</strong> of {rows.length} requests</div>
          </div>
        </div>
        <div className="lb__table">
          <table className="ops-table">
            <thead><tr><th>#</th><th>Instance</th><th>Result</th><th>HTTP</th><th>Time</th><th>Response body</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={6} className="ops-muted">No requests yet.</td></tr>}
              {rows.map((r) => (
                <tr key={r.n} className={r.ok ? '' : 'bad'}>
                  <td className="ops-mono">{r.n}</td>
                  <td>{r.port ? <span className={`port-chip port-chip--${r.port === 8092 ? 'a' : 'b'}`}>{r.port}</span> : '—'}</td>
                  <td>{r.ok ? <span className="ops-ok">success</span> : <span className="ops-bad">failed</span>}</td>
                  <td className="ops-mono">{r.status ?? 'ERR'}</td>
                  <td className="ops-mono">{r.ms} ms</td>
                  <td className="ops-mono small">{r.body}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
