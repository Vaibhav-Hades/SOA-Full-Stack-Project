import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Star } from 'lucide-react';
import type { Restaurant } from '../types';
import { tokenStore } from '../api/tokenStore';

// Photos come from, in order of preference:
//   1. an image the restaurant uploaded (stored by the Restaurant Service, path kept in restaurant_db.image_url);
//   2. an external https URL, if one was saved;
//   3. a decorative stock photo picked by keyword from the dish / restaurant name (Unsplash);
//   4. a branded gradient tile when nothing can be loaded (e.g. offline).
const U = (id: string, w = 900) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=70`;
const LIBRARY: [RegExp, string][] = [
  [/biryani|pulao|rice/i, 'photo-1563379091339-03b21ab4a4f8'],
  [/pizza|napoli|margherita|farmhouse/i, 'photo-1513104890138-7c749659a591'],
  [/burger|yard|smash/i, 'photo-1568901346375-23c9450c58cd'],
  [/fries/i, 'photo-1573080496219-bb080dd4f877'],
  [/dosa|idli|vada|darbar|south/i, 'photo-1630383249896-424e482df921'],
  [/coffee|shake/i, 'photo-1509042239860-f550ce710b93'],
  [/pasta|penne|arrabbiata/i, 'photo-1563379926898-05f4575a45d8'],
  [/tiramisu|jamun|dessert|cake|sweet/i, 'photo-1551024601-bec78aea704b'],
  [/paneer|masala|curry|chicken|spice|garden|naan|andhra/i, 'photo-1585937421612-70a008356fbe'],
];
const FALLBACKS = ['photo-1504674900247-0877df9cc836', 'photo-1546069901-ba9599a7e63c', 'photo-1540189549336-e6e99c3679fe', 'photo-1555396273-367ea4eb4db5'];

export function imageFor(name: string, seed = 0, w = 900) {
  const hit = LIBRARY.find(([re]) => re.test(name));
  return U(hit ? hit[1] : FALLBACKS[Math.abs(seed) % FALLBACKS.length], w);
}

// Uploaded images live behind the JWT-protected gateway, and <img> cannot send an Authorization header,
// so they are fetched with the token and shown through a blob: URL (cached for the session).
const blobCache = new Map<string, string>();
const pending = new Map<string, Promise<string>>();

function loadProtectedImage(src: string): Promise<string> {
  const cached = blobCache.get(src);
  if (cached) return Promise.resolve(cached);
  let p = pending.get(src);
  if (!p) {
    p = (async () => {
      const token = tokenStore.get();
      const res = await fetch(src, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      blobCache.set(src, url);
      return url;
    })().finally(() => pending.delete(src));
    pending.set(src, p);
  }
  return p;
}

interface FoodImageProps { name: string; seed?: number; w?: number; className?: string; src?: string | null }

export function FoodImage({ name, seed = 0, w = 900, className = '', src }: FoodImageProps) {
  const protectedSrc = src && src.startsWith('/api/') ? src : null;
  const [blob, setBlob] = useState<string | null>(protectedSrc ? blobCache.get(protectedSrc) ?? null : null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!protectedSrc) { setBlob(null); return; }
    let alive = true;
    loadProtectedImage(protectedSrc)
      .then((u) => { if (alive) setBlob(u); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [protectedSrc]);

  const hue = (name.split('').reduce((a, c) => a + c.charCodeAt(0), 0) * 37) % 360;
  if (failed || (protectedSrc && !blob && failed)) {
    return (
      <div className={`food-img food-img--fallback ${className}`} style={{ background: `linear-gradient(135deg, hsl(${hue} 85% 62%), hsl(${(hue + 40) % 360} 80% 48%))` }}>
        <span>{name.slice(0, 1)}</span>
      </div>
    );
  }
  if (protectedSrc) {
    // Placeholder tone while the uploaded photo loads.
    return blob
      ? <img className={`food-img ${className}`} src={blob} alt="" onError={() => setFailed(true)} />
      : <div className={`food-img ${className}`} aria-hidden />;
  }
  const url = src && /^https:\/\//.test(src) ? src : imageFor(name, seed, w);
  return <img className={`food-img ${className}`} src={url} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

export function Rating({ value }: { value: number | null }) {
  if (value === null || value === undefined) return <span className="rating rating--none">New</span>;
  const v = Number(value);
  return (
    <span className={`rating ${v >= 4.4 ? 'rating--great' : v >= 3.8 ? 'rating--good' : 'rating--ok'}`}>
      <Star size={12} fill="currentColor" /> {v.toFixed(1)}
    </span>
  );
}

export function RestaurantCard({ r, menuCount }: { r: Restaurant; menuCount?: number }) {
  return (
    <Link to={`/restaurants/${r.restaurantId}`} className="rcard">
      <div className="rcard__media">
        <FoodImage name={r.name} seed={r.restaurantId} src={r.imageUrl} />
        <Rating value={r.rating} />
      </div>
      <div className="rcard__body">
        <h3>{r.name}</h3>
        <p className="muted"><MapPin size={14} /> {r.location}</p>
        {menuCount !== undefined && <p className="rcard__meta">{menuCount} {menuCount === 1 ? 'dish' : 'dishes'} on the menu</p>}
      </div>
    </Link>
  );
}
