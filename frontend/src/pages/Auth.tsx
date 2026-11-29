import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail, User as UserIcon, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError, errorMessage } from '../api/http';
import { Spinner } from '../components/feedback';
import { FoodImage } from '../components/food';
import { Logo as BrandLogo } from '../components/Layout';

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="auth">
      <div className="auth__art" aria-hidden>
        <FoodImage name="paneer masala" w={1100} />
        <div className="auth__quote">
          <strong>“Order placed → stored in order_db → tracked live.”</strong>
          <span>Every screen here talks to a real microservice.</span>
        </div>
      </div>
      <div className="auth__panel">
        <BrandLogo />
        <h1>{title}</h1>
        <p className="muted">{subtitle}</p>
        {children}
      </div>
    </div>
  );
}

function Field({ icon, label, error, ...input }: { icon: React.ReactNode; label: string; error?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`field ${error ? 'field--error' : ''}`}>
      <span className="field__label">{label}</span>
      <span className="field__control">{icon}<input {...input} /></span>
      {error && <span className="field__error">{error}</span>}
    </label>
  );
}

export function Login() {
  const { user, login } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string; username?: string } };
  const [username, setUsername] = useState(loc.state?.username ?? '');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user) return <Navigate to={loc.state?.from || '/restaurants'} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) { setError('Enter your username and password.'); return; }
    setBusy(true); setError(null);
    try {
      const me = await login(username.trim(), password);
      toast.success(`Welcome back, ${me.fullName || me.username}!`, 'JWT issued by Auth Service and validated by the gateway.');
      nav(loc.state?.from || '/restaurants', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally { setBusy(false); }
  };

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to order from your favourite kitchens.">
      <form className="form" onSubmit={submit} noValidate>
        <Field icon={<UserIcon size={18} />} label="Username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" maxLength={50} autoFocus />
        <label className="field">
          <span className="field__label">Password</span>
          <span className="field__control"><Lock size={18} />
            <input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={100} />
            <button type="button" className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
          </span>
        </label>
        {error && <div className="alert alert--error" role="alert">{error}</div>}
        <button className="btn btn--primary btn--lg btn--block" disabled={busy}>{busy ? <Spinner /> : 'Sign in'}</button>
        <p className="muted center">New to Thaali? <Link to="/register">Create an account</Link></p>
      </form>
    </AuthShell>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function Register() {
  const { user, register } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [f, setF] = useState({ fullName: '', username: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  if (user) return <Navigate to="/restaurants" replace />;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const validate = () => {
    const er: Record<string, string> = {};
    if (f.fullName.trim().length < 2) er.fullName = 'Enter your full name.';
    if (f.fullName.length > 100) er.fullName = 'Max 100 characters.';
    if (!/^[A-Za-z0-9_.]{3,50}$/.test(f.username)) er.username = '3–50 letters, numbers, dot or underscore.';
    if (!EMAIL_RE.test(f.email) || f.email.length > 100) er.email = 'Enter a valid email address.';
    if (f.password.length < 8) er.password = 'At least 8 characters.';
    if (f.confirm !== f.password) er.confirm = 'Passwords do not match.';
    setErrors(er);
    return Object.keys(er).length === 0;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setServerError(null);
    if (!validate()) return;
    setBusy(true);
    try {
      const created = await register({ fullName: f.fullName.trim(), username: f.username.trim(), email: f.email.trim(), password: f.password });
      toast.success('Account created', `User #${created.id} saved in auth_db. Please sign in.`);
      nav('/login', { state: { username: created.username } });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : errorMessage(err));
    } finally { setBusy(false); }
  };

  return (
    <AuthShell title="Create your account" subtitle="Takes 20 seconds. Your account is stored by the Auth Service.">
      <form className="form" onSubmit={submit} noValidate>
        <Field icon={<UserRound size={18} />} label="Full name" value={f.fullName} onChange={set('fullName')} error={errors.fullName} autoComplete="name" maxLength={100} autoFocus />
        <div className="form__row">
          <Field icon={<UserIcon size={18} />} label="Username" value={f.username} onChange={set('username')} error={errors.username} autoComplete="username" maxLength={50} />
          <Field icon={<Mail size={18} />} label="Email" type="email" value={f.email} onChange={set('email')} error={errors.email} autoComplete="email" maxLength={100} />
        </div>
        <div className="form__row">
          <Field icon={<Lock size={18} />} label="Password" type="password" value={f.password} onChange={set('password')} error={errors.password} autoComplete="new-password" maxLength={100} />
          <Field icon={<Lock size={18} />} label="Confirm password" type="password" value={f.confirm} onChange={set('confirm')} error={errors.confirm} autoComplete="new-password" maxLength={100} />
        </div>
        {serverError && <div className="alert alert--error" role="alert">{serverError}</div>}
        <button className="btn btn--primary btn--lg btn--block" disabled={busy}>{busy ? <Spinner /> : 'Create account'}</button>
        <p className="muted center">Already have an account? <Link to="/login">Sign in</Link></p>
      </form>
    </AuthShell>
  );
}
