import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../../src/app";
import { MAX_LINES, MAX_QTY_PER_LINE } from "../../src/modules/cart/cart.rules";

// The order limits: up to MAX_QTY_PER_LINE (10) of one item and up to
// MAX_LINES (50) different items in one order. Like the other integration
// tests, these stop before the database: the login check and validate()
// run first, so no Mongo or Redis is needed.

const token = jwt.sign(
  { userId: "65f1c0a2b3c4d5e6f7a8b9c0", role: "customer" },
  process.env.JWT_SECRET as string,
  { expiresIn: "5m" }
);
const auth = { Authorization: `Bearer ${token}` };

const ADDRESS = "65f1c0a2b3c4d5e6f7a8b9c3";
const PRODUCT = "65f1c0a2b3c4d5e6f7a8b9c1";

/** A valid-looking product ID ending in `n`, so each line is a different item. */
const productId = (n: number) => `65f1c0a2b3c4d5e6f7a8${String(n).padStart(4, "0")}`;

const order = (items: Array<{ productId: string; qty: number }>) => ({
  items,
  addressId: ADDRESS,
  paymentMethod: "cod",
});

describe("POST /api/v1/orders — limits", () => {
  it("refuses more than the limit of one item", async () => {
    const res = await request(app)
      .post("/api/v1/orders")
      .set(auth)
      .send(order([{ productId: PRODUCT, qty: MAX_QTY_PER_LINE + 1 }]));

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "items.0.qty", message: `You can have up to ${MAX_QTY_PER_LINE} of one item in your order.` }),
      ])
    );
  });

  it("refuses more than the limit of different items", async () => {
    const items = Array.from({ length: MAX_LINES + 1 }, (_, i) => ({ productId: productId(i), qty: 1 }));
    const res = await request(app).post("/api/v1/orders").set(auth).send(order(items));

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "items", message: `An order can have up to ${MAX_LINES} different items.` })])
    );
  });
});
