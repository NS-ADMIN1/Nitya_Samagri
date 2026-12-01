// apps/web/lib/cartApi.ts
//
// The signed-in customer's cart on the backend (backend/src/modules/cart).
// The server keeps only product, pack size and quantity; every answer comes
// back with live names, photos, prices and stock, plus a status per line
// ("ok", or why it can't be bought right now). Prices are never sent from
// here — `seenPrice` is only compared by the server, to say a price changed.
//
// lib/cartStore.ts is the only caller; pages use the store.

import { apiFetch } from "./auth";

export type LineStatus =
  | "ok"
  | "not_found"
  | "not_for_sale"
  | "choose_size"
  | "out_of_stock"
  | "not_enough_stock"
  | "qty_limit"
  | "cart_full";

export type PriceChange = { from: number; to: number } | null;

export type ServerCartLine = {
  id: string;
  productId: string;
  variantId: string | null;
  qty: number;
  status: LineStatus;
  message: string | null;
  available: number;
  name: string | null;
  variantLabel: string | null;
  brand: string | null;
  slug: string | null;
  imageUrl: string | null;
  price: number | null;
  mrp: number | null;
  discountPct: number;
  gstPct: number;
  stock: number;
  lineTotal: number;
  priceChanged: PriceChange;
  addedAt: string | null;
};

export type ServerCartSummary = {
  subtotal: number;
  gst: number;
  shipping: number;
  discount: number;
  total: number;
  itemCount: number;
  lineCount: number;
  savings: number;
  hasIssues: boolean;
};

export type ServerCart = {
  items: ServerCartLine[];
  summary: ServerCartSummary;
  updatedAt: string | null;
};

/** One line of the answer to "add selected" / "add all" / merge. */
export type AddResult = {
  productId: string;
  variantId: string | null;
  requestedQty: number;
  name: string | null;
  status: "added" | "not_added";
  addedQty?: number;
  qtyInCart?: number;
  priceChanged?: PriceChange;
  reason?: LineStatus;
  message?: string;
  canAdd?: number;
};

export type CartItemInput = {
  productId: string;
  variantId?: string | null;
  qty: number;
  seenPrice?: number;
};

export type Result<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

async function call<T>(path: string, init: RequestInit = {}): Promise<Result<T>> {
  try {
    const res = await apiFetch<{ data?: T }>(path, init);
    if (!res.ok || !res.body?.success || res.body.data === undefined) {
      return { ok: false, status: res.status, message: res.body?.message || "Something went wrong. Please try again." };
    }
    return { ok: true, data: res.body.data };
  } catch {
    return { ok: false, status: 0, message: "We couldn't reach the shop. Please check your connection and try again." };
  }
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

export const getServerCart = () => call<{ cart: ServerCart }>("/cart");

export const addServerItem = (item: CartItemInput) =>
  call<{ cart: ServerCart; item: AddResult }>("/cart/items", json("POST", item));

export const addServerItems = (items: CartItemInput[]) =>
  call<{ cart: ServerCart; results: AddResult[]; added: number; notAdded: number }>(
    "/cart/items/bulk",
    json("POST", { items })
  );

export const updateServerItem = (lineId: string, qty: number) =>
  call<{ cart: ServerCart }>(`/cart/items/${encodeURIComponent(lineId)}`, json("PATCH", { qty }));

export const removeServerItem = (lineId: string) =>
  call<{ cart: ServerCart }>(`/cart/items/${encodeURIComponent(lineId)}`, json("DELETE"));

export const clearServerCart = () => call<{ cart: ServerCart }>("/cart", json("DELETE"));

export const mergeIntoServerCart = (items: CartItemInput[]) =>
  call<{ cart: ServerCart; results: AddResult[]; added: number; notAdded: number }>(
    "/cart/merge",
    json("POST", { items })
  );
