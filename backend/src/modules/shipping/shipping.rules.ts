// src/modules/shipping/shipping.rules.ts
//
// The plain rules of handing an order to Eshopbox — no database, no
// network — so they are easy to read and to test: whether an order may be
// handed over, and the money figures Eshopbox is given for it.
import { BEFORE_SHIPPING, ORDER_STATUS_LABELS } from "../orders/order.rules";

const round2 = (n: number) => Math.round(n * 100) / 100;

// ── May this order be handed over? ────────────────────────────────────────────

export interface HandOffCandidate {
  status:         string;
  paymentMethod?: string;
  paymentStatus:  string;
  handedOffAt?:   Date | null;
}

/** Why an order cannot be handed to Eshopbox — or null when it can. */
export function handOffBlocker(order: HandOffCandidate): string | null {
  if (order.handedOffAt) return "This order has already been handed to Eshopbox";

  if (!BEFORE_SHIPPING.includes(order.status)) {
    return `An order that is ${ORDER_STATUS_LABELS[order.status] || order.status} cannot be handed to Eshopbox`;
  }

  // Cash on delivery is paid at the door. Anything else must be paid first,
  // or the parcel would go out marked "prepaid" with nothing received.
  if (order.paymentMethod !== "cod" && order.paymentStatus !== "paid") {
    return ["pending", "failed"].includes(order.paymentStatus)
      ? "This order has not been paid yet, so it cannot be shipped"
      : "This order has been refunded or partly refunded, so it cannot be handed to Eshopbox";
  }
  return null;
}

// ── The money Eshopbox is told ────────────────────────────────────────────────

export interface HandOffLine {
  price:  number; // unit price before GST, as saved on the order item
  qty:    number;
  gstPct: number;
}

export interface HandOffMoney {
  shipping:       number;
  total:          number; // what the customer pays: items + GST + shipping − discount
  paymentMethod?: string;
}

/**
 * The figures for Eshopbox's order: every line with GST included, and
 * totals that add up to exactly what the customer was charged.
 *
 *   lines' lineTotal added up  = subtotal
 *   subtotal + shippingCharge  = orderTotal  (= the order's total)
 *   balanceDue                 = orderTotal for cash on delivery, 0 when paid online
 *
 * The coupon discount — and the few paise lost or gained when the order
 * total was rounded to whole rupees — is spread over the lines in
 * proportion to their value; the last line takes what is left, so the lines
 * always add up to the subtotal.
 */
export function eshopboxAmounts(order: HandOffMoney, lines: HandOffLine[]) {
  const gross      = lines.map((l) => round2(l.price * l.qty * (1 + l.gstPct / 100)));
  const grossSum   = round2(gross.reduce((sum, g) => sum + g, 0));
  const itemsTotal = round2(Math.max(0, order.total - order.shipping));

  let leftToTakeOff = round2(grossSum - itemsTotal);
  const priced = lines.map((l, i) => {
    const isLast = i === lines.length - 1;
    const share  = isLast || grossSum <= 0 ? leftToTakeOff : round2(((grossSum - itemsTotal) * gross[i]) / grossSum);
    leftToTakeOff = round2(leftToTakeOff - share);

    return {
      unitPrice: round2(l.price * (1 + l.gstPct / 100)),
      discount:  Math.max(0, share),
      lineTotal: round2(gross[i] - share),
    };
  });

  return {
    lines:          priced,
    subtotal:       itemsTotal,
    shippingCharge: order.shipping,
    orderTotal:     order.total,
    balanceDue:     order.paymentMethod === "cod" ? order.total : 0,
  };
}
