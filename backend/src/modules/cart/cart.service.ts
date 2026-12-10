// src/modules/cart/cart.service.ts
//
// The cart of a signed-in customer, kept on the server so it is the same on
// every device. Every function takes the logged-in user's ID, so a customer
// only ever reads or changes their own cart.
//
// A cart line keeps the product, pack size and quantity only. Name, photo,
// price and stock are read from the catalogue every time, so the cart always
// shows what checkout will charge — and checkout prices the order again from
// the database anyway (order.service.ts). Plain rules are in cart.rules.ts.
import mongoose, { HydratedDocument, Types } from "mongoose";
import { Cart, ICart } from "../../database/models/Cart";
import { Product } from "../../database/models/Product";
import { ProductVariant } from "../../database/models/ProductVariant";
import { ProductImage } from "../../database/models/ProductImage";
import { Order } from "../../database/models/Order";
import { OrderItem } from "../../database/models/OrderItem";
import { AppError } from "../../utils/AppError";
import { logger } from "../../utils/logger";
import { DEFAULT_GST_PCT } from "../orders/order.rules";
import {
  LineStatus,
  MAX_LINES,
  Sellable,
  Unavailable,
  capQty,
  cartTotals,
  checkLine,
  discountPercent,
  lineKey,
  mergeRepeats,
  priceChange,
  unavailableMessage,
} from "./cart.rules";
import { CartItemInput, MergeCartInput } from "./cart.schema";

const MAX_SAVE_ATTEMPTS = 3;

type CartDoc = HydratedDocument<ICart>;
type ItemRef = { productId: string; variantId: string | null };
type Wanted  = ItemRef & { qty: number; seenPrice?: number };

/** A stored cart line, from a saved cart or a lean read. */
type StoredLine = { _id: unknown; productId: unknown; variantId?: unknown; qty: number; addedPrice?: number; addedAt?: Date };

function refOf(item: { productId: unknown; variantId?: unknown }): ItemRef {
  return { productId: String(item.productId), variantId: item.variantId ? String(item.variantId) : null };
}

function findLine(cart: CartDoc, ref: ItemRef) {
  const key = lineKey(ref.productId, ref.variantId);
  return cart.items.find((line) => lineKey(String(line.productId), line.variantId ? String(line.variantId) : null) === key);
}

// ── The catalogue, as the cart sees it ────────────────────────────────────────

interface ItemInfo {
  name:         string; // with the pack size, for messages: "Desi Ghee (1 kg)"
  productName:  string;
  slug:         string;
  brand:        string | null;
  variantLabel: string | null;
  imageUrl:     string | null;
  price:        number;
  mrp:          number;
  gstPct:       number;
}

type Described = { sellable: Sellable; info: ItemInfo | null };

const NOT_SOLD: Sellable = { exists: false, forSale: false, needsSize: false, stock: 0 };

/**
 * Read the products, pack sizes and photos behind a set of cart items (three
 * queries however many items) and return a lookup for one item.
 */
async function loadCatalog(refs: ItemRef[]): Promise<(ref: ItemRef) => Described> {
  const productIds = [...new Set(refs.map((r) => r.productId))];
  if (productIds.length === 0) return () => ({ sellable: NOT_SOLD, info: null });

  const [products, variants, images] = await Promise.all([
    Product.find({ _id: { $in: productIds } }).populate("brandId", "name").lean(),
    ProductVariant.find({ productId: { $in: productIds } }).lean(),
    ProductImage.find({ productId: { $in: productIds } }).sort({ sortOrder: 1 }).lean(),
  ]);

  const productById = new Map(products.map((p) => [String(p._id), p]));

  return (ref) => {
    const product = productById.get(ref.productId);
    if (!product) return { sellable: NOT_SOLD, info: null };

    const id        = String(product._id);
    const sizes     = variants.filter((v) => String(v.productId) === id);
    const photos    = images.filter((i) => String(i.productId) === id);
    const mainPhoto = (photos.find((i) => i.isPrimary) || photos[0])?.url || null;
    const brand     = (product.brandId as unknown as { name?: string } | null)?.name || null;
    const forSale   = product.status === "active";
    const base = {
      productName: product.name,
      slug:        product.slug,
      brand,
      gstPct:      product.gstPct ?? DEFAULT_GST_PCT,
    };

    if (ref.variantId) {
      const variant = sizes.find((v) => String(v._id) === ref.variantId);
      if (!variant) {
        // The pack size was removed from the product. The name and photo are
        // still shown so the customer knows which line it is; no price.
        return {
          sellable: NOT_SOLD,
          info: { ...base, name: product.name, variantLabel: null, imageUrl: mainPhoto, price: 0, mrp: 0 },
        };
      }
      return {
        sellable: { exists: true, forSale: forSale && variant.isActive, needsSize: false, stock: variant.stock },
        info: {
          ...base,
          name:         `${product.name} (${variant.label})`,
          variantLabel: variant.label,
          imageUrl:     variant.imageUrl || mainPhoto,
          price:        variant.price,
          mrp:          variant.mrp,
        },
      };
    }

    return {
      sellable: { exists: true, forSale, needsSize: sizes.some((v) => v.isActive), stock: product.stock },
      info: { ...base, name: product.name, variantLabel: null, imageUrl: mainPhoto, price: product.price, mrp: product.mrp },
    };
  };
}

