import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import './styles/app.css';
import './styles/ops.css';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { CustomerLayout, RequireAuth } from './components/Layout';
import { ErrorBoundary, Spinner } from './components/feedback';
import Home from './pages/Home';
import { Login, Register } from './pages/Auth';
import { RestaurantDetail, RestaurantList } from './pages/Restaurants';
import { CartPage, OrderDetail, OrdersPage, PaymentsPage } from './pages/Orders';
import PartnerPortal from './pages/Partner';

const AdminDemo = lazy(() => import('./admin/AdminDemo'));

function NotFound() {
  return (
    <div className="container section state">
      <h3>Page not found</h3>
      <p className="muted">The page you're looking for doesn't exist.</p>
      <div className="state__actions"><Link to="/" className="btn btn--primary">Go home</Link></div>
    </div>
  );
}

const authed = (el: JSX.Element) => <RequireAuth>{el}</RequireAuth>;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <ErrorBoundary>
              <Routes>
                <Route path="/admin/demo" element={<Suspense fallback={<div className="page-center"><Spinner size={28} /></div>}><AdminDemo /></Suspense>} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route element={<CustomerLayout />}>
                  <Route path="/" element={<Home />} />
                  <Route path="/restaurants" element={authed(<RestaurantList />)} />
                  <Route path="/restaurants/:id" element={authed(<RestaurantDetail />)} />
                  <Route path="/cart" element={authed(<CartPage />)} />
                  <Route path="/orders" element={authed(<OrdersPage />)} />
                  <Route path="/orders/:id" element={authed(<OrderDetail />)} />
                  <Route path="/payments" element={authed(<PaymentsPage />)} />
                  <Route path="/partner" element={authed(<PartnerPortal />)} />
                  <Route path="*" element={<NotFound />} />
                </Route>
              </Routes>
            </ErrorBoundary>
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
