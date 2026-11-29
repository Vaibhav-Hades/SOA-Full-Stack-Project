import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Bike, ChefHat, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAsync, inr } from '../hooks';
import { restaurantApi } from '../api/services';
import type { MenuItem, Restaurant } from '../types';
import { ErrorState, Skeleton } from '../components/feedback';
import { FoodImage, RestaurantCard } from '../components/food';

// Category chips are search shortcuts (the backend has no category field).
const CATEGORIES = [
  { label: 'Biryani', q: 'biryani', emoji: '🍛' },
  { label: 'Pizza', q: 'pizza', emoji: '🍕' },
  { label: 'Burgers', q: 'burger', emoji: '🍔' },
  { label: 'South Indian', q: 'dosa', emoji: '🥞' },
  { label: 'Desserts', q: 'jamun', emoji: '🍮' },
  { label: 'Coffee', q: 'coffee', emoji: '☕' },
];

async function loadHome() {
  const restaurants = await restaurantApi.list();
  const menus = await Promise.allSettled(restaurants.map((r) => restaurantApi.menu(r.restaurantId)));
  const byId: Record<number, MenuItem[]> = {};
  restaurants.forEach((r, i) => { const m = menus[i]; byId[r.restaurantId] = m.status === 'fulfilled' ? m.value : []; });
  return { restaurants, menus: byId };
}

export default function Home() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const submit = (e: FormEvent) => { e.preventDefault(); nav(`/restaurants${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`); };

  return (
    <>
      <section className="hero">
        <div className="container hero__grid">
          <div className="hero__copy">
            <span className="eyebrow"><Sparkles size={14} /> Hot, fresh &amp; tracked live</span>
            <h1>Your city's best kitchens, <em>one thaali</em> away.</h1>
            <p className="lead">Browse real restaurants, build your cart and follow every order from kitchen to doorstep.</p>
            <form className="search" onSubmit={submit} role="search">
              <Search size={20} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search restaurants, dishes or areas" aria-label="Search" maxLength={60} />
              <button className="btn btn--primary">Find food</button>
            </form>
            <div className="hero__chips">
              {CATEGORIES.slice(0, 4).map((c) => (
                <Link key={c.q} to={`/restaurants?q=${c.q}`} className="chip">{c.emoji} {c.label}</Link>
              ))}
            </div>
          </div>
          <div className="hero__art" aria-hidden>
            <div className="plate plate--main"><FoodImage name="biryani" w={700} /></div>
            <div className="plate plate--a"><FoodImage name="pizza" w={400} /></div>
            <div className="plate plate--b"><FoodImage name="dosa" w={400} /></div>
            <div className="hero__badge"><Bike size={18} /> Order tracked via Order Service</div>
          </div>
        </div>
      </section>

      <section className="container section">
        <div className="section__head"><h2>What are you craving?</h2></div>
        <div className="cats">
          {CATEGORIES.map((c) => (
            <Link key={c.q} to={`/restaurants?q=${c.q}`} className="cat">
              <span className="cat__emoji">{c.emoji}</span>
              <span>{c.label}</span>
            </Link>
          ))}
        </div>
      </section>

      {user ? <LiveSections /> : <SignedOutPitch />}

      <section className="container section">
        <div className="features">
          <div><ChefHat /><h4>Real kitchens</h4><p className="muted">Every restaurant and dish comes live from the Restaurant Service.</p></div>
          <div><Bike /><h4>Live order status</h4><p className="muted">Orders are stored by the Order Service and tracked by ID.</p></div>
          <div><ShieldCheck /><h4>Secure by JWT</h4><p className="muted">All requests pass through the API Gateway with token validation.</p></div>
        </div>
      </section>
    </>
  );
}

function LiveSections() {
  const { data, error, loading, reload } = useAsync(loadHome, []);
  if (error) return <section className="container section"><ErrorState error={error} onRetry={reload} /></section>;

  const restaurants: Restaurant[] = data ? [...data.restaurants].sort((a, b) => Number(b.rating ?? 0) - Number(a.rating ?? 0)) : [];
  const dishes = data
    ? data.restaurants.flatMap((r) => (data.menus[r.restaurantId] || []).filter((m) => m.available !== false).map((m) => ({ m, r })))
    : [];

  return (
    <>
      <section className="container section">
        <div className="section__head">
          <h2>Top-rated restaurants</h2>
          <Link to="/restaurants" className="link-arrow">See all <ArrowRight size={16} /></Link>
        </div>
        <div className="grid grid--cards">
          {loading && Array.from({ length: 4 }).map((_, i) => <div key={i} className="rcard"><Skeleton h={170} r={16} /><div className="rcard__body"><Skeleton w="70%" /><Skeleton w="40%" /></div></div>)}
          {restaurants.slice(0, 4).map((r) => <RestaurantCard key={r.restaurantId} r={r} menuCount={data?.menus[r.restaurantId]?.length} />)}
        </div>
        {!loading && restaurants.length === 0 && <p className="muted">No restaurants have been added to the Restaurant Service yet.</p>}
      </section>

      {dishes.length > 0 && (
        <section className="container section">
          <div className="section__head"><h2>Dishes to try</h2><span className="muted small">{dishes.length} dishes across {restaurants.length} kitchens</span></div>
          <div className="dish-strip">
            {dishes.slice(0, 10).map(({ m, r }) => (
              <Link key={m.menuItemId} to={`/restaurants/${r.restaurantId}`} className="dish-tile">
                <FoodImage name={m.name} seed={m.menuItemId} w={400} src={m.imageUrl} />
                <div>
                  <strong>{m.name}</strong>
                  <span className="muted small">{r.name}</span>
                  <span className="price">{inr(Number(m.price))}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function SignedOutPitch() {
  return (
    <section className="container section">
      <div className="cta-band">
        <div>
          <h2>Sign in to see what's cooking</h2>
          <p>Restaurant menus are served through our secured API Gateway — create a free account to browse live kitchens and order.</p>
        </div>
        <div className="cta-band__actions">
          <Link to="/register" className="btn btn--primary btn--lg">Create account</Link>
          <Link to="/login" className="btn btn--light btn--lg">Sign in</Link>
        </div>
      </div>
    </section>
  );
}
