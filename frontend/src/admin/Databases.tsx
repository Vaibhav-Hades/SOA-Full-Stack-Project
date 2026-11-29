import { useCallback, useEffect, useRef, useState } from 'react';
import { Database, Lock, RefreshCw, Table2 } from 'lucide-react';
import { agentApi, type DbInfo, type TableRows } from '../api/agent';
import { useInterval, useNow, ago } from '../hooks';
import { Spinner } from '../components/feedback';

export function Databases() {
  const [dbs, setDbs] = useState<DbInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [auto, setAuto] = useState(true);
  const [sel, setSel] = useState<{ db: string; table: string } | null>({ db: 'order', table: 'orders' });
  const [rows, setRows] = useState<TableRows | null>(null);
  const [rowsErr, setRowsErr] = useState<string | null>(null);
  const prevCounts = useRef<Record<string, number>>({});
  const [changed, setChanged] = useState<Record<string, number>>({});
  const now = useNow(1000);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await agentApi.databases();
      const diff: Record<string, number> = {};
      for (const d of r.databases) for (const t of d.tables) {
        const k = `${d.id}.${t.name}`;
        if (prevCounts.current[k] !== undefined && prevCounts.current[k] !== t.rowCount) diff[k] = t.rowCount - prevCounts.current[k];
        prevCounts.current[k] = t.rowCount;
      }
      if (Object.keys(diff).length) setChanged((c) => ({ ...c, ...diff }));
      setDbs(r.databases); setError(null);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);

  const loadRows = useCallback(async () => {
    if (!sel) return;
    try { setRows(await agentApi.rows(sel.db, sel.table, 50)); setRowsErr(null); }
    catch (e) { setRows(null); setRowsErr((e as Error).message); }
  }, [sel]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadRows(); }, [loadRows]);
  useInterval(() => { load(); loadRows(); }, auto ? 6000 : null);

  return (
    <section id="databases" className="ops-section">
      <div className="ops-section__head">
        <div><h2><Database size={18} /> Database monitoring</h2><p>Read-only PostgreSQL inspection by the agent. Credentials stay server-side; queries run in <code>READ ONLY</code> transactions.</p></div>
        <div className="row-gap">
          <label className="ops-toggle"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto-refresh 6 s</label>
          <button className="ops-btn" onClick={() => { load(); loadRows(); }} disabled={loading}>{loading ? <Spinner size={14} /> : <RefreshCw size={14} />} Refresh</button>
        </div>
      </div>
      {error && <div className="ops-alert">{error}</div>}
      <div className="dbs">
        {(dbs ?? []).map((d) => (
          <article key={d.id} className={`db ${d.connected ? 'db--ok' : 'db--bad'}`}>
            <header>
              <div><h3>{d.label}</h3><span className="ops-mono small">{d.database}</span></div>
              <span className={`ops-state ops-state--${d.connected ? 'running' : 'stopped'}`}><i />{d.connected ? 'CONNECTED' : 'DOWN'}</span>
            </header>
            {d.connected ? (
              <ul className="db__tables">
                {d.tables.map((t) => {
                  const k = `${d.id}.${t.name}`;
                  const active = sel?.db === d.id && sel.table === t.name;
                  return (
                    <li key={t.name}>
                      <button className={active ? 'on' : ''} onClick={() => setSel({ db: d.id, table: t.name })}>
                        <Table2 size={14} /> <span>{t.name}</span>
                        <strong className="ops-mono">{t.rowCount}</strong>
                        {changed[k] ? <em className="db__delta">{changed[k] > 0 ? '+' : ''}{changed[k]}</em> : null}
                      </button>
                    </li>
                  );
                })}
                {d.tables.length === 0 && <li className="ops-muted">No tables in public schema.</li>}
              </ul>
            ) : <p className="ops-bad small">{d.error}</p>}
            <footer className="ops-muted small">Last successful check: {ago(d.lastSuccess, now)}{d.responseMs !== undefined ? ` · ${d.responseMs} ms` : ''}</footer>
          </article>
        ))}
        {!dbs && !error && <p className="ops-muted">Loading database metadata…</p>}
      </div>

      {sel && (
        <div className="viewer">
          <div className="viewer__head">
            <div>
              <h3>{dbs?.find((d) => d.id === sel.db)?.label} · {sel.table}</h3>
              {rows && <code className="ops-mono small">{rows.query}</code>}
            </div>
            <div className="ops-muted small">
              {rows && <>showing {rows.rows.length} of {rows.total} · newest first · fetched {ago(rows.fetchedAt, now)}</>}
              {rows?.hiddenColumns.length ? <span className="viewer__hidden"><Lock size={12} /> hidden: {rows.hiddenColumns.join(', ')}</span> : null}
            </div>
          </div>
          {rowsErr ? <div className="ops-alert">{rowsErr}</div> : rows ? (
            <div className="viewer__scroll">
              <table className="ops-table">
                <thead><tr>{rows.columns.map((c) => <th key={c}>{c}{c === rows.primaryKey ? ' 🔑' : ''}</th>)}</tr></thead>
                <tbody>
                  {rows.rows.length === 0 && <tr><td colSpan={rows.columns.length} className="ops-muted">Table is empty.</td></tr>}
                  {rows.rows.map((r, i) => (
                    <tr key={i} className={i === 0 ? 'newest' : ''}>
                      {rows.columns.map((c) => <td key={c} className="ops-mono">{r[c] === null ? <span className="ops-muted">null</span> : String(r[c])}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Spinner />}
        </div>
      )}
    </section>
  );
}
