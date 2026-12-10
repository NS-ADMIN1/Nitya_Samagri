// apps/web/lib/cartStore.ts
//
// The one shared cart every page uses: the header badge, product cards, the
// product page, cart/checkout and the list scanner.
//
//   • Signed in → the cart is the backend's (lib/cartApi.ts), the same on
//     every device. Every change goes to the server first, and the store then
//     shows the server's answer: live prices and stock, and a status per line
//     ("ok", or why it can't be bought right now, with a message).
//   • Guest → the cart is kept in this browser (localStorage), as before.
//   • At login, a guest cart is moved into the account (POST /cart/merge).
//
// Items keep the shape pages already read — productId / variantId plus
// display fields — because checkout sends `{ productId, variantId, qty }`
// to POST /api/v1/orders, which prices the order from the database again.

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { getStoredUser, isLoggedIn } from "./auth";
import * as api from "./cartApi";

// Shop limits — the same numbers as the backend (backend/src/modules/cart/
// cart.rules.ts), which is what really enforces them for signed-in customers
// and at checkout. Change them together.
export const MAX_QTY_PER_ITEM = 10; // of one product + pack size, in one order
export const MAX_CART_ITEMS = 50; // different products + pack sizes in one cart
export const QTY_LIMIT_MESSAGE = `You can have up to ${MAX_QTY_PER_ITEM} of one item in your order.`;
export const CART_FULL_MESSAGE = `Your cart can hold up to ${MAX_CART_ITEMS} different items.`;

export type CartItem = {
  productId: string;
  variantId?: string;
  name: string;
  variantLabel?: string;
  price: number;
  mrp: number;
  qty: number;
  icon?: string; // legacy: set by carts saved before the redesign, no longer read
  image?: string; // product photo URL, when the product has one
  category?: string;
  gstPct?: number;
  lineId?: string;
  brand?: string;
  slug?: string;
  status?: api.LineStatus;
  message?: string;
  available?: number;
  stock?: number;
  priceChanged?: api.PriceChange;
};

export type CartChange = { ok: true } | { ok: false; message: string };

export type BulkOutcome =
  | { ok: true; results: api.AddResult[]; added: number; notAdded: number }
  | { ok: false; message: string };

type CartState = {
  items: CartItem[]; // what every page shows
  guestItems: CartItem[]; // the browser cart — saved in localStorage, used when signed out
  source: "browser" | "server";
  summary: api.ServerCartSummary | null; // the server's totals, when signed in
  ready: boolean; // false until the signed-in cart has been loaded once
  busy: boolean;
  notice: string | null; // e.g. some items from before login couldn't be moved in
  syncedFor: string | null; // the signed-in user the server cart was loaded for

  addItem: (item: Omit<CartItem, "qty">, qty?: number) => Promise<CartChange>;
  addItems: (items: api.CartItemInput[]) => Promise<BulkOutcome>;
  removeItem: (productId: string, variantId?: string) => Promise<CartChange>;
  setQty: (productId: string, variantId: string | undefined, qty: number) => Promise<CartChange>;
  clear: () => Promise<void>;
  sync: (force?: boolean) => Promise<void>;
  dismissNotice: () => void;
};

export function cartKey(productId: string, variantId?: string | null) {
  return `${productId}:${variantId || ""}`;
}

/** Server lines → the item shape pages read. */
export function fromServer(cart: api.ServerCart): CartItem[] {
  return cart.items.map((line) => ({
    lineId: line.id,
    productId: line.productId,
    variantId: line.variantId || undefined,
    name: line.name || "Item no longer sold",
    variantLabel: line.variantLabel || undefined,
    price: line.price ?? 0,
    mrp: line.mrp ?? line.price ?? 0,
    qty: line.qty,
    image: line.imageUrl || undefined,
    gstPct: line.gstPct,
    brand: line.brand || undefined,
    slug: line.slug || undefined,
    status: line.status,
    message: line.message || undefined,
    available: line.available,
    stock: line.stock,
    priceChanged: line.priceChanged,
  }));
}

const toInput = (item: CartItem): api.CartItemInput => ({
  productId: item.productId,
  variantId: item.variantId || null,
  qty: Math.min(item.qty, MAX_QTY_PER_ITEM),
});

