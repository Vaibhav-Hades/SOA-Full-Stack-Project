import { config } from './config.mjs';
import { listeningPorts, managed, verifyOwnership } from './processes.mjs';

async function httpProbe(port, pathName) {
  const started = performance.now();
  try {
    const r = await fetch(`http://127.0.0.1:${port}${pathName}`, {
      redirect: 'manual',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(4000),
    });
    await r.arrayBuffer().catch(() => null);
    return { reachable: true, httpStatus: r.status, responseMs: Math.round(performance.now() - started) };
  } catch (e) {
    return { reachable: false, error: e.name === 'TimeoutError' ? 'timeout' : (e.cause?.code || e.message), responseMs: null };
  }
}

/** Normalised Eureka registry: { up, apps: [{ name, instances: [{ instanceId, port, status, lastRenewal }] }] } */
export async function getEurekaRegistry() {
  try {
    const r = await fetch(`${config.eurekaUrl}/eureka/apps`, {
      headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(2000),
    });
    if (!r.ok) return { up: false, error: `HTTP ${r.status}`, apps: [] };
    const j = await r.json();
    const apps = [].concat(j?.applications?.application || []).map((a) => ({
      name: a.name,
      instances: [].concat(a.instance || []).map((i) => ({
        instanceId: i.instanceId,
        host: i.hostName,
        port: Number(i?.port?.$),
        status: i.status,
        lastRenewal: i?.leaseInfo?.lastRenewalTimestamp || null,
        registeredAt: i?.leaseInfo?.registrationTimestamp || null,
      })),
    }));
    return { up: true, apps };
  } catch (e) {
    return { up: false, error: e.cause?.code || e.message, apps: [] };
  }
}

const ownershipCache = new Map(); // `${id}:${pid}` -> result

export async function getServiceStatuses() {
  const now = new Date().toISOString();
  let ports;
  try { ports = await listeningPorts(); }
  catch (e) {
    return config.services.map((s) => ({ id: s.id, name: s.name, port: s.port, state: 'UNKNOWN', note: `Port scan failed: ${e.message}`, lastCheck: now }));
  }
  const eureka = await getEurekaRegistry();

  return Promise.all(config.services.map(async (s) => {
    const pids = [...(ports.get(s.port) || [])].filter((p) => p > 0);
    const m = managed.get(s.id);
    const base = {
      id: s.id, name: s.name, port: s.port, lastCheck: now,
      pid: pids[0] ?? (m?.pid ?? null),
      managedByAgent: !!(m && (pids.includes(m.pid) || pids.length === 0)),
      startedAt: m?.startedAt ?? null,
      eurekaApp: s.eurekaApp,
      eureka: null,
    };

    if (s.eurekaApp) {
      const app = eureka.apps.find((a) => a.name === s.eurekaApp);
      const inst = app?.instances.find((i) => i.port === s.port);
      base.eureka = eureka.up
        ? { checked: true, registered: !!inst, status: inst?.status ?? null, instanceId: inst?.instanceId ?? null }
        : { checked: false, registered: null, status: null, instanceId: null };
    }

    if (!pids.length) {
      if (m) return { ...base, state: 'STARTING', note: 'Process launched by agent; port not open yet.', responseMs: null, httpStatus: null };
      return { ...base, state: 'STOPPED', note: `No process listening on port ${s.port}.`, responseMs: null, httpStatus: null };
    }

    // Ownership (cached per pid) tells the operator whether Stop is allowed.
    const key = `${s.id}:${pids[0]}`;
    if (!ownershipCache.has(key)) {
      ownershipCache.set(key, await verifyOwnership(s, pids[0]).catch((e) => ({ ok: false, reason: e.message })));
    }
    const own = ownershipCache.get(key);

    const probe = await httpProbe(s.port, s.health);
    if (!probe.reachable) {
      const booting = m && pids.includes(m.pid);
      return {
        ...base, ownerVerified: own.ok, ownerNote: own.reason,
        state: booting ? 'STARTING' : 'UNREACHABLE',
        note: `Port ${s.port} is open but HTTP ${s.health} failed (${probe.error}).`,
        responseMs: null, httpStatus: null,
      };
    }
    return {
      ...base, ownerVerified: own.ok, ownerNote: own.reason,
      state: probe.httpStatus >= 500 ? 'UNREACHABLE' : 'RUNNING',
      note: `GET ${s.health} -> HTTP ${probe.httpStatus}`,
      responseMs: probe.responseMs, httpStatus: probe.httpStatus,
    };
  }));
}
