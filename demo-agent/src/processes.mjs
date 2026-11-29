import { spawn, spawnSync, execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_DIR = path.resolve(__dirname, '..', 'logs');
fs.mkdirSync(LOG_DIR, { recursive: true });

// `java` on PATH is often Oracle's javapath launcher shim, which spawns the real JVM as a child
// process. Resolve the real java.exe once so the PID we track is the JVM that owns the port.
let javaBin = config.javaExecutable;
{
  const r = spawnSync(config.javaExecutable, ['-XshowSettings:properties', '-version'], { windowsHide: true, encoding: 'utf8' });
  const home = (String(r.stderr) + String(r.stdout)).match(/java\.home = (.+)/)?.[1]?.trim();
  const candidate = home && path.join(home, 'bin', 'java.exe');
  if (candidate && fs.existsSync(candidate)) javaBin = candidate;
  console.log(`[agent] Java executable: ${javaBin}`);
}
export const JAVA_BIN = javaBin;

/** Processes this agent launched: serviceId -> { pid, child, startedAt } */
export const managed = new Map();

function run(file, args, timeout = 8000) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
      if (err) reject(err); else resolve(stdout);
    });
  });
}

/** Map of listening TCP port -> Set(pid), from `netstat -ano` (no admin rights needed). */
export async function listeningPorts() {
  const out = await run('netstat', ['-ano', '-p', 'TCP']);
  const out6 = await run('netstat', ['-ano', '-p', 'TCPv6']).catch(() => '');
  const map = new Map();
  for (const line of (out + '\n' + out6).split(/\r?\n/)) {
    const m = line.trim().match(/^TCP\s+(\S+)\s+\S+\s+LISTENING\s+(\d+)$/i);
    if (!m) continue;
    const port = Number(m[1].slice(m[1].lastIndexOf(':') + 1));
    const pid = Number(m[2]);
    if (!map.has(port)) map.set(port, new Set());
    map.get(port).add(pid);
  }
  return map;
}

const infoCache = new Map(); // pid -> { name, commandLine, at }

/** Name + command line of a PID via CIM. The PID is validated as a positive integer first. */
export async function processInfo(pid) {
  if (!Number.isInteger(pid) || pid <= 0) throw new Error('Invalid PID');
  const cached = infoCache.get(pid);
  if (cached && Date.now() - cached.at < 60_000) return cached;
  const script = `$p = Get-CimInstance Win32_Process -Filter "ProcessId=${pid}"; if ($p) { [pscustomobject]@{ name = $p.Name; commandLine = $p.CommandLine } | ConvertTo-Json -Compress }`;
  const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], 10000);
  const parsed = out.trim() ? JSON.parse(out) : null;
  const info = { name: parsed?.name || null, commandLine: parsed?.commandLine || '', at: Date.now() };
  infoCache.set(pid, info);
  return info;
}

/** Expand a java @argfile reference (Eclipse uses them for long classpaths). */
function expandArgFiles(commandLine) {
  let text = commandLine;
  for (const m of commandLine.matchAll(/@"?([A-Za-z]:\\[^"\s]+)"?/g)) {
    try {
      const st = fs.statSync(m[1]);
      if (st.isFile() && st.size < 2 * 1024 * 1024) text += ' ' + fs.readFileSync(m[1], 'utf8');
    } catch { /* ignore */ }
  }
  return text.toLowerCase();
}

/** Verifies that PID is a java process belonging to this service. */
export async function verifyOwnership(service, pid) {
  const m = managed.get(service.id);
  if (m && m.pid === pid) return { ok: true, reason: 'Process was launched by this agent', name: 'java.exe' };
  const info = await processInfo(pid);
  if (!info.name) return { ok: false, reason: `PID ${pid} no longer exists` };
  if (!/^javaw?\.exe$/i.test(info.name)) {
    return { ok: false, reason: `PID ${pid} is "${info.name}", not a Java process`, name: info.name };
  }
  const cmd = expandArgFiles(info.commandLine);
  const hit = service.signatures.find((sig) => cmd.includes(sig));
  if (!hit) {
    return { ok: false, reason: `Java PID ${pid} does not match ${service.name} (expected ${service.signatures.join(' or ')})`, name: info.name };
  }
  return { ok: true, reason: `Command line matches "${hit}"`, name: info.name };
}

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function logFile(service) {
  return path.join(LOG_DIR, `${service.id}.log`);
}

export function readLog(service, lines = 120) {
  try {
    const text = fs.readFileSync(logFile(service), 'utf8');
    return text.split(/\r?\n/).slice(-lines);
  } catch {
    return [];
  }
}

const pending = new Set(); // serviceIds with an in-flight start/stop

