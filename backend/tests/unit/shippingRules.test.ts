import { orderTotals } from "../../src/modules/orders/order.rules";
import { eshopboxAmounts, handOffBlocker } from "../../src/modules/shipping/shipping.rules";
import { eshopboxDate } from "../../src/integrations/eshopbox.service";

const sum = (numbers: number[]) => Math.round(numbers.reduce((s, n) => s + n, 0) * 100) / 100;

/** The figures for an order placed with these lines, exactly as checkout works them out. */
function figuresFor(lines: Array<{ price: number; qty: number; gstPct: number }>, discount = 0, paymentMethod = "cod") {
  const totals = orderTotals(lines, discount);
  return { totals, sent: eshopboxAmounts({ ...totals, paymentMethod }, lines) };
}

describe("eshopboxAmounts()", () => {
  it("sends the full amount to pay — GST and shipping included — not just the subtotal", () => {
    // ₹200 of items + ₹10 GST + ₹49 shipping = ₹259
    const { totals, sent } = figuresFor([{ price: 100, qty: 2, gstPct: 5 }]);

    expect(totals).toMatchObject({ subtotal: 200, total: 259 });
    expect(sent.orderTotal).toBe(259);
    expect(sent.balanceDue).toBe(259); // cash on delivery: the courier collects all of it
    expect(sent.shippingCharge).toBe(49);
    expect(sent.subtotal).toBe(210);   // the items with their GST
    expect(sent.lines).toEqual([{ unitPrice: 105, discount: 0, lineTotal: 210 }]);
  });

  it("collects nothing at the door for an order paid online", () => {
    const { sent } = figuresFor([{ price: 100, qty: 2, gstPct: 5 }], 0, "razorpay");
    expect(sent.orderTotal).toBe(259);
    expect(sent.balanceDue).toBe(0);
  });

  it("takes the coupon off, spread over the lines", () => {
    // ₹1000 + ₹90 GST, free shipping, ₹100 coupon → ₹990
    const { totals, sent } = figuresFor(
      [
        { price: 600, qty: 1, gstPct: 5 },
        { price: 200, qty: 2, gstPct: 15 },
      ],
      100
    );

    expect(totals.total).toBe(990);
    expect(sent.orderTotal).toBe(990);
    expect(sent.balanceDue).toBe(990);
    expect(sum(sent.lines.map((l) => l.discount))).toBe(100);
    expect(sum(sent.lines.map((l) => l.lineTotal))).toBe(sent.subtotal);
  });

  it("always adds up: lines = subtotal, subtotal + shipping = order total", () => {
    const baskets = [
      [{ price: 99.5, qty: 1, gstPct: 5 }],
      [{ price: 33.33, qty: 3, gstPct: 12 }, { price: 149, qty: 1, gstPct: 18 }],
      [{ price: 251, qty: 2, gstPct: 5 }, { price: 75, qty: 7, gstPct: 0 }, { price: 19.99, qty: 1, gstPct: 28 }],
    ];
    for (const lines of baskets) {
      for (const discount of [0, 37, 120]) {
        const { totals, sent } = figuresFor(lines, discount);
        expect(sum(sent.lines.map((l) => l.lineTotal))).toBe(sent.subtotal);
        expect(sum([sent.subtotal, sent.shippingCharge])).toBe(totals.total);
        expect(sent.orderTotal).toBe(totals.total);
        for (const line of sent.lines) expect(line.discount).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe("handOffBlocker()", () => {
  const paidOnline = { status: "confirmed", paymentMethod: "razorpay", paymentStatus: "paid" };
  const cod        = { status: "pending", paymentMethod: "cod", paymentStatus: "pending" };

  it("allows a paid online order and a cash-on-delivery order", () => {
    expect(handOffBlocker(paidOnline)).toBeNull();
    expect(handOffBlocker(cod)).toBeNull();
  });

  it("refuses an order that was already handed over", () => {
    expect(handOffBlocker({ ...cod, handedOffAt: new Date() })).toMatch(/already been handed/);
  });

  it("refuses an online order that has not been paid", () => {
    expect(handOffBlocker({ ...paidOnline, status: "pending", paymentStatus: "pending" })).toMatch(/not been paid/);
    expect(handOffBlocker({ ...paidOnline, paymentStatus: "failed" })).toMatch(/not been paid/);
  });

  it("refuses an order that is cancelled, refunded or already on its way", () => {
    for (const status of ["cancelled", "refunded", "returned", "shipped", "delivered"]) {
      expect(handOffBlocker({ ...cod, status })).toMatch(/cannot be handed to Eshopbox/);
    }
  });
});

describe("eshopboxDate()", () => {
  it("writes the date the way Eshopbox expects, in Indian time", () => {
    expect(eshopboxDate(new Date("2026-12-10T06:12:55Z"))).toBe("2026-12-10 11:42:55");
    expect(eshopboxDate(new Date("2026-12-31T20:00:00Z"))).toBe("2027-01-01 01:30:00");
  });
});
