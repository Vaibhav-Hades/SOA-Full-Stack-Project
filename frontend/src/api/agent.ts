// Client for the local Demo Control Agent (proxied same-origin at /agent -> 127.0.0.1:7070).
// The agent token is kept in sessionStorage only (cleared when the tab closes).
const KEY = 'thaali.agentToken';

export const agentToken = {
  get: () => { try { return sessionStorage.getItem(KEY); } catch { return null; } },
  set: (t: string) => { try { sessionStorage.setItem(KEY, t); } catch { /* ignore */ } },
  clear: () => { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } },
};

export type ServiceState = 'RUNNING' | 'STOPPED' | 'UNREACHABLE' | 'UNKNOWN' | 'STARTING';

export interface ServiceStatus {
  id: string;
  name: string;
  port: number;
  state: ServiceState;
  pid: number | null;
  managedByAgent: boolean;
  ownerVerified?: boolean;
  ownerNote?: string;
  startedAt: string | null;
  responseMs: number | null;
  httpStatus: number | null;
  note: string;
  lastCheck: string;
  eurekaApp: string | null;
  eureka: { checked: boolean; registered: boolean | null; status: string | null; instanceId: string | null } | null;
}

export interface EurekaRegistry {
  up: boolean;
  error?: string;
  apps: { name: string; instances: { instanceId: string; host: string; port: number; status: string; lastRenewal: number | null; registeredAt: number | null }[] }[];
}

export interface StatusResponse { checkedAt: string; services: ServiceStatus[]; eureka: EurekaRegistry }

export interface ActionResult { ok: boolean; message: string; pid?: number; steps?: string[] }

export interface DbTable { name: string; rowCount: number; columns: { name: string; type: string }[] }
export interface DbInfo {
  id: string; label: string; database: string | null; connected: boolean; error?: string;
  tables: DbTable[]; lastSuccess: string | null; responseMs?: number;
}
export interface TableRows {
  ok: boolean; table: string; columns: string[]; hiddenColumns: string[]; primaryKey: string | null;
  rows: Record<string, unknown>[]; total: number; limit: number; fetchedAt: string; query: string;
}

export class AgentError extends Error {
  constructor(public code: 'AGENT_DOWN' | 'BAD_TOKEN' | 'REQUEST_FAILED', message: string, public status: number | null = null, public steps?: string[]) {
    super(message);
  }
}

async function call<T>(path: string, init: { method?: 'GET' | 'POST'; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/agent${path}`, {
      method: init.method || 'GET',
      headers: {
        'X-Demo-Token': agentToken.get() || '',
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new AgentError('AGENT_DOWN', 'Cannot reach the web server.');
  }
  if (res.headers.get('x-proxy-error') === 'agent') {
    throw new AgentError('AGENT_DOWN', 'The Demo Control Agent is not running on 127.0.0.1:7070.', 502);
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw new AgentError('BAD_TOKEN', data.message || 'Invalid agent token.', 401);
  if (!res.ok) throw new AgentError('REQUEST_FAILED', data.message || data.error || `Agent error HTTP ${res.status}`, res.status, data.steps);
  return data as T;
}

export const agentApi = {
  health: () => call<{ ok: boolean }>('/health'),
  status: () => call<StatusResponse>('/status'),
  start: (id: string) => call<ActionResult>(`/services/${encodeURIComponent(id)}/start`, { method: 'POST', body: {} }),
  stop: (id: string) => call<ActionResult>(`/services/${encodeURIComponent(id)}/stop`, { method: 'POST', body: { confirm: true } }),
  logs: (id: string) => call<{ lines: string[] }>(`/services/${encodeURIComponent(id)}/logs`),
  databases: () => call<{ checkedAt: string; databases: DbInfo[] }>('/databases'),
  rows: (db: string, table: string, limit = 50) =>
    call<TableRows>(`/databases/${encodeURIComponent(db)}/tables/${encodeURIComponent(table)}/rows?limit=${limit}`),
};
