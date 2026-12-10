// apps/web/lib/scannerFlow.js
//
// The plain rules of the list scanner's screens — no React, no network — so
// they are easy to follow and to test.
//
// A scanned list is an array of items. Each keeps what the scanner returned
// (the name read off the list and `match`: the real products, pack sizes,
// prices and stock from the backend) plus the customer's choices:
//
//   removed          taken off the list
//   keptAsReminder   a "not found" item kept on the list on purpose
//   sizeKey          the chosen pack size (a key from match.sizes)
//   sizeAuto         chosen automatically: it is the only size in stock
//   sizeSkipped      the customer skipped this item at the size question
//   optionKey        the chosen product + pack size ("productId:variantId")
//   brandAuto        chosen automatically: the only brand in stock in that size
//   qty              how many
//   selected         ticked on the final list
//   inCart           added to the cart (the cart said so)
//   cartMessage      why the cart didn't take it, when it didn't
//
// Only sizes and brands that exist in match are ever offered or chosen.

// Up to 10 of one item per order — the same as MAX_QTY_PER_ITEM in
// lib/cartStore.ts (kept as a plain number here so this file stays free of
// React and the store). Change them together.
export const MAX_QTY = 10;
export const ONE_SIZE = "standard"; // the size key of a product sold without pack sizes

export const optionKey = (productId, variantId) => `${productId}:${variantId || ""}`;

/** Is this item in the shop? */
export function isMatched(item) {
  return item.match?.status === "matched" && (item.match.products || []).length > 0;
}

export function activeItems(items) {
  return items.filter((i) => !i.removed);
}

export function sizesInStock(item) {
  return (item.match?.sizes || []).filter((s) => s.inStock);
}

/** How a pack size is shown: its label, or "Standard pack" for a product sold without sizes. */
export function sizeLabel(item, key) {
  const size = (item.match?.sizes || []).find((s) => s.key === key);
  if (size?.label) return size.label;
  return key === ONE_SIZE ? "Standard pack" : key;
}

/**
 * What the size question looks like for this item:
 *   "auto"   — exactly one size in stock: chosen for the customer
 *   "none"   — no size in stock: the customer skips or removes the item
 *   "choose" — the customer picks one
 */
export function sizeQuestion(item) {
  const inStock = sizesInStock(item);
  if (inStock.length === 0) return "none";
  if (inStock.length === 1) return "auto";
  return "choose";
}

/** The size written on the list, when we stock it in a size that is in stock. */
export function suggestedSize(item) {
  const key = item.match?.suggestedSize;
  return key && sizesInStock(item).some((s) => s.key === key) ? key : null;
}

/** Every product + pack size for one size, in stock first, then cheapest first. */
export function choicesForSize(item, sizeKey) {
  if (!sizeKey) return [];
  return (item.match?.products || [])
    .flatMap((product) =>
      product.options
        .filter((option) => option.sizeKey === sizeKey)
        .map((option) => ({ product, option, key: optionKey(product.productId, option.variantId) }))
    )
    .sort((a, b) => Number(b.option.inStock) - Number(a.option.inStock) || a.option.price - b.option.price);
}

export function chosenChoice(item) {
  if (!item.optionKey) return null;
  return choicesForSize(item, item.sizeKey).find((c) => c.key === item.optionKey) || null;
}

/** The one in-stock size, chosen automatically (when there is exactly one). */
export function withAutoSize(item) {
  if (item.sizeKey || item.sizeSkipped || !isMatched(item) || sizeQuestion(item) !== "auto") return item;
  return withAutoBrand({ ...item, sizeKey: sizesInStock(item)[0].key, sizeAuto: true });
}

/** The one in-stock brand for the chosen size, chosen automatically. */
export function withAutoBrand(item) {
  if (!item.sizeKey || item.optionKey) return item;
  const inStock = choicesForSize(item, item.sizeKey).filter((c) => c.option.inStock);
  return inStock.length === 1 ? { ...item, optionKey: inStock[0].key, brandAuto: true } : item;
}

/** A scanned item, ready for the screens. */
export function toListItem(scanned, extra = {}) {
  return withAutoSize({
    ...scanned,
    qty: Math.min(Math.max(1, scanned.qty || 1), MAX_QTY),
    removed: false,
    keptAsReminder: false,
    sizeKey: null,
    sizeAuto: false,
    sizeSkipped: false,
    optionKey: null,
    brandAuto: false,
    selected: true,
    inCart: false,
    cartMessage: null,
    ...extra,
  });
}

export function listFromScan(result) {
  return result.items.map((item) => toListItem(item));
}

