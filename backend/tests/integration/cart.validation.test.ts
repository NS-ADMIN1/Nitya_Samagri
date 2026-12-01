import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../../src/app";
import { MAX_BULK_ITEMS, MAX_QTY_PER_LINE } from "../../src/modules/cart/cart.rules";

// Who may use the cart and product matching, and what they may send. Like
// the other integration tests, these stop before the database: the login
// check and validate() run first, so no Mongo or Redis is needed.

const token = jwt.sign(
  { userId: "65f1c0a2b3c4d5e6f7a8b9c0", role: "customer" },
  process.env.JWT_SECRET as string,
  { expiresIn: "5m" }
);
const auth = { Authorization: `Bearer ${token}` };

const PRODUCT = "65f1c0a2b3c4d5e6f7a8b9c1";
const VARIANT = "65f1c0a2b3c4d5e6f7a8b9c2";

describe("Cart API — sign-in", () => {
  it.each([
    ["get",    "/api/v1/cart"],
    ["delete", "/api/v1/cart"],
    ["post",   "/api/v1/cart/items"],
    ["post",   "/api/v1/cart/items/bulk"],
    ["patch",  `/api/v1/cart/items/${VARIANT}`],
    ["delete", `/api/v1/cart/items/${VARIANT}`],
    ["post",   "/api/v1/cart/merge"],
  ] as const)("refuses %s %s without a sign-in", async (method, path) => {
    const res = await request(app)[method](path).send({});
    expect(res.status).toBe(401);
  });
});

describe("POST /api/v1/cart/items", () => {
  it("rejects a product ID that isn't an ID", async () => {
    const res = await request(app).post("/api/v1/cart/items").set(auth).send({ productId: "ghee", qty: 1 });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: "productId" })]));
  });

  it("rejects a quantity of 0, a fraction, or above the limit", async () => {
    for (const qty of [0, 1.5, MAX_QTY_PER_LINE + 1]) {
      const res = await request(app).post("/api/v1/cart/items").set(auth).send({ productId: PRODUCT, variantId: VARIANT, qty });
      expect(res.status).toBe(400);
      expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: "qty" })]));
    }
  });

  it("rejects a negative seen price", async () => {
    const res = await request(app).post("/api/v1/cart/items").set(auth).send({ productId: PRODUCT, qty: 1, seenPrice: -5 });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: "seenPrice" })]));
  });
});

describe("POST /api/v1/cart/items/bulk", () => {
  it("rejects an empty list", async () => {
    const res = await request(app).post("/api/v1/cart/items/bulk").set(auth).send({ items: [] });
    expect(res.status).toBe(400);
  });

  it(`rejects more than ${MAX_BULK_ITEMS} items in one request`, async () => {
    const items = Array.from({ length: MAX_BULK_ITEMS + 1 }, () => ({ productId: PRODUCT, qty: 1 }));
    const res = await request(app).post("/api/v1/cart/items/bulk").set(auth).send({ items });
    expect(res.status).toBe(400);
  });

  it("names the bad item", async () => {
    const res = await request(app)
      .post("/api/v1/cart/items/bulk")
      .set(auth)
      .send({ items: [{ productId: PRODUCT, qty: 1 }, { productId: "nope", qty: 1 }] });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: "items.1.productId" })]));
  });
});

describe("PATCH /api/v1/cart/items/:id", () => {
  it("rejects a line ID that isn't an ID", async () => {
    const res = await request(app).patch("/api/v1/cart/items/not-an-id").set(auth).send({ qty: 2 });
    expect(res.status).toBe(400);
  });

  it("rejects a missing quantity", async () => {
    const res = await request(app).patch(`/api/v1/cart/items/${VARIANT}`).set(auth).send({});
    expect(res.status).toBe(400);
  });
});

describe("POST /api/v1/products/match", () => {
  it("refuses without a sign-in", async () => {
    const res = await request(app).post("/api/v1/products/match").send({ items: [{ name: "ghee" }] });
    expect(res.status).toBe(401);
  });

  it("rejects an empty list and an empty name", async () => {
    for (const items of [[], [{ name: "   " }]]) {
      const res = await request(app).post("/api/v1/products/match").set(auth).send({ items });
      expect(res.status).toBe(400);
    }
  });

  it("rejects more than 30 names", async () => {
    const items = Array.from({ length: 31 }, (_, i) => ({ name: `item ${i}` }));
    const res = await request(app).post("/api/v1/products/match").set(auth).send({ items });
    expect(res.status).toBe(400);
  });
});
