// Thaali Demo Control Agent
// -------------------------------------------------------------
// Local-only HTTP agent used by the jury dashboard (/admin/demo).
//  * Binds to 127.0.0.1 only.
//  * Every endpoint except GET /health requires the X-Demo-Token header.
//  * Rejects requests whose Origin / Host are not local.
//  * Manages ONLY the services allowlisted in services.json. No endpoint accepts a command,
//    path, PID, SQL text or port from the client - only an allowlisted service/database id.
//  * Never returns database credentials or JWT secrets.

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, servicesById, databasesById } from './config.mjs';
import { getServiceStatuses, getEurekaRegistry } from './status.mjs';
import { startService, stopService, readLog } from './processes.mjs';
import { inspectDatabase, readTableRows } from './database.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AGENT_DIR = path.resolve(__dirname, '..');

const HOST = '127.0.0.1';
const PORT = Number(process.env.DEMO_AGENT_PORT || 7070);
const ALLOWED_ORIGINS = new Set(
  (process.env.DEMO_AGENT_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173')
    .split(',').map((s) => s.trim()).filter(Boolean),
);
const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);

// ---- access token ---------------------------------------------------------
const TOKEN_FILE = path.join(AGENT_DIR, '.agent-token');
const TOKEN = process.env.DEMO_AGENT_TOKEN || crypto.randomBytes(18).toString('base64url');
fs.writeFileSync(TOKEN_FILE, TOKEN + '\n', { mode: 0o600 });

function tokenOk(req) {
  const given = String(req.headers['x-demo-token'] || '');
  const a = Buffer.from(given);
  const b = Buffer.from(TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---- helpers --------------------------------------------------------------
function send(res, status, body, origin) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

async function readJson(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('Body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

const ID_RE = /^[a-z0-9-]{1,32}$/;
const TABLE_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;

// Audit trail of control actions (in memory + log file).
const actions = [];
function audit(entry) {
  const e = { at: new Date().toISOString(), ...entry };
  actions.unshift(e);
  actions.length = Math.min(actions.length, 100);
  fs.mkdirSync(path.join(AGENT_DIR, 'logs'), { recursive: true });
  fs.appendFileSync(path.join(AGENT_DIR, 'logs', 'agent-actions.log'), JSON.stringify(e) + '\n');
}

// ---- routes ---------------------------------------------------------------
async function route(req, res) {
  const origin = req.headers.origin;
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  const parts = url.pathname.split('/').filter(Boolean);

  // DNS-rebinding / cross-site protection.
  if (!ALLOWED_HOSTS.has(String(req.headers.host || ''))) {
    return send(res, 403, { error: 'FORBIDDEN_HOST', message: 'Agent accepts only localhost Host headers.' });
  }
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return send(res, 403, { error: 'FORBIDDEN_ORIGIN', message: `Origin ${origin} is not allowed.` });
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.has(origin) ? origin : '',
      'Access-Control-Allow-Methods': 'GET, POST',
      'Access-Control-Allow-Headers': 'Content-Type, X-Demo-Token',
      'Access-Control-Max-Age': '600',
    });
    return res.end();
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, { ok: true, agent: 'thaali-demo-control-agent', version: '1.0.0', time: new Date().toISOString() }, origin);
  }

  if (!tokenOk(req)) {
    return send(res, 401, { error: 'INVALID_AGENT_TOKEN', message: 'Missing or invalid X-Demo-Token. Copy it from demo-agent/.agent-token.' }, origin);
  }

  // GET /status
  if (req.method === 'GET' && url.pathname === '/status') {
    const [services, eureka] = await Promise.all([getServiceStatuses(), getEurekaRegistry()]);
    return send(res, 200, { checkedAt: new Date().toISOString(), services, eureka }, origin);
  }

  // GET /actions
  if (req.method === 'GET' && url.pathname === '/actions') {
    return send(res, 200, { actions }, origin);
  }

  // /services/:id/(start|stop|logs)
  if (parts[0] === 'services' && parts.length === 3) {
    const id = parts[1];
    if (!ID_RE.test(id) || !servicesById.has(id)) return send(res, 404, { error: 'UNKNOWN_SERVICE' }, origin);
    const svc = servicesById.get(id);

    if (req.method === 'GET' && parts[2] === 'logs') {
      return send(res, 200, { id, lines: readLog(svc, 120) }, origin);
    }
    if (req.method === 'POST' && (parts[2] === 'start' || parts[2] === 'stop')) {
      if (!String(req.headers['content-type'] || '').includes('application/json')) {
        return send(res, 415, { error: 'JSON_REQUIRED' }, origin);
      }
      const body = await readJson(req);
      if (parts[2] === 'stop' && body.confirm !== true) {
        return send(res, 400, { error: 'CONFIRMATION_REQUIRED', message: 'Send {"confirm": true} to stop a service.' }, origin);
      }
      const result = parts[2] === 'start' ? await startService(svc) : await stopService(svc);
      audit({ action: parts[2], service: id, ok: result.ok, message: result.message });
      return send(res, result.ok ? 200 : (result.httpStatus || 409), result, origin);
    }
  }

  // GET /databases  and  GET /databases/:id/tables/:table/rows
  if (req.method === 'GET' && parts[0] === 'databases') {
    if (parts.length === 1) {
      const results = await Promise.all(config.databases.map((d) => inspectDatabase(d)));
      return send(res, 200, { checkedAt: new Date().toISOString(), databases: results }, origin);
    }
    if (parts.length === 5 && parts[2] === 'tables' && parts[4] === 'rows') {
      const [, dbId, , table] = parts;
      if (!ID_RE.test(dbId) || !databasesById.has(dbId)) return send(res, 404, { error: 'UNKNOWN_DATABASE' }, origin);
      if (!TABLE_RE.test(table)) return send(res, 400, { error: 'INVALID_TABLE' }, origin);
      const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit')) || 50));
      const result = await readTableRows(databasesById.get(dbId), table, limit);
      return send(res, result.ok ? 200 : (result.httpStatus || 500), result, origin);
    }
  }

  return send(res, 404, { error: 'NOT_FOUND' }, origin);
}

const server = http.createServer((req, res) => {
  route(req, res).catch((err) => {
    console.error('[agent] request failed:', err);
    send(res, 500, { error: 'AGENT_ERROR', message: err.message }, req.headers.origin);
  });
});

server.listen(PORT, HOST, () => {
  console.log('==============================================================');
  console.log(` Thaali Demo Control Agent listening on http://${HOST}:${PORT}`);
  console.log(` Access token : ${TOKEN}`);
  console.log(`   (also written to ${TOKEN_FILE})`);
  console.log(` Allowed origins: ${[...ALLOWED_ORIGINS].join(', ')}`);
  console.log(` Managed services: ${config.services.map((s) => `${s.id}:${s.port}`).join(', ')}`);
  console.log('==============================================================');
});
