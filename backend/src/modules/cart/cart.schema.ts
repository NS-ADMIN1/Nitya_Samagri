// src/modules/cart/cart.schema.ts
//
// What the cart routes accept. Prices are never accepted: `seenPrice` (the
// price the customer was shown, e.g. on the list scanner) is only compared
// with the current one to say that it has changed.
import { z } from "zod";
import { objectId } from "../../utils/validators";
import { MAX_BULK_ITEMS, MAX_LINES, MAX_QTY_PER_LINE } from "./cart.rules";

const qty = z.number().int().min(1).max(MAX_QTY_PER_LINE);

/** One product (and pack size) to put in the cart. */
export const CartItemInputSchema = z.object({
  productId: objectId(),
  variantId: objectId().nullish(), // leave out (or null) for a product without pack sizes
  qty:       qty.default(1),
  seenPrice: z.number().min(0).max(10_000_000).optional(),
});

/** "Add selected" / "Add all" — each item is added or refused on its own. */
export const AddCartItemsSchema = z.object({
  items: z.array(CartItemInputSchema).min(1).max(MAX_BULK_ITEMS),
});

export const UpdateCartItemSchema = z.object({ qty });

/** A guest's browser cart, moved into their account when they sign in. */
export const MergeCartSchema = z.object({
  items: z.array(CartItemInputSchema.omit({ seenPrice: true })).max(MAX_LINES),
});

export type CartItemInput  = z.infer<typeof CartItemInputSchema>;
export type AddCartItemsInput = z.infer<typeof AddCartItemsSchema>;
export type MergeCartInput = z.infer<typeof MergeCartSchema>;
