import { useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu, ShoppingBag, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { Spinner } from './feedback';

// Both links are configurable at build time (see frontend/.env.example); Swagger is proxied, so the default is relative.
const SWAGGER_URL = import.meta.env.VITE_SWAGGER_URL || '/swagger-ui.html';
const EUREKA_URL = import.meta.env.VITE_EUREKA_DASHBOARD_URL || 'http://localhost:8761';

export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="Thaali home">
      <svg viewBox="0 0 100 100" width="34" height="34" aria-hidden>
        <circle cx="50" cy="50" r="46" fill="#FFB627" />
        <circle cx="50" cy="50" r="31" fill="#1C0F2E" />
        <circle cx="50" cy="50" r="13" fill="#FF5A5F" />
        <circle cx="50" cy="20" r="5" fill="#2E9E6A" />
      </svg>
      <span>thaali</span>
    </Link>
  );
}

function Navbar() {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const links = (
    <>
      <NavLink to="/restaurants" onClick={() => setOpen(false)}>Restaurants</NavLink>
      {user && <NavLink to="/orders" onClick={() => setOpen(false)}>Orders</NavLink>}
      {user && <NavLink to="/payments" onClick={() => setOpen(false)}>Payments</NavLink>}
      {user && <NavLink to="/partner" onClick={() => setOpen(false)}>Partner portal</NavLink>}
    </>
  );
  return (
    <header className="nav">
      <div className="container nav__inner">
        <Logo />
        <nav className="nav__links">{links}</nav>
        <div className="nav__right">
          <Link to="/cart" className="cart-btn" aria-label={`Cart, ${count} items`}>
            <ShoppingBag size={20} />
            {count > 0 && <span className="cart-btn__badge">{count}</span>}
          </Link>
          {user ? (
            <div className="nav__user">
              <span className="avatar">{(user.fullName || user.username).slice(0, 1).toUpperCase()}</span>
              <span className="nav__name">{user.fullName || user.username}</span>
              <button className="icon-btn" title="Sign out" onClick={() => { logout(); nav('/'); }}><LogOut size={18} /></button>
            </div>
          ) : (
            <>
              <Link to="/login" className="btn btn--ghost btn--sm hide-sm">Sign in</Link>
              <Link to="/register" className="btn btn--primary btn--sm">Get started</Link>
            </>
          )}
          <button className="icon-btn nav__burger" onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X /> : <Menu />}</button>
        </div>
      </div>
      {open && <nav className="nav__mobile container">{links}{!user && <NavLink to="/login">Sign in</NavLink>}</nav>}
    </header>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <div className="container footer__grid">
        <div>
          <Logo />
          <p className="muted">Food from Vijayawada's favourite kitchens, delivered by a Spring Boot microservices platform.</p>
        </div>
        <div>
          <h4>Explore</h4>
          <Link to="/restaurants">All restaurants</Link>
          <Link to="/orders">Track an order</Link>
          <Link to="/cart">Your cart</Link>
        </div>
        <div>
          <h4>Platform</h4>
          <Link to="/admin/demo">Jury demo dashboard</Link>
          <a href={SWAGGER_URL} target="_blank" rel="noreferrer">API documentation</a>
          <a href={EUREKA_URL} target="_blank" rel="noreferrer">Eureka registry</a>
        </div>
        <div>
          <h4>Note</h4>
          <p className="muted small">Payments on Thaali are recorded transactions in the Payment Service. No real money is charged — there is no payment gateway connected.</p>
        </div>
      </div>
      <div className="container footer__base small muted">© 2026 Thaali · Academic microservices project</div>
    </footer>
  );
}

export function CustomerLayout() {
  return (
    <div className="customer">
      <Navbar />
      <main className="main"><Outlet /></main>
      <Footer />
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, restoring } = useAuth();
  const loc = useLocation();
  if (restoring && !user) return <div className="page-center"><Spinner size={28} /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  return <>{children}</>;
}