// ── What the storefront receives ──────────────────────────────────────────────

/** The cart as the storefront shows it: every line with live details and status, plus totals. */
async function viewCart(cart: { items: StoredLine[]; updatedAt?: Date } | null) {
  const stored   = cart?.items ?? [];
  const describe = await loadCatalog(stored.map(refOf));

  const items = stored.map((line) => {
    const ref = refOf(line);
    const { sellable, info } = describe(ref);
    // A line saved before the per-item limit was lowered may hold more; it is
    // shown (and bought) at the limit, and saved that way on the next change.
    const qty    = capQty(line.qty);
    const check  = checkLine(sellable, qty);
    const status: LineStatus = check.ok ? "ok" : check.reason;
    const priced = Boolean(info) && status !== "not_found";

    return {
      id:           String(line._id),
      productId:    ref.productId,
      variantId:    ref.variantId,
      qty,
      status,
      message:      check.ok ? null : unavailableMessage(check.reason, info?.name ?? "This product", check.available),
      available:    check.ok ? qty : check.available, // the most that can be bought right now
      name:         info?.productName ?? null,
      variantLabel: info?.variantLabel ?? null,
      brand:        info?.brand ?? null,
      slug:         info?.slug ?? null,
      imageUrl:     info?.imageUrl ?? null,
      price:        priced ? info!.price : null,
      mrp:          priced ? info!.mrp : null,
      discountPct:  priced ? discountPercent(info!.mrp, info!.price) : 0,
      gstPct:       info?.gstPct ?? DEFAULT_GST_PCT,
      stock:        sellable.stock,
      lineTotal:    priced ? info!.price * qty : 0,
      priceChanged: priced ? priceChange(line.addedPrice, info!.price) : null,
      addedAt:      line.addedAt ?? null,
    };
  });

  return {
    items,
    summary: cartTotals(
      items.map((l) => ({ price: l.price ?? 0, mrp: l.mrp ?? 0, qty: l.qty, gstPct: l.gstPct, status: l.status }))
    ),
    updatedAt: cart?.updatedAt ?? null,
  };
}

// ── Saving safely ─────────────────────────────────────────────────────────────

/**
 * Lines saved before the per-item limit was lowered (it was 50) are cut back
 * to the limit, so the cart model's own check (max 10) never refuses a save.
 */
function capStoredLines(cart: CartDoc): void {
  for (const line of cart.items) {
    if (line.qty > capQty(line.qty)) line.qty = capQty(line.qty);
  }
}

/**
 * Load the customer's cart (or start one), apply `change` and save. If the
 * same cart was saved elsewhere meanwhile (another tab), the save is refused
 * on the out-of-date copy and the change is made again on a fresh one.
 * `change` may throw an AppError to refuse; then nothing is saved.
 */
async function changeCart<T>(userId: string, change: (cart: CartDoc) => T, create: boolean): Promise<{ cart: CartDoc; result: T } | null> {
  for (let attempt = 1; ; attempt++) {
    let cart = await Cart.findOne({ userId });
    if (!cart) {
      if (!create) return null;
      cart = new Cart({ userId, items: [] });
    }

    capStoredLines(cart);
    const result = change(cart);
    try {
      await cart.save();
      return { cart, result };
    } catch (err) {
      const raced = err instanceof mongoose.Error.VersionError || (err as { code?: number })?.code === 11000;
      if (!raced || attempt >= MAX_SAVE_ATTEMPTS) throw err;
    }
  }
}

