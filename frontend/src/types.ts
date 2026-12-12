export type Profile = {
  uid: string;
  email: string;
  displayName: string;
  role: "admin" | "operator";
  active: boolean;
};
export type Product = {
  id: string;
  code: string;
  name: string;
  description: string;
  category: string;
  priceCents: number;
  minStock: number;
  stock: number;
  active: boolean;
  isLowStock: boolean;
};
export type Movement = {
  id: string;
  requestId: string;
  productId: string;
  productCode: string;
  productName: string;
  type: "IN" | "OUT";
  quantity: number;
  note: string;
  stockBefore: number;
  stockAfter: number;
  actorName: string;
  occurredAt: string;
};
export type Page<T> = { items: T[]; nextCursor: string | null };
export type MovementInput = {
  productId: string;
  type: "IN" | "OUT";
  quantity: number;
  note: string;
};
export type MovementResult = {
  requestId: string;
  outcome: "confirmed" | "rejected";
  stockBefore?: number;
  stockAfter?: number;
  occurredAt: string;
  error?: { code: string; message: string };
};
