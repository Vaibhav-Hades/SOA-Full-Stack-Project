import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CartLine, MenuItem, Restaurant } from '../types';
import { useAuth } from './AuthContext';

// Cart is per user and persisted in localStorage (the backend has no cart API).
// An order references exactly one restaurant, so the cart holds items from one restaurant at a time.
interface CartApi {
  lines: CartLine[];
  count: number;
  subtotal: number;
  restaurantId: number | null;
  restaurantName: string | null;
  qtyOf: (menuItemId: number) => number;
  /** Returns false if the item belongs to a different restaurant than the current cart. */
  add: (item: MenuItem, restaurant: Restaurant) => boolean;
  replaceWith: (item: MenuItem, restaurant: Restaurant) => void;
  setQty: (menuItemId: number, qty: number) => void;
  remove: (menuItemId: number) => void;
  clear: () => void;
}

const Ctx = createContext<CartApi | null>(null);
const keyFor = (userId: number | undefined) => `thaali.cart.${userId ?? 'guest'}`;

function load(key: string): CartLine[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(v) ? v.filter((l) => l && Number.isFinite(l.price) && l.qty > 0) : [];
  } catch { return []; }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const key = keyFor(user?.id);
  const [lines, setLines] = useState<CartLine[]>(() => load(key));

  useEffect(() => { setLines(load(key)); }, [key]);
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(lines)); } catch { /* ignore */ } }, [key, lines]);

  const toLine = (item: MenuItem, r: Restaurant): CartLine => ({
    menuItemId: item.menuItemId, restaurantId: r.restaurantId, restaurantName: r.name,
    name: item.name, price: Number(item.price), qty: 1,
  });

  const add = useCallback((item: MenuItem, r: Restaurant) => {
    let ok = true;
    setLines((cur) => {
      if (cur.length && cur[0].restaurantId !== r.restaurantId) { ok = false; return cur; }
      const found = cur.find((l) => l.menuItemId === item.menuItemId);
      if (found) return cur.map((l) => (l.menuItemId === item.menuItemId ? { ...l, qty: Math.min(l.qty + 1, 20) } : l));
      return [...cur, toLine(item, r)];
    });
    return ok;
  }, []);

  const replaceWith = useCallback((item: MenuItem, r: Restaurant) => setLines([toLine(item, r)]), []);
  const setQty = useCallback((id: number, qty: number) =>
    setLines((cur) => (qty <= 0 ? cur.filter((l) => l.menuItemId !== id) : cur.map((l) => (l.menuItemId === id ? { ...l, qty: Math.min(qty, 20) } : l)))), []);
  const remove = useCallback((id: number) => setLines((cur) => cur.filter((l) => l.menuItemId !== id)), []);
  const clear = useCallback(() => setLines([]), []);

  const value = useMemo<CartApi>(() => ({
    lines,
    count: lines.reduce((n, l) => n + l.qty, 0),
    subtotal: Math.round(lines.reduce((s, l) => s + l.price * l.qty, 0) * 100) / 100,
    restaurantId: lines[0]?.restaurantId ?? null,
    restaurantName: lines[0]?.restaurantName ?? null,
    qtyOf: (id) => lines.find((l) => l.menuItemId === id)?.qty ?? 0,
    add, replaceWith, setQty, remove, clear,
  }), [lines, add, replaceWith, setQty, remove, clear]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCart outside CartProvider');
  return c;
}
