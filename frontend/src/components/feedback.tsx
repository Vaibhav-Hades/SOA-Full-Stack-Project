import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertOctagon, CloudOff, KeyRound, Lock, RefreshCw, SearchX, ServerCrash, WifiOff } from 'lucide-react';
import { ApiError } from '../api/http';

/** Full error panel that explains what failed, using the classified ApiError. */
export function ErrorState({ error, onRetry, compact = false }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const e = error instanceof ApiError ? error : null;
  const kind = e?.kind ?? 'SERVER';
  const map = {
    NETWORK: { icon: WifiOff, title: 'You appear to be offline' },
    GATEWAY_DOWN: { icon: CloudOff, title: 'API Gateway unavailable' },
    SERVICE_UNAVAILABLE: { icon: ServerCrash, title: `${e?.service ?? 'Service'} unavailable` },
    UNAUTHORIZED: { icon: KeyRound, title: 'Sign in required' },
    FORBIDDEN: { icon: Lock, title: 'Access denied' },
    NOT_FOUND: { icon: SearchX, title: 'Not found' },
    BAD_REQUEST: { icon: AlertOctagon, title: 'Request rejected' },
    SERVER: { icon: AlertOctagon, title: 'Something went wrong' },
  } as const;
  const { icon: Icon, title } = map[kind];
  const message = error instanceof Error ? error.message : 'Unexpected error.';
  return (
    <div className={`state state--error ${compact ? 'state--compact' : ''}`} role="alert">
      <div className="state__icon"><Icon size={compact ? 22 : 30} /></div>
      <h3>{title}</h3>
      <p>{message}</p>
      {kind === 'SERVICE_UNAVAILABLE' && (
        <p className="state__hint">The rest of Thaali keeps working — this is the microservice architecture isolating the failure.</p>
      )}
      <div className="state__actions">
        {kind === 'UNAUTHORIZED' ? (
          <Link className="btn btn--primary" to="/login">Sign in</Link>
        ) : onRetry ? (
          <button className="btn btn--ghost" onClick={onRetry}><RefreshCw size={16} /> Try again</button>
        ) : null}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="state state--empty">
      {icon && <div className="state__icon">{icon}</div>}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action && <div className="state__actions">{action}</div>}
    </div>
  );
}

export function Skeleton({ h = 16, w = '100%', r = 10 }: { h?: number; w?: number | string; r?: number }) {
  return <span className="skeleton" style={{ height: h, width: w, borderRadius: r }} />;
}

export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-label="Loading" />;
}

interface EBState { error: Error | null }
export class ErrorBoundary extends Component<{ children: ReactNode; fallback?: (e: Error, reset: () => void) => ReactNode }, EBState> {
  state: EBState = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('UI error boundary caught:', error, info.componentStack); }
  reset = () => this.setState({ error: null });
  render() {
    if (this.state.error) {
      return this.props.fallback?.(this.state.error, this.reset) ?? (
        <div className="state state--error" style={{ margin: '64px auto', maxWidth: 560 }}>
          <div className="state__icon"><AlertOctagon size={30} /></div>
          <h3>This part of the page crashed</h3>
          <p>{this.state.error.message}</p>
          <div className="state__actions"><button className="btn btn--primary" onClick={this.reset}>Reload section</button></div>
        </div>
      );
    }
    return this.props.children;
  }
}
