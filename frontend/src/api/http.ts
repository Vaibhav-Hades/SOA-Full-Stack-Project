// Single HTTP client for everything that goes through the API Gateway (/api -> :8080).
// Classifies failures so pages can show meaningful messages instead of blank screens.
import { tokenStore } from './tokenStore';
import { logRequest } from './requestLog';

export type ApiErrorKind =
  | 'NETWORK'              // browser could not reach the web/dev server at all
  | 'GATEWAY_DOWN'         // API Gateway process not reachable
  | 'SERVICE_UNAVAILABLE'  // gateway up, downstream microservice not available
  | 'UNAUTHORIZED'         // 401: missing / invalid / expired JWT
  | 'FORBIDDEN'            // 403
  | 'NOT_FOUND'
  | 'BAD_REQUEST'
  | 'SERVER';

export const SERVICE_BY_PREFIX: Record<string, string> = {
  '/auth': 'Auth Service',
  '/restaurants': 'Restaurant Service',
  '/orders': 'Order Service',
  '/payments': 'Payment Service',
};

export function serviceForPath(path: string): string {
  const key = Object.keys(SERVICE_BY_PREFIX).find((p) => path.startsWith(p));
  return key ? SERVICE_BY_PREFIX[key] : 'Backend service';
}

export class ApiError extends Error {
  constructor(
    public kind: ApiErrorKind,
    message: string,
    public status: number | null = null,
    public service: string | null = null,
    public detail: string | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type UnauthorizedHandler = (reason: string) => void;
let onUnauthorized: UnauthorizedHandler | null = null;
export function setUnauthorizedHandler(fn: UnauthorizedHandler | null) {
  onUnauthorized = fn;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Attach the JWT (default true). */
  auth?: boolean;
  /** Do not trigger the global logout on 401 (used by login itself). */
  silent401?: boolean;
  /** Do not record this call in the request log (used by background polling). */
  quiet?: boolean;
  signal?: AbortSignal;
}

export interface RawResult<T> {
  data: T;
  status: number;
  ms: number;
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  const type = res.headers.get('content-type') || '';
  if (type.includes('json')) {
    try { return JSON.parse(text); } catch { return text; }
  }
  return text;
}

export async function requestRaw<T>(path: string, opts: RequestOptions = {}): Promise<RawResult<T>> {
  const { method = 'GET', body, auth = true, silent401 = false, quiet = false, signal } = opts;
  const headers: Record<string, string> = { Accept: 'application/json, text/plain' };
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  const service = serviceForPath(path);

  if (auth) {
    const token = tokenStore.get();
    if (!token) throw new ApiError('UNAUTHORIZED', 'Please sign in to continue.', 401, service);
    if (tokenStore.isExpired(token)) {
      onUnauthorized?.('Your session has expired. Please sign in again.');
      throw new ApiError('UNAUTHORIZED', 'Your session has expired. Please sign in again.', 401, service);
    }
    headers.Authorization = `Bearer ${token}`;
  }

  const started = performance.now();
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method, headers, signal,
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    if (!quiet) logRequest({ method, path: `/api${path}`, status: null, ms: null, auth, service, note: 'network error' });
    throw new ApiError('NETWORK', 'Network error: the web server could not be reached. Check your connection.', null, service);
  }
  const ms = Math.round(performance.now() - started);
  const data = await readBody(res);
  if (!quiet) logRequest({ method, path: `/api${path}`, status: res.status, ms, auth, service });

  if (res.ok) return { data: data as T, status: res.status, ms };

  const detail = typeof data === 'string' ? data.slice(0, 300) : data ? JSON.stringify(data).slice(0, 300) : null;

  if (res.headers.get('x-proxy-error') === 'gateway') {
    throw new ApiError('GATEWAY_DOWN', 'The API Gateway is not reachable. All customer operations are unavailable right now.', 502, 'API Gateway', detail);
  }
  switch (res.status) {
    case 401:
      if (!silent401) onUnauthorized?.('Your session is no longer valid. Please sign in again.');
      throw new ApiError('UNAUTHORIZED', 'Authentication required or token invalid (HTTP 401).', 401, service, detail);
    case 403:
      throw new ApiError('FORBIDDEN', 'This request was rejected (HTTP 403).', 403, service, detail);
    case 404:
      throw new ApiError('NOT_FOUND', 'The requested resource was not found.', 404, service, detail);
    case 400:
    case 415:
    case 422:
      throw new ApiError('BAD_REQUEST', 'The request was invalid.', res.status, service, detail);
    case 502:
    case 503:
    case 504:
      throw new ApiError('SERVICE_UNAVAILABLE', `${service} is currently unavailable (HTTP ${res.status}). The API Gateway could not reach a running instance.`, res.status, service, detail);
    default: {
      // When the gateway's cached instance refuses the connection, Spring Cloud Gateway (WebFlux) answers 500
      // with its own error body, which carries a "requestId" field. Errors produced by the downstream Spring MVC
      // services never contain requestId, so this reliably means "gateway could not reach the service".
      const fromGateway = !!data && typeof data === 'object' && 'requestId' in (data as Record<string, unknown>);
      const refused = fromGateway || (detail && /connection refused|unable to find instance|no servers available/i.test(detail));
      if (refused) {
        throw new ApiError('SERVICE_UNAVAILABLE', `${service} is currently unavailable (HTTP ${res.status}).`, res.status, service, detail);
      }
      throw new ApiError('SERVER', `${service} returned an error (HTTP ${res.status}).`, res.status, service, detail);
    }
  }
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  return (await requestRaw<T>(path, opts)).data;
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return 'Something went wrong.';
}