/** Choose a size: the brand choice starts again (it depended on the size). */
export function chooseSize(item, sizeKey) {
  if (!sizesInStock(item).some((s) => s.key === sizeKey)) return item; // only sizes we stock, in stock
  if (item.sizeKey === sizeKey && !item.sizeSkipped) return item;
  return withAutoBrand({
    ...item,
    sizeKey,
    sizeAuto: false,
    sizeSkipped: false,
    optionKey: null,
    brandAuto: false,
    inCart: false,
    cartMessage: null,
  });
}

export function skipSize(item) {
  return { ...item, sizeKey: null, sizeAuto: false, sizeSkipped: true, optionKey: null, brandAuto: false };
}

export function chooseOption(item, key) {
  const choice = choicesForSize(item, item.sizeKey).find((c) => c.key === key);
  if (!choice || !choice.option.inStock) return item;
  return { ...item, optionKey: key, brandAuto: false, inCart: false, cartMessage: null };
}

export function setQty(item, qty) {
  return { ...item, qty: Math.min(Math.max(1, Math.round(qty) || 1), MAX_QTY) };
}

// ── Where the customer is ───────────────────────────────────────────────────

/** Items that get a size question, in list order. */
export function sizeQueue(items) {
  return activeItems(items).filter(isMatched);
}

export function sizeAnswered(item) {
  return Boolean(item.sizeKey) || item.sizeSkipped;
}

/** The first item still waiting for its size, or -1. */
export function firstOpenSize(items) {
  return sizeQueue(items).findIndex((i) => !sizeAnswered(i));
}

/**
 *   "picked"  — a brand in stock is chosen
 *   "todo"    — a size is chosen, a brand isn't yet
 *   "none"    — no brand has the chosen size in stock
 *   "skipped" — no size was chosen (skipped, or none in stock)
 */
export function brandState(item) {
  if (!item.sizeKey) return "skipped";
  const chosen = chosenChoice(item);
  if (chosen?.option.inStock) return "picked";
  return choicesForSize(item, item.sizeKey).some((c) => c.option.inStock) ? "todo" : "none";
}

export function progress(items) {
  const queue = sizeQueue(items);
  const withSize = queue.filter((i) => i.sizeKey);
  return {
    sizesTotal: queue.length,
    sizesDone: queue.filter(sizeAnswered).length,
    brandsTotal: withSize.length,
    brandsDone: withSize.filter((i) => brandState(i) === "picked").length,
  };
}

/** "Not found" items the customer hasn't dealt with yet (corrected, kept or removed). */
export function notFoundOpen(items) {
  return activeItems(items).filter((i) => !isMatched(i) && !i.keptAsReminder);
}

// ── The final list ──────────────────────────────────────────────────────────

/** Items that can go in the cart: a size and an in-stock product chosen. */
export function readyItems(items) {
  return activeItems(items).filter((i) => isMatched(i) && brandState(i) === "picked");
}

/** Everything else still on the list, with why it isn't ready. */
export function notReadyItems(items) {
  return activeItems(items)
    .filter((i) => !(isMatched(i) && brandState(i) === "picked"))
    .map((i) => {
      let reason = "Choose a brand";
      if (!isMatched(i)) reason = "Not found in our shop · kept as a reminder";
      else if (sizeQuestion(i) === "none") reason = "No size in stock right now";
      else if (i.sizeSkipped || !i.sizeKey) reason = "Skipped — no size chosen";
      else if (brandState(i) === "none") reason = `${sizeLabel(i, i.sizeKey)} is out of stock in every brand`;
      return { item: i, reason };
    });
}

export function itemTotal(item) {
  const chosen = chosenChoice(item);
  return chosen ? chosen.option.price * item.qty : 0;
}

/** Estimated total of what would be added: ready, ticked and not in the cart yet. */
export function estimate(items, { onlySelected = true } = {}) {
  return readyItems(items)
    .filter((i) => !i.inCart && (!onlySelected || i.selected))
    .reduce((sum, i) => sum + itemTotal(i), 0);
}

/** What to send to the cart. The price is only for comparing — the cart uses its own. */
export function cartInputs(items) {
  return items.map((item) => {
    const { product, option } = chosenChoice(item);
    return { productId: product.productId, variantId: option.variantId, qty: item.qty, seenPrice: option.price };
  });
}

/**
 * Mark which of `sent` the cart took (results from POST /cart/items/bulk),
 * leaving everything on the list either way.
 */
export function withCartResults(items, sent, results) {
  const byKey = new Map(results.map((r) => [optionKey(r.productId, r.variantId), r]));
  const sentIds = new Set(sent.map((i) => i.id));
  return items.map((item) => {
    if (!sentIds.has(item.id)) return item;
    const chosen = chosenChoice(item);
    const result = chosen && byKey.get(chosen.key);
    if (!result) return { ...item, cartMessage: "Not added — please try again." };
    return result.status === "added"
      ? { ...item, inCart: true, cartMessage: null, priceChanged: result.priceChanged || null }
      : { ...item, inCart: false, cartMessage: result.message || "Not added." };
  });
}