export async function startService(service) {
  if (pending.has(service.id)) return { ok: false, httpStatus: 409, message: `${service.name}: another start/stop is in progress.` };
  pending.add(service.id);
  try {
    const ports = await listeningPorts();
    if (ports.has(service.port)) {
      return { ok: false, httpStatus: 409, message: `Port ${service.port} is already in use (PID ${[...ports.get(service.port)].join(', ')}). ${service.name} appears to be running already.` };
    }
    if (!fs.existsSync(service.jarPath)) {
      return { ok: false, httpStatus: 412, message: `Jar not found: ${service.jarPath}. Run scripts\\build-backend.ps1 first.` };
    }
    const out = fs.openSync(logFile(service), 'w');
    fs.writeSync(out, `# ${new Date().toISOString()} agent: ${JAVA_BIN} -jar ${service.jarPath} ${service.args.join(' ')}\n`);
    const child = spawn(JAVA_BIN, ['-jar', service.jarPath, ...service.args], {
      cwd: service.dir,
      // All services run on this one PC, so register them with Eureka as "localhost". By default Spring registers the
      // machine's current IP, which goes stale when the laptop changes network (Wi-Fi, hotspot): the gateway then
      // keeps routing to the old address and every call times out. "localhost" cannot go stale.
      env: { ...process.env, EUREKA_INSTANCE_HOSTNAME: 'localhost', EUREKA_INSTANCE_PREFER_IP_ADDRESS: 'false' },
      stdio: ['ignore', out, out],
      windowsHide: true,
      // Detached: the service gets its own (hidden) console, so closing or restarting the agent does not
      // take the microservices down with it. A restarted agent re-discovers them by port + command line.
      detached: true,
    });
    child.unref();
    fs.closeSync(out);
    const startError = await new Promise((resolve) => {
      child.once('error', (e) => resolve(e));
      setTimeout(() => resolve(null), 1500);
    });
    if (startError || child.exitCode !== null) {
      return { ok: false, httpStatus: 500, message: `Failed to launch ${service.name}: ${startError?.message || `exited with code ${child.exitCode}`}. See logs.` };
    }
    managed.set(service.id, { pid: child.pid, child, startedAt: new Date().toISOString() });
    child.once('exit', (code) => {
      const m = managed.get(service.id);
      if (m && m.pid === child.pid) managed.delete(service.id);
      console.log(`[agent] ${service.id} (PID ${child.pid}) exited with code ${code}`);
    });
    return {
      ok: true,
      pid: child.pid,
      message: `${service.name} process launched (PID ${child.pid}). It will show RUNNING once it answers HTTP on port ${service.port}; Eureka registration follows a few seconds later.`,
    };
  } finally {
    pending.delete(service.id);
  }
}

export async function stopService(service) {
  if (pending.has(service.id)) return { ok: false, httpStatus: 409, message: `${service.name}: another start/stop is in progress.` };
  pending.add(service.id);
  try {
    const ports = await listeningPorts();
    const pids = [...(ports.get(service.port) || [])].filter((p) => p > 0);
    if (!pids.length) {
      const m = managed.get(service.id);
      if (m && pidAlive(m.pid)) pids.push(m.pid); // still booting, not listening yet
    }
    if (!pids.length) return { ok: false, httpStatus: 409, message: `Nothing is listening on port ${service.port}; ${service.name} is already stopped.` };

    const steps = [];
    for (const pid of pids) {
      const v = await verifyOwnership(service, pid);
      steps.push(`PID ${pid}: ${v.reason}`);
      if (!v.ok) {
        return { ok: false, httpStatus: 423, message: `Refusing to stop PID ${pid} on port ${service.port}: ${v.reason}. Stop it manually if this is intended.`, steps };
      }
    }

    // Capture the Eureka instance before killing so it can be deregistered afterwards.
    const instance = service.eurekaApp ? await findEurekaInstance(service) : null;

    for (const pid of pids) {
      try { process.kill(pid); steps.push(`Sent terminate to PID ${pid}`); }
      catch (e) { steps.push(`Terminate PID ${pid} failed: ${e.message}`); }
    }

    // Verify the port is released and the processes are gone.
    let freed = false;
    for (let i = 0; i < 40; i++) {
      await sleep(250);
      const now = await listeningPorts();
      if (!now.has(service.port) && pids.every((p) => !pidAlive(p))) { freed = true; break; }
    }
    if (!freed) {
      return { ok: false, httpStatus: 500, message: `${service.name} did not stop within 10 s (port ${service.port} still in use).`, steps };
    }
    steps.push(`Port ${service.port} released, process gone`);
    managed.delete(service.id);

    // A hard terminate skips Spring's shutdown hook, which would normally send this DELETE to Eureka.
    // The agent sends the same deregistration call so the registry reflects reality immediately.
    if (instance) {
      const del = await deregister(service.eurekaApp, instance.instanceId);
      steps.push(del ? `Deregistered ${instance.instanceId} from Eureka` : `Eureka deregistration of ${instance.instanceId} failed (Eureka will evict it after lease expiry)`);
    }

    return { ok: true, message: `${service.name} stopped (PID ${pids.join(', ')}).`, steps };
  } finally {
    pending.delete(service.id);
  }
}

async function findEurekaInstance(service) {
  try {
    const r = await fetch(`${config.eurekaUrl}/eureka/apps/${encodeURIComponent(service.eurekaApp)}`, {
      headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(2000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const list = [].concat(j?.application?.instance || []);
    return list.find((i) => Number(i?.port?.$) === service.port) || null;
  } catch {
    return null;
  }
}

async function deregister(app, instanceId) {
  try {
    const r = await fetch(`${config.eurekaUrl}/eureka/apps/${encodeURIComponent(app)}/${encodeURIComponent(instanceId)}`, {
      method: 'DELETE', signal: AbortSignal.timeout(3000),
    });
    return r.ok;
  } catch {
    return false;
  }
}
