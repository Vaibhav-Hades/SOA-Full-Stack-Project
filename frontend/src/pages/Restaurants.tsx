import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Minus, Plus, Search, ShoppingBag, Star, UtensilsCrossed, MapPin } from 'lucide-react';
import { restaurantApi } from '../api/services';
import { useAsync, inr } from '../hooks';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import type { MenuItem, Restaurant } from '../types';
import { EmptyState, ErrorState, Skeleton } from '../components/feedback';
import { FoodImage, Rating, RestaurantCard } from '../components/food';
import { Modal } from '../components/Modal';

type Sort = 'rating' | 'name';

async function loadAll() {
  const restaurants = await restaurantApi.list();
  const menus = await Promise.allSettled(restaurants.map((r) => restaurantApi.menu(r.restaurantId)));
  const byId: Record<number, MenuItem[] | null> = {};
  restaurants.forEach((r, i) => { const m = menus[i]; byId[r.restaurantId] = m.status === 'fulfilled' ? m.value : null; });
  return { restaurants, menus: byId };
}

export function RestaurantList() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const [minRating, setMinRating] = useState(0);
  const [sort, setSort] = useState<Sort>('rating');
  const { data, error, loading, reload } = useAsync(loadAll, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    const needle = q.trim().toLowerCase();
    return data.restaurants
      .filter((r) => Number(r.rating ?? 0) >= minRating)
      .filter((r) => !needle
        || r.name.toLowerCase().includes(needle)
        || r.location.toLowerCase().includes(needle)
        || (data.menus[r.restaurantId] || []).some((m) => m.name.toLowerCase().includes(needle) || (m.description || '').toLowerCase().includes(needle)))
      .sort((a, b) => (sort === 'rating' ? Number(b.rating ?? 0) - Number(a.rating ?? 0) : a.name.localeCompare(b.name)));
  }, [data, q, minRating, sort]);

  return (
    <div className="container section">
      <div className="page-head">
        <div>
          <h1>Restaurants</h1>
          <p className="muted">{data ? `${data.restaurants.length} kitchens live from the Restaurant Service` : error ? 'Restaurant data is unavailable right now' : 'Loading kitchens…'}</p>
        </div>
      </div>
      <div className="toolbar">
        <label className="search search--inline">
          <Search size={18} />
          <input
            value={q}
            onChange={(e) => { const v = e.target.value.slice(0, 60); setParams(v ? { q: v } : {}, { replace: true }); }}
            placeholder="Search by restaurant, dish or area"
            aria-label="Search restaurants"
          />
        </label>
        <div className="segmented" role="group" aria-label="Minimum rating">
          {[0, 4, 4.5].map((r) => (
            <button key={r} className={minRating === r ? 'on' : ''} onClick={() => setMinRating(r)}>{r === 0 ? 'All' : <><Star size={12} /> {r}+</>}</button>
          ))}
        </div>
        <select className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
          <option value="rating">Top rated</option>
          <option value="name">Name A–Z</option>
        </select>
      </div>

      {error ? <ErrorState error={error} onRetry={reload} /> : (
        <div className="grid grid--cards">
          {loading && Array.from({ length: 8 }).map((_, i) => <div key={i} className="rcard"><Skeleton h={170} r={16} /><div className="rcard__body"><Skeleton w="70%" /><Skeleton w="40%" /></div></div>)}
          {!loading && filtered.map((r) => <RestaurantCard key={r.restaurantId} r={r} menuCount={data?.menus[r.restaurantId]?.length} />)}
        </div>
      )}
      {!loading && !error && data && filtered.length === 0 && (
        <EmptyState icon={<UtensilsCrossed size={30} />} title={data.restaurants.length ? 'No matches' : 'No restaurants yet'}
          action={q || minRating ? <button className="btn btn--ghost" onClick={() => { setParams({}); setMinRating(0); }}>Clear filters</button> : undefined}>
          {data.restaurants.length ? `Nothing matches “${q}”. Try another dish or area.` : 'The Restaurant Service returned an empty list.'}
        </EmptyState>
      )}
    </div>
  );
}

async function loadRestaurant(id: number) {
  const [restaurant, menu] = await Promise.all([restaurantApi.get(id), restaurantApi.menu(id)]);
  return { restaurant, menu };
}