/** A browser cart saved before the limits existed may hold more than 10 of an item; cut it back. */
const capGuestItems = (items: CartItem[]): CartItem[] =>
  items.map((i) => (i.qty > MAX_QTY_PER_ITEM ? { ...i, qty: MAX_QTY_PER_ITEM } : i));

function signedInUser(): string | null {
  if (!isLoggedIn()) return null;
  return getStoredUser()?.id || "signed-in";
}

/** Add to the browser cart, or say why not — the same limits the server cart has. */
function addLocally(
  items: CartItem[],
  item: Omit<CartItem, "qty">,
  qty: number
): { ok: true; items: CartItem[] } | { ok: false; message: string } {
  const key = cartKey(item.productId, item.variantId);
  const existing = items.find((i) => cartKey(i.productId, i.variantId) === key);
  if (existing) {
    if (existing.qty + qty > MAX_QTY_PER_ITEM) return { ok: false, message: QTY_LIMIT_MESSAGE };
    return { ok: true, items: items.map((i) => (cartKey(i.productId, i.variantId) === key ? { ...i, qty: i.qty + qty } : i)) };
  }
  if (items.length >= MAX_CART_ITEMS) return { ok: false, message: CART_FULL_MESSAGE };
  if (qty > MAX_QTY_PER_ITEM) return { ok: false, message: QTY_LIMIT_MESSAGE };
  return { ok: true, items: [...items, { ...item, qty }] };
}

