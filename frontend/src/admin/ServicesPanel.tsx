import { useState } from 'react';
import { CircleStop, FileText, Play, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { agentApi, AgentError, type ServiceStatus, type StatusResponse } from '../api/agent';
import { useNow, ago } from '../hooks';
import { useToast } from '../context/ToastContext';
import { Modal } from '../components/Modal';
import { Spinner } from '../components/feedback';

export const IMPACT: Record<string, string> = {
  eureka: 'New registrations and discovery stop. The gateway keeps routing from its cached registry for a while; restarted services cannot be discovered until Eureka is back.',
  gateway: 'Every customer request goes through the gateway: login, restaurants, orders and payments all become unavailable.',
  auth: 'Login and registration fail. Users who already hold a valid JWT can keep browsing (the gateway validates tokens itself).',
  restaurant: 'Restaurant lists and menus fail to load. Orders and payments keep working.',
  'order-8092': 'One Order instance disappears. The other instance (8093) keeps serving; requests the gateway still routes to 8092 fail until its cache refreshes.',
  'order-8093': 'One Order instance disappears. The other instance (8092) keeps serving; requests the gateway still routes to 8093 fail until its cache refreshes.',
  payment: 'Recording and listing payments fail. Ordering keeps working.',
};

export function StateBadge({ state }: { state: ServiceStatus['state'] }) {
  return <span className={`ops-state ops-state--${state.toLowerCase()}`}><i />{state}</span>;
}

export function ServicesPanel({ status, onChanged }: { status: StatusResponse | null; onChanged: () => void }) {
  const toast = useToast();
  const now = useNow(1000);
  const [busy, setBusy] = useState<Record<string, 'start' | 'stop'>>({});
  const [confirm, setConfirm] = useState<ServiceStatus | null>(null);
  const [logs, setLogs] = useState<{ svc: ServiceStatus; lines: string[] } | null>(null);

  const act = async (svc: ServiceStatus, kind: 'start' | 'stop') => {
    setBusy((b) => ({ ...b, [svc.id]: kind }));
    try {
      const r = kind === 'start' ? await agentApi.start(svc.id) : await agentApi.stop(svc.id);
      toast.success(r.message, r.steps?.join(' · '));
    } catch (e) {
      const ae = e as AgentError;
      toast.error(`${kind === 'start' ? 'Start' : 'Stop'} failed: ${svc.name}`, [ae.message, ...(ae.steps || [])].join(' · '));
    } finally {
      setBusy((b) => { const n = { ...b }; delete n[svc.id]; return n; });
      onChanged();
    }
  };

  const openLogs = async (svc: ServiceStatus) => {
    try { const r = await agentApi.logs(svc.id); setLogs({ svc, lines: r.lines }); }
    catch (e) { toast.error('Could not load logs', (e as Error).message); }
  };

  return (
    <section id="services" className="ops-section">
      <div className="ops-section__head">
        <div><h2>Live service monitoring</h2><p>Real port, process, HTTP and Eureka checks by the local agent.</p></div>
      </div>
      <div className="ops-grid">
        {(status?.services ?? []).map((s) => {
          const b = busy[s.id];
          const canStart = s.state === 'STOPPED' && !b;
          const canStop = (s.state === 'RUNNING' || s.state === 'UNREACHABLE' || s.state === 'STARTING') && s.ownerVerified !== false && !b;
          return (
            <article key={s.id} className={`svc svc--${s.state.toLowerCase()}`}>
              <header>
                <div><h3>{s.name}</h3><span className="ops-mono">:{s.port}</span></div>
                <StateBadge state={b === 'stop' ? 'UNKNOWN' : s.state} />
              </header>
              <dl className="svc__facts">
                <div><dt>Response</dt><dd className="ops-mono">{s.responseMs !== null ? `${s.responseMs} ms` : '—'}</dd></div>
                <div><dt>PID</dt><dd className="ops-mono">{s.pid ?? '—'}</dd></div>
                <div><dt>Checked</dt><dd>{ago(s.lastCheck, now)}</dd></div>
                <div><dt>Eureka</dt><dd>{s.eurekaApp === null ? <span className="ops-muted">registry itself</span>
                  : !s.eureka?.checked ? <span className="ops-muted">registry down</span>
                  : s.eureka.registered ? <span className="ops-ok">{s.eureka.status}</span>
                  : <span className="ops-bad">not registered</span>}</dd></div>
              </dl>
              <p className="svc__note">{b ? (b === 'start' ? 'Launching process…' : 'Stopping process and verifying the port is released…') : s.note}</p>
              {s.pid && (
                <p className={`svc__owner ${s.ownerVerified === false ? 'bad' : ''}`} title={s.ownerNote}>
                  {s.ownerVerified === false ? <ShieldAlert size={13} /> : <ShieldCheck size={13} />}
                  {s.managedByAgent ? 'Launched by agent' : s.ownerVerified === false ? 'Unrecognised process — not manageable' : 'External process, ownership verified'}
                </p>
              )}
              <footer>
                <button className="ops-btn ops-btn--go" disabled={!canStart} onClick={() => act(s, 'start')}>{b === 'start' ? <Spinner size={14} /> : <Play size={14} />} Start</button>
                <button className="ops-btn ops-btn--danger" disabled={!canStop} onClick={() => setConfirm(s)}>{b === 'stop' ? <Spinner size={14} /> : <CircleStop size={14} />} Stop</button>
                <button className="ops-btn" onClick={() => openLogs(s)} title="Agent-launched process output"><FileText size={14} /></button>
              </footer>
            </article>
          );
        })}
        {!status && <p className="ops-muted">Waiting for first status…</p>}
      </div>

      <Modal tone="dark" open={!!confirm} title={`Stop ${confirm?.name ?? ''}?`} onClose={() => setConfirm(null)}
        footer={<>
          <button className="ops-btn" onClick={() => setConfirm(null)}>Cancel</button>
          <button className="ops-btn ops-btn--danger" onClick={() => { if (confirm) act(confirm, 'stop'); setConfirm(null); }}><CircleStop size={14} /> Stop process</button>
        </>}>
        {confirm && (
          <>
            <p>The agent will terminate the real Java process <strong className="ops-mono">PID {confirm.pid}</strong> listening on port <strong className="ops-mono">{confirm.port}</strong>, after verifying it belongs to {confirm.name}.</p>
            <p className="ops-impact"><strong>Expected impact:</strong> {IMPACT[confirm.id]}</p>
            {confirm.eurekaApp && <p className="ops-muted">Because a hard stop skips Spring's shutdown hook, the agent then sends the same Eureka deregistration call the service would have sent itself.</p>}
          </>
        )}
      </Modal>

      <Modal tone="dark" open={!!logs} title={`Logs · ${logs?.svc.name ?? ''}`} onClose={() => setLogs(null)}
        footer={<button className="ops-btn" onClick={() => logs && openLogs(logs.svc)}><RefreshCw size={14} /> Refresh</button>}>
        <pre className="ops-log">{logs?.lines.length ? logs.lines.join('\n') : 'No log captured. Logs exist only for processes launched by the agent.'}</pre>
      </Modal>
    </section>
  );
}
