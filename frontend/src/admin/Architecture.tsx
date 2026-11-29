import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { agentApi, type DbInfo, type ServiceState, type StatusResponse } from '../api/agent';
import { useInterval } from '../hooks';

type NodeState = ServiceState | 'DB_UP' | 'DB_DOWN' | 'CLIENT';
interface N { id: string; label: string; sub: string; x: number; y: number }

const NODES: N[] = [
  { id: 'client', label: 'Client', sub: 'React · :5173', x: 500, y: 46 },
  { id: 'gateway', label: 'API Gateway', sub: 'JWT · :8080', x: 500, y: 160 },
  { id: 'eureka', label: 'Eureka Server', sub: 'registry · :8761', x: 140, y: 160 },
  { id: 'auth', label: 'Auth Service', sub: ':8084', x: 110, y: 300 },
  { id: 'restaurant', label: 'Restaurant', sub: ':8081', x: 300, y: 300 },
  { id: 'order-8092', label: 'Order #1', sub: ':8092', x: 490, y: 300 },
  { id: 'order-8093', label: 'Order #2', sub: ':8093', x: 680, y: 300 },
  { id: 'payment', label: 'Payment', sub: ':8083', x: 880, y: 300 },
  { id: 'db-auth', label: 'auth_db', sub: 'PostgreSQL', x: 110, y: 440 },
  { id: 'db-restaurant', label: 'restaurant_db', sub: 'PostgreSQL', x: 300, y: 440 },
  { id: 'db-order', label: 'order_db', sub: 'shared by both instances', x: 585, y: 440 },
  { id: 'db-payment', label: 'payment_db', sub: 'PostgreSQL', x: 880, y: 440 },
];
const EDGES: [string, string, 'req' | 'reg' | 'db'][] = [
  ['client', 'gateway', 'req'],
  ['gateway', 'auth', 'req'], ['gateway', 'restaurant', 'req'], ['gateway', 'order-8092', 'req'], ['gateway', 'order-8093', 'req'], ['gateway', 'payment', 'req'],
  ['eureka', 'gateway', 'reg'],
  ['auth', 'db-auth', 'db'], ['restaurant', 'db-restaurant', 'db'], ['order-8092', 'db-order', 'db'], ['order-8093', 'db-order', 'db'], ['payment', 'db-payment', 'db'],
];
const W = 150, H = 56;

export function Architecture({ status }: { status: StatusResponse | null }) {
  const [dbs, setDbs] = useState<DbInfo[] | null>(null);
  const loadDbs = useCallback(() => { agentApi.databases().then((r) => setDbs(r.databases)).catch(() => setDbs(null)); }, []);
  useEffect(loadDbs, [loadDbs]);
  useInterval(loadDbs, 8000);

  const svc = (id: string) => status?.services.find((s) => s.id === id);
  const stateOf = (id: string): NodeState => {
    if (id === 'client') return 'CLIENT';
    if (id.startsWith('db-')) {
      const d = dbs?.find((x) => x.id === id.slice(3));
      return d ? (d.connected ? 'DB_UP' : 'DB_DOWN') : 'UNKNOWN';
    }
    return svc(id)?.state ?? 'UNKNOWN';
  };
  const up = (id: string) => ['CLIENT', 'RUNNING', 'DB_UP'].includes(stateOf(id));
  const pos = (id: string) => NODES.find((n) => n.id === id)!;

  // Eureka registration lines to each service (faint), coloured by real registration state.
  const registered = (id: string) => svc(id)?.eureka?.registered === true;

  return (
    <section id="architecture" className="ops-section">
      <div className="ops-section__head">
        <div><h2>Architecture &amp; dependencies</h2><p>Colours come from the live checks above — nothing here is simulated.</p></div>
        <div className="ops-legend"><span className="lg lg--ok" />running <span className="lg lg--warn" />starting / unreachable <span className="lg lg--bad" />stopped <span className="lg lg--reg" />registered in Eureka</div>
      </div>
      <div className="arch">
        <svg viewBox="0 0 1000 490" className="arch__svg" role="img" aria-label="Architecture diagram">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="currentColor" /></marker>
          </defs>
          {['auth', 'restaurant', 'order-8092', 'order-8093', 'payment'].map((id) => {
            const a = pos('eureka'), b = pos(id);
            return <line key={`r-${id}`} x1={a.x} y1={a.y + H / 2} x2={b.x} y2={b.y - H / 2} className={`arch__reg ${registered(id) ? 'on' : 'off'}`} />;
          })}
          {EDGES.map(([from, to, kind]) => {
            const a = pos(from), b = pos(to);
            const ok = up(from) && up(to);
            const horizontal = kind === 'reg';
            return (
              <line key={`${from}-${to}`}
                x1={horizontal ? a.x + W / 2 : a.x} y1={horizontal ? a.y : a.y + H / 2}
                x2={horizontal ? b.x - W / 2 : b.x} y2={horizontal ? b.y : b.y - H / 2}
                className={`arch__edge arch__edge--${kind} ${ok ? 'ok' : 'broken'}`} markerEnd="url(#arrow)" />
            );
          })}
          {NODES.map((n) => {
            const st = stateOf(n.id);
            const cls = st === 'RUNNING' || st === 'DB_UP' ? 'ok' : st === 'CLIENT' ? 'client' : st === 'STARTING' || st === 'UNREACHABLE' ? 'warn' : st === 'UNKNOWN' ? 'unknown' : 'bad';
            return (
              <g key={n.id} className={`arch__node arch__node--${cls}`} transform={`translate(${n.x - W / 2}, ${n.y - H / 2})`}>
                <rect width={W} height={H} rx={12} />
                <circle cx={16} cy={H / 2} r={5} className="arch__dot" />
                <text x={30} y={24} className="arch__label">{n.label}</text>
                <text x={30} y={41} className="arch__sub">{n.sub}</text>
              </g>
            );
          })}
        </svg>
        <Impact status={status} dbs={dbs} />
      </div>
    </section>
  );
}

