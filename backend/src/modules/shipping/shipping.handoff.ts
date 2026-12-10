// src/modules/shipping/shipping.handoff.ts
//
// What Eshopbox is told about one of our orders: the request that hands it
// over, and the request that cancels it there.
//
// Used by shipping.service.ts (hand-off) and by the orders and payments
// modules (an order that is cancelled or fully refunded before it ships
// must be stopped at the warehouse too) — so it lives in its own file and
// imports none of them.
import { Types } from "mongoose";
import { IOrder, Order } from "../../database/models/Order";
import { OrderItem } from "../../database/models/OrderItem";
import { Product } from "../../database/models/Product";
import { ProductVariant } from "../../database/models/ProductVariant";
import { CreateEshopboxOrderParams, eshopboxService } from "../../integrations/eshopbox.service";
import { env } from "../../config/env";
import { AppError } from "../../utils/AppError";
import { alertTeam } from "../../notifications/order.notifications";
import { eshopboxAmounts } from "./shipping.rules";

interface OrderLine {
  lineNo:       number; // 1, 2, 3 … in the order the items were saved — the same every time
  sku:          string;
  name:         string;
  qty:          number;
  price:        number; // unit price before GST
  gstPct:       number;
  productUrl:   string;
  mrp?:         number;
  hsnCode?:     string;
  weightGrams?: number;
}

/**
 * An order's items with what the catalogue knows about each: the SKU of
 * the exact pack size bought, its weight, HSN code and MRP. Always in the
 * same order, so a cancellation names the same lines the hand-off did.
 */
async function orderLines(orderDbId: Types.ObjectId): Promise<OrderLine[]> {
  const items = await OrderItem.find({ orderId: orderDbId }).sort({ _id: 1 }).lean();

  const variantIds = items.map((i) => i.variantId).filter(Boolean);
  const [products, variants] = await Promise.all([
    Product.find({ _id: { $in: items.map((i) => i.productId) } }).select("slug hsnCode weight mrp").lean(),
    variantIds.length ? ProductVariant.find({ _id: { $in: variantIds } }).select("sku weight mrp").lean() : [],
  ]);
  const productById = new Map(products.map((p) => [String(p._id), p]));
  const variantById = new Map(variants.map((v) => [String(v._id), v]));

  return items.map((item, index) => {
    const product = productById.get(String(item.productId));
    const variant = item.variantId ? variantById.get(String(item.variantId)) : undefined;

    return {
      lineNo: index + 1,
      // A pack size (variant) has its own SKU in the warehouse.
      sku:    variant?.sku || item.sku,
      name:   item.productName,
      qty:    item.qty,
      price:  item.price,
      gstPct: item.gstPct,
      productUrl: product?.slug ? `${env.STORE_URL}/product/${product.slug}` : env.STORE_URL,
      mrp:     variant?.mrp ?? product?.mrp,
      hsnCode: product?.hsnCode,
      // Grams, as entered on the product (or its pack size) in the admin
      // panel. Left out when not entered — never a made-up number.
      weightGrams: variant?.weight || product?.weight || undefined,
    };
  });
}

/** Everything Eshopbox needs to pack and deliver an order, and how much to collect for it. */
export async function eshopboxOrderFor(
  order: IOrder,
  contact: { email: string; phone: string }
): Promise<CreateEshopboxOrderParams> {
  const lines = await orderLines(order._id as Types.ObjectId);
  const money = eshopboxAmounts(order, lines);

  return {
    orderId:   order.orderId,
    orderDate: order.createdAt,
    // The address is the copy saved on the order when it was placed, so it is
    // still right even if the customer has since edited or deleted the address.
    customer: {
      name:     order.address.name,
      email:    contact.email,
      phone:    contact.phone,
      address:  order.address.line1,
      address2: order.address.line2 || "",
      city:     order.address.city,
      state:    order.address.state,
      pincode:  order.address.pin,
      country:  "IN",
    },
    items: lines.map((line, i) => ({
      lineNo:        line.lineNo,
      sku:           line.sku,
      name:          line.name,
      quantity:      line.qty,
      unitPrice:     money.lines[i].unitPrice,
      discount:      money.lines[i].discount,
      lineTotal:     money.lines[i].lineTotal,
      productUrl:    line.productUrl,
      mrp:           line.mrp,
      taxPercentage: line.gstPct,
      hsnCode:       line.hsnCode,
      weightGrams:   line.weightGrams,
    })),
    paymentMethod:  order.paymentMethod === "cod" ? "COD" : "Prepaid",
    subtotal:       money.subtotal,
    shippingCharge: money.shippingCharge,
    orderTotal:     money.orderTotal,
    balanceDue:     money.balanceDue,
  };
}

/**
 * Ask Eshopbox to cancel an order. Returns true when Eshopbox was asked and
 * agreed, false when there was nothing to cancel there (never handed over,
 * or already cancelled there). Throws Eshopbox's own error when it refuses
 * or cannot be reached.
 */
export async function cancelAtEshopbox(order: IOrder, reason: string): Promise<boolean> {
  if (!order.handedOffAt || order.eshopboxCancelledAt) return false;

  const lines = await orderLines(order._id as Types.ObjectId);
  await eshopboxService.cancelOrder({
    orderId: order.orderId,
    reason,
    items:   lines.map((l) => ({ lineNo: l.lineNo, sku: l.sku, name: l.name, quantity: l.qty })),
  });

  // Remembered, so a second attempt (after a failure further on) does not ask Eshopbox again.
  await Order.updateOne({ _id: order._id }, { $set: { eshopboxCancelledAt: new Date() } });
  return true;
}

/**
 * Stop an order at the warehouse BEFORE it is cancelled or fully refunded
 * here. Same answer as cancelAtEshopbox, but when Eshopbox refuses or cannot
 * be reached the team is alerted with the reason and this throws — the
 * caller must then leave the order as it is, otherwise the customer would
 * be refunded for a parcel that still goes out.
 */
export async function stopAtWarehouse(order: IOrder, reason: string): Promise<boolean> {
  try {
    return await cancelAtEshopbox(order, reason);
  } catch (err) {
    const why = err instanceof Error ? err.message : "unknown error";
    alertTeam(order.orderId, `Could not cancel this order in Eshopbox (${why}). It has NOT been cancelled or refunded here.`);
    throw new AppError(
      "This order is already with the warehouse and could not be stopped there, so it has not been cancelled. Please contact support.",
      409
    );
  }
}
