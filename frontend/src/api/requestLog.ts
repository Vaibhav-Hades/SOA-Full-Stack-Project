// In-memory log of the API calls this tab has made (never contains the token itself, only whether one was sent).
// Powers the "Recent API calls" table in the JWT inspector.
import { useSyncExternalStore } from 'react';

export interface LogEntry {
  id: number;
  at: number;
  method: string;
  path: string;
  status: number | null;
  ms: number | null;
  /** an Authorization: Bearer header was attached */
  auth: boolean;
  service: string;
  note?: string;
}

let entries: LogEntry[] = [];
let seq = 0;
const subscribers = new Set<() => void>();

export function logRequest(e: Omit<LogEntry, 'id' | 'at'>) {
  entries = [{ ...e, id: ++seq, at: Date.now() }, ...entries].slice(0, 40);
  subscribers.forEach((fn) => fn());
}

export function useRequestLog(): LogEntry[] {
  return useSyncExternalStore(
    (cb) => { subscribers.add(cb); return () => { subscribers.delete(cb); }; },
    () => entries,
  );
}
