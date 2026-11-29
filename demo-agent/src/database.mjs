import pg from 'pg';
import { readSpringProperties, servicesById } from './config.mjs';

// Connection settings are read from each service's own application.properties, server-side only.
// They are never included in any HTTP response.
function connectionFor(db) {
  const svc = servicesById.get(db.propertiesFrom);
  const props = readSpringProperties(svc);
  const url = props['spring.datasource.url'] || '';
  const m = url.match(/^jdbc:postgresql:\/\/([^:/]+)(?::(\d+))?\/([^?]+)/);
  if (!m) throw new Error(`No PostgreSQL datasource configured in ${svc.name}`);
  return {
    host: m[1],
    port: Number(m[2] || 5432),
    database: m[3],
    user: process.env.PGUSER || props['spring.datasource.username'] || 'postgres',
    password: process.env.PGPASSWORD || props['spring.datasource.password'] || undefined,
    connectionTimeoutMillis: 2500,
    statement_timeout: 4000,
    application_name: 'thaali-demo-agent (read-only)',
  };
}

async function withReadOnly(db, fn) {
  const client = new pg.Client(connectionFor(db));
  await client.connect();
  try {
    await client.query('BEGIN TRANSACTION READ ONLY');
    const result = await fn(client);
    await client.query('ROLLBACK');
    return result;
  } finally {
    await client.end().catch(() => {});
  }
}

async function listTables(client) {
  const { rows } = await client.query(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`,
  );
  return rows.map((r) => r.table_name);
}

const lastSuccess = new Map();

export async function inspectDatabase(db) {
  const started = performance.now();
  let physicalName = null;
  try {
    physicalName = connectionFor(db).database;
    const tables = await withReadOnly(db, async (client) => {
      const names = await listTables(client);
      const out = [];
      for (const name of names) {
        const ident = client.escapeIdentifier(name);
        const { rows } = await client.query(`SELECT count(*)::int AS n FROM public.${ident}`);
        const cols = await client.query(
          `SELECT column_name, data_type FROM information_schema.columns
            WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`, [name]);
        out.push({
          name,
          rowCount: rows[0].n,
          columns: cols.rows
            .filter((c) => !(db.hiddenColumns || []).includes(c.column_name))
            .map((c) => ({ name: c.column_name, type: c.data_type })),
        });
      }
      return out;
    });
    const at = new Date().toISOString();
    lastSuccess.set(db.id, at);
    return { id: db.id, label: db.label, database: physicalName, connected: true, tables, lastSuccess: at, responseMs: Math.round(performance.now() - started) };
  } catch (e) {
    return { id: db.id, label: db.label, database: physicalName, connected: false, error: e.code ? `${e.code}: ${e.message}` : e.message, tables: [], lastSuccess: lastSuccess.get(db.id) || null };
  }
}

/** Read-only rows of one table. The table name must exist in information_schema for this database. */
export async function readTableRows(db, table, limit) {
  try {
    return await withReadOnly(db, async (client) => {
      const names = await listTables(client);
      if (!names.includes(table)) return { ok: false, httpStatus: 404, error: 'UNKNOWN_TABLE' };
      const cols = (await client.query(
        `SELECT column_name FROM information_schema.columns
          WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`, [table])).rows.map((r) => r.column_name);
      const visible = cols.filter((c) => !(db.hiddenColumns || []).includes(c));
      const pk = (await client.query(
        `SELECT a.attname FROM pg_index i
           JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
          WHERE i.indrelid = $1::regclass AND i.indisprimary`, [`public.${client.escapeIdentifier(table)}`])).rows[0]?.attname;
      const select = visible.map((c) => client.escapeIdentifier(c)).join(', ') || '1';
      const order = pk ? ` ORDER BY ${client.escapeIdentifier(pk)} DESC` : '';
      const { rows } = await client.query(`SELECT ${select} FROM public.${client.escapeIdentifier(table)}${order} LIMIT $1`, [limit]);
      const total = (await client.query(`SELECT count(*)::int AS n FROM public.${client.escapeIdentifier(table)}`)).rows[0].n;
      return {
        ok: true, table, columns: visible, hiddenColumns: cols.filter((c) => !visible.includes(c)),
        primaryKey: pk || null, rows, total, limit, fetchedAt: new Date().toISOString(),
        query: `SELECT ${visible.join(', ')} FROM ${table}${pk ? ` ORDER BY ${pk} DESC` : ''} LIMIT ${limit}`,
      };
    });
  } catch (e) {
    return { ok: false, httpStatus: 503, error: 'DB_UNAVAILABLE', message: e.message };
  }
}