export function RestaurantDetail() {
  const { id } = useParams();
  const rid = Number(id);
  const valid = Number.isInteger(rid) && rid > 0;
  const { data, error, loading, reload } = useAsync(() => (valid ? loadRestaurant(rid) : Promise.reject(new Error('Invalid restaurant id'))), [rid]);
  const cart = useCart();
  const toast = useToast();
  const nav = useNavigate();
  const [conflict, setConflict] = useState<MenuItem | null>(null);
  const [filter, setFilter] = useState('');

  if (error) return <div className="container section"><Link to="/restaurants" className="back"><ArrowLeft size={16} /> All restaurants</Link><ErrorState error={error} onRetry={reload} /></div>;
  if (loading || !data) {
    return <div className="container section"><Skeleton h={260} r={24} /><div style={{ height: 24 }} /><Skeleton h={90} /><div style={{ height: 12 }} /><Skeleton h={90} /></div>;
  }
  const { restaurant: r, menu } = data;
  const items = menu.filter((m) => m.name.toLowerCase().includes(filter.toLowerCase()));

  const add = (m: MenuItem) => {
    if (!cart.add(m, r)) { setConflict(m); return; }
    toast.success(`${m.name} added`, `${inr(Number(m.price))} · ${r.name}`);
  };

  return (
    <div className="container section">
      <Link to="/restaurants" className="back"><ArrowLeft size={16} /> All restaurants</Link>
      <div className="rhero">
        <FoodImage name={r.name} seed={r.restaurantId} w={1400} src={r.imageUrl} />
        <div className="rhero__overlay">
          <Rating value={r.rating} />
          <h1>{r.name}</h1>
          <p><MapPin size={16} /> {r.location}</p>
        </div>
      </div>

      <div className="menu-layout">
        <div>
          <div className="section__head">
            <h2>Menu <span className="muted small">({menu.length})</span></h2>
            {menu.length > 4 && (
              <label className="search search--inline search--sm"><Search size={16} /><input value={filter} onChange={(e) => setFilter(e.target.value.slice(0, 40))} placeholder="Find a dish" aria-label="Find a dish" /></label>
            )}
          </div>
          {menu.length === 0 && <EmptyState icon={<UtensilsCrossed size={28} />} title="No dishes yet">This restaurant has not added menu items to the Restaurant Service.</EmptyState>}
          <div className="menu-list">
            {items.map((m) => {
              const qty = cart.restaurantId === r.restaurantId ? cart.qtyOf(m.menuItemId) : 0;
              const unavailable = m.available === false;
              return (
                <article key={m.menuItemId} className={`menu-item ${unavailable ? 'menu-item--off' : ''}`}>
                  <div className="menu-item__text">
                    <h3>{m.name}</h3>
                    <span className="price">{inr(Number(m.price))}</span>
                    {m.description && <p className="muted">{m.description}</p>}
                    {unavailable && <span className="tag">Currently unavailable</span>}
                  </div>
                  <div className="menu-item__media">
                    <FoodImage name={m.name} seed={m.menuItemId} w={300} src={m.imageUrl} />
                    {!unavailable && (qty === 0 ? (
                      <button className="add-btn" onClick={() => add(m)}>ADD</button>
                    ) : (
                      <div className="stepper">
                        <button onClick={() => cart.setQty(m.menuItemId, qty - 1)} aria-label="Decrease"><Minus size={14} /></button>
                        <span>{qty}</span>
                        <button onClick={() => cart.setQty(m.menuItemId, qty + 1)} aria-label="Increase"><Plus size={14} /></button>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
        <aside className="mini-cart">
          <h3><ShoppingBag size={18} /> Your order</h3>
          {cart.count === 0 ? <p className="muted">Your cart is empty. Add dishes to get started.</p> : (
            <>
              <p className="muted small">From {cart.restaurantName}</p>
              <ul>
                {cart.lines.map((l) => <li key={l.menuItemId}><span>{l.qty} × {l.name}</span><span>{inr(l.price * l.qty)}</span></li>)}
              </ul>
              <div className="mini-cart__total"><span>Subtotal</span><strong>{inr(cart.subtotal)}</strong></div>
              <button className="btn btn--primary btn--block" onClick={() => nav('/cart')}>Review &amp; checkout</button>
            </>
          )}
        </aside>
      </div>

      {cart.count > 0 && (
        <button className="floating-cart" onClick={() => nav('/cart')}>
          <span>{cart.count} item{cart.count > 1 ? 's' : ''} · {inr(cart.subtotal)}</span>
          <strong>View cart →</strong>
        </button>
      )}

      <Modal open={!!conflict} title="Start a new cart?" onClose={() => setConflict(null)}
        footer={<>
          <button className="btn btn--ghost" onClick={() => setConflict(null)}>Keep current cart</button>
          <button className="btn btn--primary" onClick={() => { if (conflict) { cart.replaceWith(conflict, r); toast.info('New cart started', `${conflict.name} from ${r.name}`); } setConflict(null); }}>Start new cart</button>
        </>}>
        <p>Your cart has dishes from <strong>{cart.restaurantName}</strong>. Each order is placed with a single restaurant, so adding this dish will clear your current cart.</p>
      </Modal>
    </div>
  );
}

export type { Restaurant };
