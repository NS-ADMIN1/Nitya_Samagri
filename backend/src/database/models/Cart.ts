// src/database/models/Cart.ts
//
// A signed-in customer's cart — one document per customer. A line keeps
// only what was chosen (product, pack size, quantity). Name, photo, price
// and stock are always read fresh from the catalogue (modules/cart), and an
// order is priced again from the database at checkout.
import { Schema, model, Document, Types } from "mongoose";
import { MAX_QTY_PER_LINE } from "../../modules/cart/cart.rules";

export interface ICartItem {
  _id:         Types.ObjectId;
  productId:   Types.ObjectId;
  variantId?:  Types.ObjectId | null;
  qty:         number;
  addedPrice?: number; // unit price when last added — only to tell the customer it has changed since
  addedAt:     Date;
}

export interface ICart extends Document {
  userId:    Types.ObjectId;
  items:     Types.DocumentArray<ICartItem>;
  createdAt: Date;
  updatedAt: Date;
}

const cartItemSchema = new Schema<ICartItem>({
  productId:  { type: Schema.Types.ObjectId, ref: "Product", required: true },
  variantId:  { type: Schema.Types.ObjectId, ref: "ProductVariant", default: null },
  qty:        { type: Number, required: true, min: 1, max: MAX_QTY_PER_LINE },
  addedPrice: { type: Number, min: 0 },
  addedAt:    { type: Date, default: Date.now },
});

const cartSchema = new Schema<ICart>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    items:  { type: [cartItemSchema], default: [] },
  },
  // Two changes to the same cart at once (two tabs) must not overwrite each
  // other: a save on an out-of-date copy fails and the service tries again.
  { timestamps: true, optimisticConcurrency: true }
);

export const Cart = model<ICart>("Cart", cartSchema);