function Impact({ status, dbs }: { status: StatusResponse | null; dbs: DbInfo[] | null }) {
  if (!status) return null;
  const st = (id: string) => status.services.find((s) => s.id === id)?.state;
  const r = (id: string) => st(id) === 'RUNNING';
  const db = (id: string) => dbs?.find((d) => d.id === id)?.connected !== false;
  const gw = r('gateway');
  const orders = [r('order-8092'), r('order-8093')].filter(Boolean).length;

  type Row = { op: string; level: 'ok' | 'warn' | 'bad'; why: string };
  const rows: Row[] = [
    { op: 'Login & registration', level: gw && r('auth') && db('auth') ? 'ok' : 'bad', why: !gw ? 'API Gateway down' : !r('auth') ? 'Auth Service down' : !db('auth') ? 'auth_db unreachable' : 'Gateway → AUTH-SERVICE' },
    { op: 'Browse restaurants & menus', level: gw && r('restaurant') && db('restaurant') ? 'ok' : 'bad', why: !gw ? 'API Gateway down' : !r('restaurant') ? 'Restaurant Service down' : !db('restaurant') ? 'restaurant_db unreachable' : 'Gateway → RESTAURANT-SERVICE' },
    {
      op: 'Place / view orders', level: !gw || orders === 0 || !db('order') ? 'bad' : orders === 1 ? 'warn' : 'ok',
      why: !gw ? 'API Gateway down' : orders === 0 ? 'Both Order instances down' : !db('order') ? 'order_db unreachable' : orders === 1 ? 'Degraded: 1 of 2 instances. Requests routed to the stopped one fail until the gateway refreshes its instance list (~30–35 s).' : 'Load-balanced over 8092 + 8093',
    },
    { op: 'Record / list payments', level: gw && r('payment') && db('payment') ? 'ok' : 'bad', why: !gw ? 'API Gateway down' : !r('payment') ? 'Payment Service down' : !db('payment') ? 'payment_db unreachable' : 'Gateway → PAYMENT-SERVICE' },
    {
      op: 'Service discovery', level: r('eureka') ? 'ok' : 'warn',
      why: r('eureka') ? `${status.eureka.apps.reduce((n, a) => n + a.instances.length, 0)} instances registered` : 'Eureka down: the gateway keeps using its cached registry, but restarted/new instances cannot register or be discovered.',
    },
  ];
  const Icon = { ok: CheckCircle2, warn: AlertTriangle, bad: XCircle };
  return (
    <div className="impact">
      <h3>Expected impact <span>derived from live status</span></h3>
      {rows.map((row) => { const I = Icon[row.level]; return (
        <div key={row.op} className={`impact__row impact__row--${row.level}`}><I size={16} /><div><strong>{row.op}</strong><span>{row.why}</span></div></div>
      ); })}
      <p className="ops-muted small">Recovery timing depends on Eureka (30 s heartbeats, lease expiry) and the gateway's load-balancer cache. Use the live probes below for hard evidence.</p>
    </div>
  );
}
