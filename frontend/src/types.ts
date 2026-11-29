// Shapes exactly as returned by the existing Spring Boot services (see README "API reference").

/** auth-service User entity (password is write-only). */
export interface User {
  id: number;
  username: string;
  email: string;
  fullName: string;
}

export interface RegisterRequest {
  username: string;
  password: string;
  email: string;
  fullName: string;
}

/** restaurant-service Restaurant entity. */
export interface Restaurant {
  restaurantId: number;
  name: string;
  location: string;
  rating: number | null;
  /** uploaded photo path (served by Restaurant Service), if any */
  imageUrl?: string | null;
}

/** restaurant-service MenuItem entity. */
export interface MenuItem {
  menuItemId: number;
  restaurantId: number;
  name: string;
  description: string | null;
  price: number;
  available: boolean | null;
  imageUrl?: string | null;
}

/** order-service Order entity. The backend stores totals only, not line items. */
export interface Order {
  orderId: number;
  userId: number;
  restaurantId: number;
  totalAmount: number;
  orderStatus: string;
}

export type NewOrder = Omit<Order, 'orderId'>;

/** payment-service Payment entity. */
export interface Payment {
  paymentId: number;
  orderId: number;
  amount: number;
  status: string;
}

export type NewPayment = Omit<Payment, 'paymentId'>;

export interface CartLine {
  menuItemId: number;
  restaurantId: number;
  restaurantName: string;
  name: string;
  price: number;
  qty: number;
}
