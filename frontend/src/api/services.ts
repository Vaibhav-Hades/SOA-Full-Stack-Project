// One function per real backend endpoint (all through the API Gateway).
import { ApiError, request, requestRaw } from './http';
import { looksLikeJwt } from './tokenStore';
import type { MenuItem, NewOrder, NewPayment, Order, Payment, RegisterRequest, Restaurant, User } from '../types';

/** Writable fields. `imageUrl: ''` clears the photo; omitting it keeps the current one. */
export interface RestaurantInput { name: string; location: string; rating: number | null; imageUrl?: string }
export interface MenuItemInput { name: string; description: string; price: number; available: boolean; imageUrl?: string }

// ---------- Auth Service (/api/auth -> AUTH-SERVICE /auth) ----------
export const authApi = {
  /** POST /auth/register -> User */
  register: (body: RegisterRequest) =>
    request<User>('/auth/register', { method: 'POST', body, auth: false, silent401: true }).catch((e) => {
      // auth-service returns 403/500 for unique-constraint violations (no error body).
      if (e instanceof ApiError && (e.status === 403 || e.status === 500)) {
        throw new ApiError('BAD_REQUEST', 'That username or email is already registered.', e.status, 'Auth Service');
      }
      throw e;
    }),

  /** POST /auth/login -> raw JWT string */
  login: async (username: string, password: string): Promise<string> => {
    try {
      const token = await request<string>('/auth/login', { method: 'POST', body: { username, password }, auth: false, silent401: true });
      if (!looksLikeJwt(token)) throw new ApiError('SERVER', 'Auth Service returned an unexpected response.', 200, 'Auth Service');
      return token.trim();
    } catch (e) {
      // auth-service throws RuntimeException on bad credentials -> surfaces as 403/500.
      if (e instanceof ApiError && (e.status === 401 || e.status === 403 || e.status === 500)) {
        throw new ApiError('UNAUTHORIZED', 'Invalid username or password.', e.status, 'Auth Service');
      }
      throw e;
    }
  },

  /** GET /auth/me -> User (requires JWT) */
  me: (silent401 = false) => request<User>('/auth/me', { silent401 }),
};

// ---------- Restaurant Service ----------
export const restaurantApi = {
  list: () => request<Restaurant[]>('/restaurants'),
  get: async (id: number) => {
    const r = await request<Restaurant | null>(`/restaurants/${id}`);
    if (!r) throw new ApiError('NOT_FOUND', 'Restaurant not found.', 404, 'Restaurant Service');
    return r;
  },
  menu: (id: number) => request<MenuItem[]>(`/restaurants/${id}/menu`),
  create: (body: RestaurantInput) => request<Restaurant>('/restaurants', { method: 'POST', body }),
  update: (id: number, body: RestaurantInput) => request<Restaurant>(`/restaurants/${id}`, { method: 'PUT', body }),
  remove: (id: number) => request<null>(`/restaurants/${id}`, { method: 'DELETE' }),
};

export const menuApi = {
  add: (restaurantId: number, body: MenuItemInput) => request<MenuItem>(`/restaurants/${restaurantId}/menu`, { method: 'POST', body }),
  update: (restaurantId: number, itemId: number, body: MenuItemInput) =>
    request<MenuItem>(`/restaurants/${restaurantId}/menu/${itemId}`, { method: 'PUT', body }),
  /** PATCH .../availability - restaurants mark a dish in or out of stock */
  setAvailability: (restaurantId: number, itemId: number, available: boolean) =>
    request<MenuItem>(`/restaurants/${restaurantId}/menu/${itemId}/availability`, { method: 'PATCH', body: { available } }),
  remove: (restaurantId: number, itemId: number) => request<null>(`/restaurants/${restaurantId}/menu/${itemId}`, { method: 'DELETE' }),
};

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export const imageApi = {
  /** POST /restaurants/images (multipart) -> the stored image's path */
  upload: async (file: File): Promise<string> => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new ApiError('BAD_REQUEST', 'Choose a JPEG, PNG or WebP image.', 415, 'Restaurant Service');
    if (file.size > MAX_IMAGE_BYTES) throw new ApiError('BAD_REQUEST', 'That image is larger than 3 MB.', 413, 'Restaurant Service');
    const form = new FormData();
    form.append('file', file);
    try {
      return (await request<{ imageUrl: string }>('/restaurants/images', { method: 'POST', body: form })).imageUrl;
    } catch (e) {
      if (e instanceof ApiError && e.status === 415) throw new ApiError('BAD_REQUEST', 'The server rejected that file: only real JPEG, PNG or WebP images are accepted.', 415, e.service);
      if (e instanceof ApiError && e.status === 413) throw new ApiError('BAD_REQUEST', 'That image is larger than 3 MB.', 413, e.service);
      throw e;
    }
  },
};

// ---------- Order Service ----------
export const orderApi = {
  list: () => request<Order[]>('/orders'),
  get: async (id: number) => {
    const o = await request<Order | null>(`/orders/${id}`);
    if (!o) throw new ApiError('NOT_FOUND', `Order #${id} was not found.`, 404, 'Order Service');
    return o;
  },
  /** GET /orders/{id}/status -> "Order Status: PLACED" */
  status: async (id: number) => {
    const text = await request<string>(`/orders/${id}/status`);
    return String(text).replace(/^Order Status:\s*/i, '').trim();
  },
  create: (body: NewOrder) => request<Order>('/orders', { method: 'POST', body }),
  update: (id: number, body: NewOrder) => request<Order>(`/orders/${id}`, { method: 'PUT', body }),
  /** GET /orders/instance -> "Order Service instance running on port: 8092" */
  instance: (signal?: AbortSignal) => requestRaw<string>('/orders/instance', { signal }),
};

// ---------- Payment Service ----------
export const paymentApi = {
  list: () => request<Payment[]>('/payments'),
  create: (body: NewPayment) => request<Payment>('/payments', { method: 'POST', body }),
};
