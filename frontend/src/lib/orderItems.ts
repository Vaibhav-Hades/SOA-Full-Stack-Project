// The Order Service stores userId, restaurantId, totalAmount and status only - no line items.
// To show "what was in this order" we keep the cart snapshot on this device, keyed by the real orderId.
import type { CartLine } from '../types';

const KEY = 'thaali.orderItems';

type Store = Record<string, { lines: CartLine[]; placedAt: string; restaurantName: string }>;

function read(): Store {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') as Store; } catch { return {}; }
}

export const orderItems = {
  save(orderId: number, lines: CartLine[], restaurantName: string) {
    const s = read();
    s[String(orderId)] = { lines, placedAt: new Date().toISOString(), restaurantName };
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
  },
  get(orderId: number) {
    return read()[String(orderId)] ?? null;
  },
};