let syncing: Promise<void> | null = null;
let lastSyncedAt = 0;
const REFRESH_AFTER_MS = 60_000;

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => {
      /** Show the server's answer. */
      const showServer = (cart: api.ServerCart) =>
        set({ source: "server", items: fromServer(cart), summary: cart.summary, ready: true });

      const showBrowser = () =>
        set((s) => ({ source: "browser", items: s.guestItems, summary: null, syncedFor: null, ready: true }));

      const onServer = () => (get().source === "server" && isLoggedIn() ? true : false);

      const failed = async (res: { status: number; message: string }): Promise<CartChange> => {
        if (res.status === 401) await get().sync(true);
        return { ok: false, message: res.message };
      };

      const lineFor = (productId: string, variantId?: string | null) =>
        get().items.find((i) => cartKey(i.productId, i.variantId) === cartKey(productId, variantId));

      return {
        items: [],
        guestItems: [],
        source: "browser",
        summary: null,
        ready: false,
        busy: false,
        notice: null,
        syncedFor: null,

        addItem: async (item, qty = 1) => {
          if (onServer()) {
            set({ busy: true });
            const res = await api.addServerItem({
              productId: item.productId,
              variantId: item.variantId || null,
              qty,
              seenPrice: item.price,
            });
            set({ busy: false });
            if (!res.ok) return failed(res);
            showServer(res.data.cart);
            return { ok: true };
          }
          const added = addLocally(get().guestItems, item, qty);
          if (!added.ok) return added;
          set((s) => ({ guestItems: added.items, items: s.source === "browser" ? added.items : s.items }));
          return { ok: true };
        },

        addItems: async (items) => {
          if (onServer()) {
            set({ busy: true });
            const res = await api.addServerItems(items);
            set({ busy: false });
            if (!res.ok) {
              await failed(res);
              return { ok: false, message: res.message };
            }
            showServer(res.data.cart);
            return { ok: true, results: res.data.results, added: res.data.added, notAdded: res.data.notAdded };
          }
          // Signed out: the scanner needs a login, so this is only a fallback.
          return { ok: false, message: "Please log in to add your list to the cart." };
        },

        removeItem: async (productId, variantId) => {
          if (onServer()) {
            const line = lineFor(productId, variantId);
            if (!line?.lineId) return { ok: true };
            set({ busy: true });
            const res = await api.removeServerItem(line.lineId);
            set({ busy: false });
            if (!res.ok) return failed(res);
            showServer(res.data.cart);
            return { ok: true };
          }
          const key = cartKey(productId, variantId);
          set((s) => {
            const guestItems = s.guestItems.filter((i) => cartKey(i.productId, i.variantId) !== key);
            return { guestItems, items: s.source === "browser" ? guestItems : s.items };
          });
          return { ok: true };
        },

        setQty: async (productId, variantId, qty) => {
          if (qty <= 0) return get().removeItem(productId, variantId);
          if (qty > MAX_QTY_PER_ITEM) return { ok: false, message: QTY_LIMIT_MESSAGE };
          if (onServer()) {
            const line = lineFor(productId, variantId);
            if (!line?.lineId) return { ok: false, message: "This item is no longer in your cart." };
            set({ busy: true });
            const res = await api.updateServerItem(line.lineId, qty);
            set({ busy: false });
            if (!res.ok) return failed(res);
            showServer(res.data.cart);
            return { ok: true };
          }
          const key = cartKey(productId, variantId);
          set((s) => {
            const guestItems = s.guestItems.map((i) => (cartKey(i.productId, i.variantId) === key ? { ...i, qty } : i));
            return { guestItems, items: s.source === "browser" ? guestItems : s.items };
          });
          return { ok: true };
        },

        clear: async () => {
          if (onServer()) {
            set({ items: [], summary: null });
            const res = await api.clearServerCart();
            if (res.ok) showServer(res.data.cart);
            return;
          }
          set((s) => ({ guestItems: [], items: s.source === "browser" ? [] : s.items }));
        },

        sync: (force = false) => {
          const userId = signedInUser();
          if (!userId) {
            if (get().source === "server" || !get().ready) showBrowser();
            return Promise.resolve();
          }
          if (!force && get().source === "server" && get().syncedFor === userId) return Promise.resolve();
          if (syncing) return syncing;

          syncing = (async () => {
            const guest = get().guestItems;
            // The server takes up to MAX_CART_ITEMS lines in one merge; a browser
            // cart saved before that limit may hold more, and the rest can't fit.
            const sent = guest.slice(0, MAX_CART_ITEMS);
            const res = sent.length ? await api.mergeIntoServerCart(sent.map(toInput)) : await api.getServerCart();
            lastSyncedAt = Date.now();

            if (res.ok) {
              const notAdded = ((res.data as { notAdded?: number }).notAdded ?? 0) + (guest.length - sent.length);
              set({
                guestItems: [],
                syncedFor: userId,
                notice:
                  notAdded > 0
                    ? `${notAdded} item${notAdded === 1 ? "" : "s"} from before you logged in couldn't be added — out of stock, no longer sold, or over the cart limit.`
                    : get().notice,
              });
              showServer(res.data.cart);
            } else if (res.status === 401) {
              showBrowser(); // the login could not be renewed
            } else {
              // The shop couldn't be reached: keep what is shown and try again later.
              set((s) => ({ ready: true, items: s.source === "server" ? s.items : s.guestItems }));
            }
          })().finally(() => {
            syncing = null;
          });
          return syncing;
        },

        dismissNotice: () => set({ notice: null }),
      };
    },
    {
      name: "ns_cart",
      version: 1,
      // Only the guest cart is saved in the browser; the signed-in cart lives on the server.
      partialize: (s) => ({ guestItems: s.guestItems }),
      // Before version 1 the saved cart was `{ items }`.
      migrate: (saved, version) => {
        const old = (saved || {}) as { items?: CartItem[]; guestItems?: CartItem[] };
        return { guestItems: version < 1 ? old.items || [] : old.guestItems || [] };
      },
      merge: (saved, current) => {
        const guestItems = capGuestItems(((saved as Partial<CartState>)?.guestItems || []) as CartItem[]);
        return { ...current, guestItems, items: current.source === "browser" ? guestItems : current.items };
      },
    }
  )
);

export function useCartSync() {
  const pathname = usePathname();

  useEffect(() => {
    void useCartStore.getState().sync();
  }, [pathname]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastSyncedAt < REFRESH_AFTER_MS) return;
      void useCartStore.getState().sync(true);
    };
    // Logging in or out in another tab changes localStorage.
    const onStorage = (e: StorageEvent) => {
      if (e.key === "ns_access_token" || e.key === "ns_user") void useCartStore.getState().sync(true);
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
}