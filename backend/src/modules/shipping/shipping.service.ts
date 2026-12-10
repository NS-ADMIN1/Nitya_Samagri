// src/modules/shipping/shipping.service.ts
//
// Delivery through Eshopbox, a managed fulfilment partner: they run the
// warehouse and pick the courier, so there is no courier choice, pickup
// booking or NDR handling on our side.
import crypto from "crypto";
import { Order } from "../../database/models/Order";
import { OrderTimeline } from "../../database/models/OrderTimeline";
import { Address } from "../../database/models/Address";
import { User } from "../../database/models/User";
import { eshopboxService } from "../../integrations/eshopbox.service";
import { env } from "../../config/env";
import { AppError } from "../../utils/AppError";
import { logger } from "../../utils/logger";
import { notifyStatusChanged } from "../../notifications/order.notifications";
import { BEFORE_SHIPPING, FREE_SHIPPING_FROM, ORDER_STAFF_ROLES } from "../orders/order.rules";
import { applyCourierUpdate } from "../orders/order.service";
import { eshopboxOrderFor } from "./shipping.handoff";
import { handOffBlocker } from "./shipping.rules";
import { ShippingRatesQuery } from "./shipping.schema";

const ESTIMATED_DAYS = "3-5 business days";

/** Eshopbox's status words → our order statuses. */
const COURIER_STATUS: Record<string, string> = {
  CONFIRMED:          "confirmed",
  "READY TO SHIP":    "ready_for_pickup",
  SHIPPED:            "shipped",
  "OUT FOR DELIVERY": "out_for_delivery",
  DELIVERED:          "delivered",
  RTO:                "returned",
  UNDELIVERED:        "NDR",
  CANCELLED:          "cancelled",
};

function sameSecret(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(actual, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ── Customer-facing ───────────────────────────────────────────────────────────

/** Delivery charge for a cart — free from FREE_SHIPPING_FROM, otherwise a flat fee. */
export async function getShippingRate(query: ShippingRatesQuery) {
  if (query.orderValue >= FREE_SHIPPING_FROM) {
    return { freeShipping: true, shippingCharge: 0, message: "Free delivery on this order!", estimatedDays: ESTIMATED_DAYS };
  }
  const shippingCharge = await eshopboxService.calculateRate({ orderValue: query.orderValue });
  return { freeShipping: false, shippingCharge, estimatedDays: ESTIMATED_DAYS };
}

/** Live tracking for an order. Customers can only track their own orders. */
export async function trackOrder(orderId: string, viewer: { userId: string; role: string }) {
  const filter: Record<string, unknown> = { orderId };
  if (!ORDER_STAFF_ROLES.includes(viewer.role)) filter.userId = viewer.userId;

  if (!(await Order.exists(filter))) throw new AppError("Order not found", 404);
  return eshopboxService.trackByOrderId(orderId);
}

// ── Admin ─────────────────────────────────────────────────────────────────────

/**
 * Hand an order to Eshopbox for packing and delivery.
 *
 * An order is handed over once only. Eshopbox is given the full amount the
 * customer pays (items, GST and shipping, less any discount) and, for cash
 * on delivery, that same amount as the cash to collect.
 */
export async function handOffToEshopbox(orderId: string) {
  const order = await Order.findOne({ orderId });
  if (!order) throw new AppError("Order not found", 404);

  const blocker = handOffBlocker(order);
  if (blocker) throw new AppError(blocker, 409);

  const [user, savedAddress] = await Promise.all([
    User.findById(order.userId).select("name email phone").lean(),
    Address.findById(order.addressId).select("phone").lean(),
  ]);

  const phone = savedAddress?.phone || user?.phone;
  if (!phone) throw new AppError("This order has no contact phone number", 400);

  // Claim the hand-off BEFORE calling Eshopbox. The check is part of the
  // update itself, so two clicks — or two team members — at the same moment
  // cannot both send the order.
  const claimed = await Order.findOneAndUpdate(
    { _id: order._id, handedOffAt: { $exists: false }, status: { $in: BEFORE_SHIPPING } },
    { $set: { handedOffAt: new Date() } },
    { new: true }
  );
  if (!claimed) throw new AppError("This order has already been handed to Eshopbox", 409);

  let eshopboxOrderId: string;
  try {
    const request = await eshopboxOrderFor(claimed, {
      // Eshopbox needs an email on every order; customers who signed up with
      // only a phone number get the store's own address.
      email: user?.email || env.GMAIL_USER || "",
      phone,
    });
    ({ eshopboxOrderId } = await eshopboxService.createOrder(request));
  } catch (err) {
    // Eshopbox did not take it — release the claim so it can be tried again.
    await Order.updateOne({ _id: order._id }, { $unset: { handedOffAt: 1 } });
    throw err;
  }

  await Order.updateOne({ _id: order._id }, { $set: { eshopboxOrderId } });

  // Handing off confirms a new order; an order already further along keeps its status.
  const confirmed = await Order.findOneAndUpdate(
    { _id: order._id, status: "pending" },
    { $set: { status: "confirmed" } },
    { new: true }
  );

  await OrderTimeline.create({
    orderId: order._id,
    status:  confirmed ? "confirmed" : claimed.status,
    note:    `Handed off to Eshopbox for fulfillment | Eshopbox order: ${eshopboxOrderId}`,
  });

  if (confirmed) notifyStatusChanged(confirmed);

  return { eshopboxOrderId };
}

// ── Eshopbox webhook ──────────────────────────────────────────────────────────

/**
 * A status update pushed by Eshopbox. The caller must send the shared
 * secret; with no secret configured, every call is refused.
 *
 * ⚠️ The payload field names and status words are best-effort (see
 * eshopbox.service.ts) — check them against a real webhook delivery.
 */
export async function handleEshopboxWebhook(body: Record<string, unknown>, providedSecret: string, callerIp: string) {
  const configuredSecret = env.ESHOPBOX_WEBHOOK_SECRET || "";
  if (!configuredSecret) {
    logger.error("Eshopbox webhook rejected: ESHOPBOX_WEBHOOK_SECRET is not configured");
    throw new AppError("Webhook not configured", 403);
  }
  if (!providedSecret || !sameSecret(configuredSecret, providedSecret)) {
    logger.warn(`Eshopbox webhook rejected: invalid or missing secret (IP ${callerIp})`);
    throw new AppError("Unauthorized", 403);
  }

  const event = eshopboxService.parseWebhook(body);
  logger.info(`Eshopbox webhook: order=${event.orderId} Status=${event.status}`);

  const status = COURIER_STATUS[String(event.status || "").toUpperCase()];
  if (!event.orderId || !status) return;

  // The orders service applies the same rules as a status change made in the
  // admin panel and sends the customer/team notifications.
  await applyCourierUpdate(event.orderId, status, {
    awb:           event.awb,
    location:      event.location,
    courierStatus: event.status,
  });
}
