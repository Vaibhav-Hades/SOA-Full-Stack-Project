import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Boxes, Database, ExternalLink, KeyRound, Network, PlayCircle, Scale, ShieldCheck, TerminalSquare, Workflow } from 'lucide-react';
import { agentApi, agentToken, AgentError, type StatusResponse } from '../api/agent';
import { useInterval, useNow, ago } from '../hooks';
import { useAuth } from '../context/AuthContext';
import { ErrorBoundary, Spinner } from '../components/feedback';
import { ServicesPanel } from './ServicesPanel';
import { Architecture } from './Architecture';
import { Probes } from './Probes';
import { LoadBalancer } from './LoadBalancer';
import { Databases } from './Databases';
import { DemoScript } from './DemoScript';
import { JwtInspector } from './JwtInspector';

const EUREKA_URL = import.meta.env.VITE_EUREKA_DASHBOARD_URL || 'http://localhost:8761';
const SWAGGER_URL = import.meta.env.VITE_SWAGGER_URL || '/swagger-ui.html';
const POLL_MS = 2500;

type Gate = 'checking' | 'agent-down' | 'need-token' | 'ready';

export default function AdminDemo() {
  const [gate, setGate] = useState<Gate>('checking');
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);
  const [lastOk, setLastOk] = useState<number | null>(null);
  const now = useNow(1000);
  const { user } = useAuth();

  const poll = useCallback(async () => {
    try {
      const s = await agentApi.status();
      setStatus(s); setPollError(null); setLastOk(Date.now()); setGate('ready');
    } catch (e) {
      if (e instanceof AgentError && e.code === 'BAD_TOKEN') { setGate('need-token'); return; }
      if (e instanceof AgentError && e.code === 'AGENT_DOWN') { setGate((g) => (g === 'ready' ? g : 'agent-down')); setPollError(e.message); return; }
      setPollError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    agentApi.health()
      .then(() => (agentToken.get() ? poll() : setGate('need-token')))
      .catch(() => setGate('agent-down'));
  }, [poll]);

  useInterval(poll, gate === 'ready' ? POLL_MS : null);
  useInterval(() => {
    agentApi.health()
      .then(() => { if (agentToken.get()) { setGate('checking'); return poll(); } setGate('need-token'); })
      .catch(() => {});
  }, gate === 'agent-down' ? 3000 : null);

  const running = status?.services.filter((s) => s.state === 'RUNNING').length ?? 0;
  const total = status?.services.length ?? 7;

  return (
    <div className="ops">
      <header className="ops__top">
        <div className="ops__brand">
          <span className="ops__logo"><Workflow size={18} /></span>
          <div>
            <strong>Thaali Control Centre</strong>
            <span>Microservices live demonstration</span>
          </div>
        </div>
        <nav className="ops__nav">
          <a href="#services"><Boxes size={14} /> Services</a>
          <a href="#architecture"><Network size={14} /> Architecture</a>
          <a href="#jwt"><KeyRound size={14} /> JWT</a>
          <a href="#loadbalancing"><Scale size={14} /> Load balancing</a>
          <a href="#databases"><Database size={14} /> Databases</a>
          <a href="#script"><PlayCircle size={14} /> Demo script</a>
        </nav>
        <div className="ops__links">
          <a href={EUREKA_URL} target="_blank" rel="noreferrer">Eureka <ExternalLink size={12} /></a>
          <a href={SWAGGER_URL} target="_blank" rel="noreferrer">Swagger <ExternalLink size={12} /></a>
          <Link to="/" target="_blank">Customer site <ExternalLink size={12} /></Link>
        </div>
      </header>

      {gate !== 'ready' ? <AgentGate gate={gate} onToken={() => { setGate('checking'); poll(); }} /> : (
        <main className="ops__main">
          <section className="ops-summary">
            <div className={`ops-kpi ${running === total ? 'ok' : running === 0 ? 'bad' : 'warn'}`}>
              <Activity size={18} />
              <div><strong>{running}/{total}</strong><span>services running</span></div>
            </div>
            <div className={`ops-kpi ${status?.eureka.up ? 'ok' : 'bad'}`}>
              <Network size={18} />
              <div><strong>{status?.eureka.up ? status.eureka.apps.reduce((n, a) => n + a.instances.length, 0) : '—'}</strong><span>instances in Eureka</span></div>
            </div>
            <div className={`ops-kpi ${user ? 'ok' : 'warn'}`}>
              <ShieldCheck size={18} />
              <div><strong>{user ? user.username : 'Not signed in'}</strong><span>{user ? 'customer JWT available for probes' : <Link to="/login" target="_blank">sign in on customer site</Link>}</span></div>
            </div>
            <div className={`ops-kpi ${pollError ? 'bad' : 'ok'}`}>
              <TerminalSquare size={18} />
              <div><strong>{pollError ? 'Agent error' : 'Live'}</strong><span>{pollError ? pollError : `refresh every ${POLL_MS / 1000}s · ${ago(lastOk, now)}`}</span></div>
            </div>
          </section>

          <ErrorBoundary><ServicesPanel status={status} onChanged={poll} /></ErrorBoundary>
          <ErrorBoundary><Architecture status={status} /></ErrorBoundary>
          <ErrorBoundary><Probes /></ErrorBoundary>
          <ErrorBoundary><JwtInspector /></ErrorBoundary>
          <ErrorBoundary><LoadBalancer status={status} /></ErrorBoundary>
          <ErrorBoundary><Databases /></ErrorBoundary>
          <ErrorBoundary><DemoScript /></ErrorBoundary>
        </main>
      )}
    </div>
  );
}

function AgentGate({ gate, onToken }: { gate: Gate; onToken: () => void }) {
  const [value, setValue] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = value.trim();
    if (!/^[\w-]{16,128}$/.test(t)) { setErr('That does not look like an agent token.'); return; }
    agentToken.set(t);
    try { await agentApi.status(); onToken(); }
    catch (er) { agentToken.clear(); setErr((er as Error).message); }
  };
  return (
    <main className="ops__main">
      <div className="ops-gate">
        {gate === 'checking' && <><Spinner size={28} /><p>Connecting to the Demo Control Agent…</p></>}
        {gate === 'agent-down' && (
          <>
            <TerminalSquare size={34} />
            <h2>Demo Control Agent is not running</h2>
            <p>The dashboard needs the local agent to read real process, Eureka and PostgreSQL state. Start it in PowerShell:</p>
            <pre className="ops-code">cd "D:\SOA Review - 1\demo-agent"{'\n'}npm start</pre>
            <p className="ops-muted">This page retries automatically every 3 seconds.</p>
          </>
        )}
        {gate === 'need-token' && (
          <form onSubmit={submit} className="ops-gate__form">
            <KeyRound size={34} />
            <h2>Unlock operator controls</h2>
            <p>Paste the agent access token. It is printed when the agent starts and saved in <code>demo-agent\.agent-token</code>. It is kept only for this browser tab.</p>
            <input className="ops-input" type="password" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Agent token" autoFocus aria-label="Agent token" />
            {err && <div className="ops-alert">{err}</div>}
            <button className="ops-btn ops-btn--primary">Unlock dashboard</button>
          </form>
        )}
      </div>
    </main>
  );
}