// ── Adding ────────────────────────────────────────────────────────────────────

type AddOutcome =
  | { ok: true; name: string; qty: number; added: number; priceChanged: { from: number; to: number } | null }
  | { ok: false; name: string | null; reason: Unavailable; message: string; canAdd: number };

/**
 * Put `item` in `cart` (in memory) or say why not. "merge" is for moving a
 * guest cart in at sign-in: it is automatic, so it takes as many as fit
 * instead of refusing.
 */
function applyAdd(cart: CartDoc, describe: (ref: ItemRef) => Described, item: Wanted, mode: "add" | "merge"): AddOutcome {
  const { sellable, info } = describe(item);
  const name   = info?.name ?? "This product";
  const line   = findLine(cart, item);
  const inCart = line?.qty ?? 0;

  if (!line && cart.items.length >= MAX_LINES) {
    return { ok: false, name: info?.name ?? null, reason: "cart_full", message: unavailableMessage("cart_full", name), canAdd: 0 };
  }

  let qty   = inCart + item.qty;
  let check = checkLine(sellable, qty);
  const partial = !check.ok && (check.reason === "not_enough_stock" || check.reason === "qty_limit");
  if (mode === "merge" && partial && !check.ok && check.available > inCart) {
    qty   = check.available;
    check = { ok: true };
  }

  if (!check.ok) {
    return {
      ok:      false,
      name:    info?.name ?? null,
      reason:  check.reason,
      message: unavailableMessage(check.reason, name, check.available, inCart),
      canAdd:  Math.max(0, check.available - inCart),
    };
  }

  const price = info!.price;
  if (line) {
    line.qty        = qty;
    line.addedPrice = price;
  } else {
    cart.items.push({
      productId:  new Types.ObjectId(item.productId),
      variantId:  item.variantId ? new Types.ObjectId(item.variantId) : null,
      qty,
      addedPrice: price,
      addedAt:    new Date(),
    });
  }

  return { ok: true, name, qty, added: qty - inCart, priceChanged: priceChange(item.seenPrice, price) };
}

const statusFor = (reason: Unavailable) => (reason === "not_found" ? 404 : 400);

const fieldFor = (reason: Unavailable) =>
  reason === "not_found" || reason === "not_for_sale" ? "productId" : reason === "choose_size" ? "variantId" : "qty";

/** One line of the answer to "add selected" / "add all" / merge. */
function toResult(item: Wanted, outcome: AddOutcome) {
  const base = { productId: item.productId, variantId: item.variantId, requestedQty: item.qty, name: outcome.name };
  return outcome.ok
    ? { ...base, status: "added" as const, addedQty: outcome.added, qtyInCart: outcome.qty, priceChanged: outcome.priceChanged }
    : { ...base, status: "not_added" as const, reason: outcome.reason, message: outcome.message, canAdd: outcome.canAdd };
}

function wantedFrom(items: Array<{ productId: string; variantId?: string | null; qty: number; seenPrice?: number }>): Wanted[] {
  return mergeRepeats(items.map((i) => ({ ...i, variantId: i.variantId || null })));
}

// ── Exported ──────────────────────────────────────────────────────────────────

/** GET /cart */
export async function getCart(userId: string) {
  return viewCart(await Cart.findOne({ userId }).lean());
}

/** POST /cart/items — add one product (or more of it); refused with a clear reason if it can't be. */
export async function addItem(userId: string, input: CartItemInput) {
  const [item]   = wantedFrom([input]);
  const describe = await loadCatalog([item]);

  const saved = await changeCart(
    userId,
    (cart) => {
      const outcome = applyAdd(cart, describe, item, "add");
      if (!outcome.ok) {
        throw new AppError(outcome.message, statusFor(outcome.reason), [{ field: fieldFor(outcome.reason), message: outcome.message }]);
      }
      return outcome;
    },
    true
  );

  return { cart: await viewCart(saved!.cart), item: toResult(item, saved!.result) };
}

/**
 * POST /cart/items/bulk — "add selected" / "add all". Each item is added or
 * refused on its own (with the reason), and everything that fits is saved
 * together.
 */
