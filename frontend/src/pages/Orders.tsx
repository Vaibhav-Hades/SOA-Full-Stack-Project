import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ChefHat, CircleDollarSign, Clock, Info, Minus, PartyPopper, Plus, Receipt, RefreshCw, ShoppingBag, Trash2, Wallet } from 'lucide-react';
import { orderApi, paymentApi, restaurantApi } from '../api/services';
import { ApiError, errorMessage } from '../api/http';
import { useAsync, useInterval, inr } from '../hooks';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { orderItems } from '../lib/orderItems';
import type { Order, Payment } from '../types';
import { EmptyState, ErrorState, Skeleton, Spinner } from '../components/feedback';
import { FoodImage } from '../components/food';
import { Modal } from '../components/Modal';

// ------------------------------------------------------------------ Cart / checkout
export function CartPage() {
  const cart = useCart();
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  if (cart.count === 0) {
    return (
      <div className="container section">
        <EmptyState icon={<ShoppingBag size={32} />} title="Your cart is empty" action={<Link to="/restaurants" className="btn btn--primary">Browse restaurants</Link>}>
          Add dishes from a restaurant menu and they'll show up here. Your cart is saved on this device.
        </EmptyState>
      </div>
    );
  }

  const placeOrder = async () => {
    if (!user || cart.restaurantId === null) return;
    setBusy(true); setError(null);
    try {
      const order = await orderApi.create({ userId: user.id, restaurantId: cart.restaurantId, totalAmount: cart.subtotal, orderStatus: 'PLACED' });
      if (!order?.orderId) throw new ApiError('SERVER', 'Order Service did not return an order id.', 200, 'Order Service');
      orderItems.save(order.orderId, cart.lines, cart.restaurantName || '');
      cart.clear();
      toast.success(`Order #${order.orderId} placed`, 'Saved by the Order Service in order_db.');
      nav(`/orders/${order.orderId}?placed=1`);
    } catch (e) {
      setError(e);
      toast.error('Order not placed', errorMessage(e));
    } finally { setBusy(false); }
  };

  return (
    <div className="container section">
      <div className="page-head"><div><h1>Your cart</h1><p className="muted">From <strong>{cart.restaurantName}</strong></p></div></div>
      <div className="checkout">
        <div className="panel">
          {cart.lines.map((l) => (
            <div key={l.menuItemId} className="cart-line">
              <FoodImage name={l.name} seed={l.menuItemId} w={200} className="cart-line__img" />
              <div className="cart-line__name"><strong>{l.name}</strong><span className="muted small">{inr(l.price)} each</span></div>
              <div className="stepper stepper--light">
                <button onClick={() => cart.setQty(l.menuItemId, l.qty - 1)} aria-label="Decrease"><Minus size={14} /></button>
                <span>{l.qty}</span>
                <button onClick={() => cart.setQty(l.menuItemId, l.qty + 1)} aria-label="Increase"><Plus size={14} /></button>
              </div>
              <strong className="cart-line__total">{inr(l.price * l.qty)}</strong>
              <button className="icon-btn" onClick={() => cart.remove(l.menuItemId)} aria-label={`Remove ${l.name}`}><Trash2 size={16} /></button>
            </div>
          ))}
          <div className="cart-actions">
            <Link to={`/restaurants/${cart.restaurantId}`} className="btn btn--ghost btn--sm"><Plus size={14} /> Add more items</Link>
            <button className="btn btn--ghost btn--sm" onClick={cart.clear}>Clear cart</button>
          </div>
        </div>
        <aside className="panel summary">
          <h3>Bill summary</h3>
          <div className="summary__row"><span>Items ({cart.count})</span><span>{inr(cart.subtotal)}</span></div>
          <div className="summary__row summary__total"><span>Order total</span><strong>{inr(cart.subtotal)}</strong></div>
          <p className="muted small"><Info size={13} /> Total is sent to the Order Service as <code>totalAmount</code>. You can record payment on the next screen.</p>
          {error ? <ErrorState error={error} compact /> : null}
          <button className="btn btn--primary btn--lg btn--block" onClick={placeOrder} disabled={busy}>{busy ? <Spinner /> : <>Place order · {inr(cart.subtotal)}</>}</button>
        </aside>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Status helpers
const STEPS = [
  { key: 'PLACED', label: 'Order placed', icon: Receipt },
  { key: 'CONFIRMED', label: 'Payment recorded', icon: Wallet },
  { key: 'PREPARING', label: 'Preparing', icon: ChefHat },
  { key: 'DELIVERED', label: 'Delivered', icon: CheckCircle2 },
];

export function StatusBadge({ status }: { status: string }) {
  const s = (status || 'UNKNOWN').toUpperCase();
  const tone = s === 'DELIVERED' || s === 'SUCCESS' ? 'ok' : s === 'CANCELLED' || s === 'FAILED' ? 'bad' : s === 'PLACED' ? 'warn' : 'info';
  return <span className={`badge badge--${tone}`}>{s}</span>;
}

function Tracker({ status }: { status: string }) {
  const idx = STEPS.findIndex((s) => s.key === status.toUpperCase());
  return (
    <ol className="tracker">
      {STEPS.map((s, i) => {
        const Icon = s.icon;
        const state = idx < 0 ? 'todo' : i < idx ? 'done' : i === idx ? 'current' : 'todo';
        return <li key={s.key} className={`tracker__step tracker__step--${state}`}><span className="tracker__dot"><Icon size={16} /></span><span>{s.label}</span></li>;
      })}
    </ol>
  );
}

// ------------------------------------------------------------------ Order list
async function loadMyOrders(userId: number) {
  const [orders, payments] = await Promise.all([
    orderApi.list(),
    paymentApi.list().then((p) => ({ ok: true as const, p })).catch((e) => ({ ok: false as const, e })),
  ]);
  const mine = orders.filter((o) => o.userId === userId).sort((a, b) => b.orderId - a.orderId);
  const restaurants = await restaurantApi.list().catch(() => []);
  return { mine, payments, restaurants };
}

export function OrdersPage() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useAsync(() => loadMyOrders(user!.id), [user?.id]);
  if (error) return <div className="container section"><h1>Your orders</h1><ErrorState error={error} onRetry={reload} /></div>;
  const paidIds = new Set(data?.payments.ok ? data.payments.p.map((p) => p.orderId) : []);
  const nameOf = (id: number) => data?.restaurants.find((r) => r.restaurantId === id)?.name ?? `Restaurant #${id}`;
  return (
    <div className="container section">
      <div className="page-head">
        <div><h1>Your orders</h1><p className="muted">Fetched live from the Order Service{data ? ` · ${data.mine.length} orders` : ''}</p></div>
        <button className="btn btn--ghost btn--sm" onClick={reload}><RefreshCw size={14} /> Refresh</button>
      </div>
      {data && !data.payments.ok && <div className="alert alert--warn">Payment Service is unavailable — payment status cannot be shown right now. ({errorMessage(data.payments.e)})</div>}
      {loading && <div className="stack">{[1, 2, 3].map((i) => <Skeleton key={i} h={84} r={16} />)}</div>}
      {data && data.mine.length === 0 && (
        <EmptyState icon={<Receipt size={30} />} title="No orders yet" action={<Link to="/restaurants" className="btn btn--primary">Order something delicious</Link>}>
          Orders you place will appear here.
        </EmptyState>
      )}
      <div className="stack">
        {data?.mine.map((o) => {
          const snap = orderItems.get(o.orderId);
          return (
            <Link key={o.orderId} to={`/orders/${o.orderId}`} className="order-row">
              <FoodImage name={nameOf(o.restaurantId)} seed={o.restaurantId} w={200} className="order-row__img" />
              <div className="order-row__main">
                <strong>Order #{o.orderId} · {nameOf(o.restaurantId)}</strong>
                <span className="muted small">{snap ? snap.lines.map((l) => `${l.qty}× ${l.name}`).join(', ') : 'Item details not stored by the backend'}</span>
              </div>
              <div className="order-row__side">
                <strong>{inr(o.totalAmount)}</strong>
                <span className="row-gap"><StatusBadge status={o.orderStatus} />{data.payments.ok && (paidIds.has(o.orderId) ? <span className="badge badge--ok">PAID</span> : <span className="badge badge--muted">UNPAID</span>)}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Order detail
async function loadOrder(id: number) {
  const order = await orderApi.get(id);
  const [statusText, payments, restaurant] = await Promise.all([
    orderApi.status(id).catch(() => null),
    paymentApi.list().then((p) => ({ ok: true as const, list: p.filter((x) => x.orderId === id) })).catch((e) => ({ ok: false as const, e })),
    restaurantApi.get(order.restaurantId).catch(() => null),
  ]);
  return { order, statusText, payments, restaurant };
}

export function OrderDetail() {
  const { id } = useParams();
  const oid = Number(id);
  const [params] = useSearchParams();
  const { user } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload } = useAsync(() => (Number.isInteger(oid) && oid > 0 ? loadOrder(oid) : Promise.reject(new ApiError('NOT_FOUND', 'Invalid order id.', 404))), [oid]);
  const [payOpen, setPayOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [liveStatus, setLiveStatus] = useState<string | null>(null);

  // Poll the real status endpoint every 5 s.
  useInterval(() => { orderApi.status(oid).then(setLiveStatus).catch(() => {}); }, data ? 5000 : null);

  if (error) return <div className="container section"><Link to="/orders" className="back"><ArrowLeft size={16} /> All orders</Link><ErrorState error={error} onRetry={reload} /></div>;
  if (loading || !data) return <div className="container section"><Skeleton h={140} r={20} /><div style={{ height: 16 }} /><Skeleton h={260} r={20} /></div>;

  const { order, payments, restaurant } = data;
  if (user && order.userId !== user.id) {
    return <div className="container section"><EmptyState title="This order belongs to another account">Order #{order.orderId} was placed by a different user.</EmptyState></div>;
  }
  const status = liveStatus || data.statusText || order.orderStatus;
  const snap = orderItems.get(order.orderId);
  const paid: Payment | undefined = payments.ok ? payments.list[0] : undefined;

  const recordPayment = async () => {
    setPaying(true);
    try {
      const p = await paymentApi.create({ orderId: order.orderId, amount: order.totalAmount, status: 'SUCCESS' });
      toast.success(`Payment #${p.paymentId} recorded`, 'Saved by the Payment Service in payment_db. No money was charged.');
      try {
        await orderApi.update(order.orderId, { userId: order.userId, restaurantId: order.restaurantId, totalAmount: order.totalAmount, orderStatus: 'CONFIRMED' });
      } catch (e) {
        toast.warning('Order status not updated', errorMessage(e));
      }
      setPayOpen(false);
      reload();
    } catch (e) {
      toast.error('Payment not recorded', errorMessage(e));
    } finally { setPaying(false); }
  };

  return (
    <div className="container section">
      <Link to="/orders" className="back"><ArrowLeft size={16} /> All orders</Link>
      {params.get('placed') && (
        <div className="confirm-banner">
          <PartyPopper size={28} />
          <div><h2>Order #{order.orderId} confirmed!</h2><p>Your order was saved by the Order Service (order_db). Record a payment below to complete checkout.</p></div>
        </div>
      )}
      <div className="checkout">
        <div className="stack">
          <div className="panel">
            <div className="panel__head">
              <div><h2>Order #{order.orderId}</h2><p className="muted">{restaurant?.name ?? `Restaurant #${order.restaurantId}`}{restaurant ? ` · ${restaurant.location}` : ''}</p></div>
              <StatusBadge status={status} />
            </div>
            <Tracker status={status} />
            <p className="muted small"><Clock size={13} /> Live status from <code>GET /api/orders/{order.orderId}/status</code>, refreshed every 5 s.</p>
          </div>
          <div className="panel">
            <h3>Items</h3>
            {snap ? (
              <ul className="items">
                {snap.lines.map((l) => <li key={l.menuItemId}><span>{l.qty} × {l.name}</span><span>{inr(l.price * l.qty)}</span></li>)}
              </ul>
            ) : <p className="muted">Item details aren't available on this device.</p>}
            <p className="muted small"><Info size={13} /> The Order Service stores the total only; the item list is kept on this device for display.</p>
          </div>
        </div>
        <aside className="panel summary">
          <h3>Payment</h3>
          <div className="summary__row summary__total"><span>Order total</span><strong>{inr(order.totalAmount)}</strong></div>
          {!payments.ok ? (
            <ErrorState error={payments.e} onRetry={reload} compact />
          ) : paid ? (
            <div className="paid">
              <CheckCircle2 size={22} />
              <div><strong>Payment #{paid.paymentId} · {paid.status}</strong><span className="muted small">{inr(paid.amount)} recorded in payment_db</span></div>
            </div>
          ) : (
            <>
              <p className="muted small">No payment recorded for this order yet.</p>
              <button className="btn btn--primary btn--lg btn--block" onClick={() => setPayOpen(true)}><CircleDollarSign size={18} /> Pay {inr(order.totalAmount)}</button>
            </>
          )}
          <div className="notice"><Info size={14} /><span>Demo payment: this creates a transaction record in the Payment Service. It is <strong>not</strong> a real payment gateway and no money moves.</span></div>
        </aside>
      </div>

      <Modal open={payOpen} title="Record payment" onClose={() => !paying && setPayOpen(false)}
        footer={<>
          <button className="btn btn--ghost" onClick={() => setPayOpen(false)} disabled={paying}>Cancel</button>
          <button className="btn btn--primary" onClick={recordPayment} disabled={paying}>{paying ? <Spinner /> : `Record ${inr(order.totalAmount)}`}</button>
        </>}>
        <p>This sends <code>POST /api/payments</code> with <code>{`{ orderId: ${order.orderId}, amount: ${order.totalAmount}, status: "SUCCESS" }`}</code> and then marks the order <strong>CONFIRMED</strong>.</p>
        <div className="notice notice--strong"><Info size={16} /><span>Simulated checkout — no card, UPI or bank details are collected and nothing is charged.</span></div>
      </Modal>
    </div>
  );
}

// ------------------------------------------------------------------ Payments history
async function loadPayments(userId: number) {
  const [orders, payments] = await Promise.all([orderApi.list(), paymentApi.list()]);
  const mine = new Map(orders.filter((o) => o.userId === userId).map((o) => [o.orderId, o]));
  return payments.filter((p) => mine.has(p.orderId)).sort((a, b) => b.paymentId - a.paymentId).map((p) => ({ p, o: mine.get(p.orderId) as Order }));
}

export function PaymentsPage() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useAsync(() => loadPayments(user!.id), [user?.id]);
  return (
    <div className="container section">
      <div className="page-head">
        <div><h1>Payments</h1><p className="muted">Payment records from the Payment Service for your orders</p></div>
        <button className="btn btn--ghost btn--sm" onClick={reload}><RefreshCw size={14} /> Refresh</button>
      </div>
      <div className="notice"><Info size={14} /> These are recorded transactions, not charges from a real payment gateway.</div>
      {error ? <ErrorState error={error} onRetry={reload} /> : loading ? <Skeleton h={180} r={16} /> : data && data.length === 0 ? (
        <EmptyState icon={<Wallet size={30} />} title="No payments yet">Record a payment from any order's page.</EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Payment</th><th>Order</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>
              {data?.map(({ p, o }) => (
                <tr key={p.paymentId}>
                  <td>#{p.paymentId}</td>
                  <td><Link to={`/orders/${o.orderId}`}>Order #{o.orderId}</Link></td>
                  <td>{inr(p.amount)}</td>
                  <td><StatusBadge status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
