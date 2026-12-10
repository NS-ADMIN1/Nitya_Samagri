// src/modules/cart/cart.rules.ts
//
// The plain rules of the cart — no database, no network — so they are easy
// to read and to test: how much one cart may hold, whether a product or pack
// size can go in it right now, and the totals the cart page shows.
//
// Prices are never taken from a request. A price the customer saw (for
// example on the list scanner) is only compared with the current one, to
// tell them it has changed.
import { orderTotals, PricedLine } from "../orders/order.rules";

// Shop rules: a customer may buy up to 10 of one item (one product in one
// pack size) in a single order, and a cart holds up to 50 different items.
// Orders are checked against the same two numbers (orders/order.schema.ts).
// The storefront (apps/web/lib/cartStore.ts) and the list scanner
// (cart_scanner/src/normalize.py) keep copies — change them together.
export const MAX_QTY_PER_LINE = 10; // of one product + pack size
export const MAX_LINES        = 50; // different products + pack sizes in one cart
export const MAX_BULK_ITEMS   = 40; // items in one "add selected" / "add all" request

/** A quantity cut down to the most one cart line (and one order line) may hold. */
export function capQty(qty: number): number {
  return Math.min(qty, MAX_QTY_PER_LINE);
}

/** Why a product or pack size cannot be in the cart (or bought) right now. */
export type Unavailable =
  | "not_found"        // no such product, or the pack size isn't this product's
  | "not_for_sale"     // product is a draft or archived, or the pack size is switched off
  | "choose_size"      // the product has pack sizes and none was chosen
  | "out_of_stock"
  | "not_enough_stock" // some left, but fewer than wanted
  | "qty_limit"        // more than MAX_QTY_PER_LINE of one item
  | "cart_full";       // more than MAX_LINES different items

export type LineStatus = "ok" | Unavailable;

/** What the cart needs to know about one product + pack size, read from the catalogue. */
export interface Sellable {
  exists:    boolean;
  forSale:   boolean;
  needsSize: boolean;
  stock:     number;
}

export type LineCheck = { ok: true } | { ok: false; reason: Unavailable; available: number };

/**
 * Can the cart hold `qty` of this item? `qty` is the line's total after the
 * change, not the amount being added. `available` says how many could be
 * held instead (0 when none).
 */
export function checkLine(item: Sellable, qty: number): LineCheck {
  if (!item.exists)   return { ok: false, reason: "not_found", available: 0 };
  if (!item.forSale)  return { ok: false, reason: "not_for_sale", available: 0 };
  if (item.needsSize) return { ok: false, reason: "choose_size", available: 0 };
  if (item.stock <= 0) return { ok: false, reason: "out_of_stock", available: 0 };
  if (qty > MAX_QTY_PER_LINE) {
    return { ok: false, reason: "qty_limit", available: Math.min(MAX_QTY_PER_LINE, item.stock) };
  }
  if (qty > item.stock) return { ok: false, reason: "not_enough_stock", available: item.stock };
  return { ok: true };
}

/** The status a cart line shows: "ok", or why it can't be bought as it stands. */
export function lineStatus(item: Sellable, qty: number): LineStatus {
  const check = checkLine(item, qty);
  return check.ok ? "ok" : check.reason;
}

/** The message a customer sees for an item that can't go in the cart. */
export function unavailableMessage(reason: Unavailable, name: string, available = 0, inCart = 0): string {
  switch (reason) {
    case "not_found":    return "This product is no longer sold.";
    case "not_for_sale": return `${name} is not available right now.`;
    case "choose_size":  return `Please choose a pack size for ${name}.`;
    case "out_of_stock": return `${name} is out of stock.`;
    case "qty_limit":    return `You can have up to ${MAX_QTY_PER_LINE} of one item in your order.`;
    case "cart_full":    return `Your cart can hold up to ${MAX_LINES} different items.`;
    case "not_enough_stock":
      return inCart > 0
        ? `Only ${available} of ${name} left in stock, and you already have ${inCart} in your cart.`
        : `Only ${available} of ${name} left in stock.`;
  }
}

/** One key per product + pack size, so the same item is never two cart lines. */
export function lineKey(productId: string, variantId?: string | null): string {
  return `${productId}:${variantId || ""}`;
}

/** Join repeats in one request (same product + pack size), adding their quantities. */
export function mergeRepeats<T extends { productId: string; variantId?: string | null; qty: number }>(items: T[]): T[] {
  const merged = new Map<string, T>();
  for (const item of items) {
    const key = lineKey(item.productId, item.variantId);
    const seen = merged.get(key);
    merged.set(key, seen ? { ...seen, qty: seen.qty + item.qty } : { ...item });
  }
  return [...merged.values()];
}

/**
 * The price moved since the customer saw it? `null` when it didn't, or when
 * there is nothing to compare with. The current price is always the one used.
 */
export function priceChange(seen: number | null | undefined, current: number): { from: number; to: number } | null {
  if (seen === null || seen === undefined) return null;
  return Math.round(seen * 100) === Math.round(current * 100) ? null : { from: seen, to: current };
}

/** % off the MRP, rounded; 0 when there is no discount. */
export function discountPercent(mrp: number, price: number): number {
  if (!(mrp > 0) || !(price >= 0) || price >= mrp) return 0;
  return Math.round(((mrp - price) / mrp) * 100);
}

export interface CartTotalsLine extends PricedLine {
  mrp:    number;
  status: LineStatus;
}

/**
 * The cart page's totals. Only lines that can be bought right now count, and
 * they are worked out exactly as checkout does (before any coupon), so the
 * cart never shows a different amount from the one charged.
 */
export function cartTotals(lines: CartTotalsLine[]) {
  const buyable  = lines.filter((l) => l.status === "ok");
  // Nothing to buy means nothing to pay — not the shipping fee on its own.
  const totals   = buyable.length > 0
    ? orderTotals(buyable)
    : { subtotal: 0, gst: 0, shipping: 0, discount: 0, total: 0 };
  const mrpTotal = buyable.reduce((sum, l) => sum + Math.max(l.mrp, l.price) * l.qty, 0);

  return {
    ...totals,
    itemCount: buyable.reduce((sum, l) => sum + l.qty, 0),
    lineCount: buyable.length,
    savings:   Math.max(0, Math.round(mrpTotal) - totals.subtotal),
    hasIssues: buyable.length !== lines.length,
  };
}