export async function addItems(userId: string, input: CartItemInput[]) {
  const wanted   = wantedFrom(input);
  const describe = await loadCatalog(wanted);

  const saved   = await changeCart(userId, (cart) => wanted.map((item) => applyAdd(cart, describe, item, "add")), true);
  const results = wanted.map((item, i) => toResult(item, saved!.result[i]));

  return {
    cart:     await viewCart(saved!.cart),
    results,
    added:    results.filter((r) => r.status === "added").length,
    notAdded: results.filter((r) => r.status === "not_added").length,
  };
}

/** PATCH /cart/items/:id — set a line's quantity (checked against stock). */
export async function updateItemQty(userId: string, lineId: string, qty: number) {
  const current = await Cart.findOne({ userId }).lean();
  const stored  = current?.items.find((line) => String(line._id) === lineId);
  if (!stored) throw new AppError("This item is not in your cart", 404);

  const ref      = refOf(stored);
  const describe = await loadCatalog([ref]);

  const saved = await changeCart(
    userId,
    (cart) => {
      const line = cart.items.id(lineId);
      if (!line) throw new AppError("This item is not in your cart", 404);

      const { sellable, info } = describe(ref);
      const check = checkLine(sellable, qty);
      if (!check.ok) {
        const message = unavailableMessage(check.reason, info?.name ?? "This product", check.available);
        throw new AppError(message, statusFor(check.reason), [{ field: "qty", message }]);
      }
      line.qty = qty;
    },
    false
  );
  if (!saved) throw new AppError("This item is not in your cart", 404);

  return viewCart(saved.cart);
}

/** DELETE /cart/items/:id */
export async function removeItem(userId: string, lineId: string) {
  const saved = await changeCart(
    userId,
    (cart) => {
      if (!cart.items.id(lineId)) throw new AppError("This item is not in your cart", 404);
      cart.items.pull({ _id: lineId });
    },
    false
  );
  if (!saved) throw new AppError("This item is not in your cart", 404);

  return viewCart(saved.cart);
}

/** DELETE /cart — empty it. The version goes up too, so an older copy saved later can't bring items back. */
export async function clearCart(userId: string) {
  await Cart.updateOne({ userId }, { $set: { items: [] }, $inc: { __v: 1 } });
  return viewCart({ items: [] });
}

/**
 * POST /cart/merge — a guest's browser cart, moved into their account when
 * they sign in. Takes what fits (up to the stock and the per-item limit)
 * and reports what it couldn't take; it never refuses the whole request.
 */
export async function mergeGuestCart(userId: string, input: MergeCartInput) {
  if (input.items.length === 0) return { cart: await getCart(userId), results: [], added: 0, notAdded: 0 };

  const wanted   = wantedFrom(input.items);
  const describe = await loadCatalog(wanted);

  const saved   = await changeCart(userId, (cart) => wanted.map((item) => applyAdd(cart, describe, item, "merge")), true);
  const results = wanted.map((item, i) => toResult(item, saved!.result[i]));

  return {
    cart:     await viewCart(saved!.cart),
    results,
    added:    results.filter((r) => r.status === "added").length,
    notAdded: results.filter((r) => r.status === "not_added").length,
  };
}

/**
 * Take an order's items out of its customer's cart — once a cash-on-delivery
 * order is placed, or an online order is paid. Runs in the background: a
 * failure is logged and never affects the order or the payment.
 */
export function removeOrderedItemsInBackground(orderDbId: Types.ObjectId | string): void {
  removeOrderedItems(orderDbId).catch((err) =>
    logger.warn(`Cart not updated after order ${String(orderDbId)}: ${(err as Error).message}`)
  );
}

async function removeOrderedItems(orderDbId: Types.ObjectId | string) {
  const order = await Order.findById(orderDbId).select("userId").lean();
  if (!order) return;

  const ordered = await OrderItem.find({ orderId: orderDbId }).select("productId variantId qty").lean();
  if (ordered.length === 0) return;

  await changeCart(
    String(order.userId),
    (cart) => {
      for (const item of ordered) {
        const line = findLine(cart, refOf(item));
        if (!line) continue;
        if (line.qty > item.qty) line.qty -= item.qty;
        else cart.items.pull({ _id: line._id });
      }
    },
    false
  );
}