import {
  MAX_QTY_PER_LINE,
  Sellable,
  cartTotals,
  checkLine,
  discountPercent,
  lineKey,
  mergeRepeats,
  priceChange,
  unavailableMessage,
} from "../../src/modules/cart/cart.rules";

const inStock = (stock: number): Sellable => ({ exists: true, forSale: true, needsSize: false, stock });

describe("checkLine()", () => {
  it("allows a quantity that is in stock", () => {
    expect(checkLine(inStock(5), 5)).toEqual({ ok: true });
  });

  it("refuses a product that doesn't exist, or isn't for sale", () => {
    expect(checkLine({ ...inStock(5), exists: false }, 1)).toMatchObject({ ok: false, reason: "not_found" });
    expect(checkLine({ ...inStock(5), forSale: false }, 1)).toMatchObject({ ok: false, reason: "not_for_sale" });
  });

  it("asks for a pack size when the product has sizes and none was chosen", () => {
    expect(checkLine({ ...inStock(5), needsSize: true }, 1)).toMatchObject({ ok: false, reason: "choose_size" });
  });

  it("says out of stock, or how many are left", () => {
    expect(checkLine(inStock(0), 1)).toMatchObject({ ok: false, reason: "out_of_stock", available: 0 });
    expect(checkLine(inStock(3), 4)).toEqual({ ok: false, reason: "not_enough_stock", available: 3 });
  });

  it("caps one item at MAX_QTY_PER_LINE", () => {
    expect(checkLine(inStock(500), MAX_QTY_PER_LINE + 1)).toEqual({
      ok: false, reason: "qty_limit", available: MAX_QTY_PER_LINE,
    });
  });
});

describe("unavailableMessage()", () => {
  it("names the item and what is left", () => {
    expect(unavailableMessage("not_enough_stock", "Desi Ghee (1 kg)", 2)).toBe("Only 2 of Desi Ghee (1 kg) left in stock.");
    expect(unavailableMessage("not_enough_stock", "Kapoor", 3, 2)).toBe(
      "Only 3 of Kapoor left in stock, and you already have 2 in your cart."
    );
    expect(unavailableMessage("choose_size", "Agarbatti")).toBe("Please choose a pack size for Agarbatti.");
  });
});

describe("lineKey() and mergeRepeats()", () => {
  it("treats a product without a pack size the same whether the size is missing or null", () => {
    expect(lineKey("p1")).toBe(lineKey("p1", null));
    expect(lineKey("p1", "v1")).not.toBe(lineKey("p1", "v2"));
  });

  it("joins repeats of the same product + pack size, adding quantities", () => {
    const merged = mergeRepeats([
      { productId: "p1", variantId: "v1", qty: 1 },
      { productId: "p2", variantId: null, qty: 2 },
      { productId: "p1", variantId: "v1", qty: 3 },
      { productId: "p1", variantId: "v2", qty: 1 },
    ]);
    expect(merged).toEqual([
      { productId: "p1", variantId: "v1", qty: 4 },
      { productId: "p2", variantId: null, qty: 2 },
      { productId: "p1", variantId: "v2", qty: 1 },
    ]);
  });
});

describe("priceChange()", () => {
  it("reports only a real change", () => {
    expect(priceChange(undefined, 250)).toBeNull();
    expect(priceChange(250, 250)).toBeNull();
    expect(priceChange(250, 275)).toEqual({ from: 250, to: 275 });
  });
});

describe("discountPercent()", () => {
  it("rounds the % off the MRP, and is 0 without a discount", () => {
    expect(discountPercent(300, 250)).toBe(17);
    expect(discountPercent(250, 250)).toBe(0);
    expect(discountPercent(0, 250)).toBe(0);
  });
});

describe("cartTotals()", () => {
  it("counts only lines that can be bought, the same way checkout does", () => {
    const totals = cartTotals([
      { price: 250, mrp: 300, qty: 2, gstPct: 0, status: "ok" },
      { price: 100, mrp: 100, qty: 1, gstPct: 0, status: "out_of_stock" },
    ]);
    expect(totals).toMatchObject({
      subtotal: 500, shipping: 0, total: 500, itemCount: 2, lineCount: 1, savings: 100, hasIssues: true,
    });
  });

  it("charges nothing — not even shipping — when nothing can be bought", () => {
    expect(cartTotals([])).toEqual({
      subtotal: 0, gst: 0, shipping: 0, discount: 0, total: 0, itemCount: 0, lineCount: 0, savings: 0, hasIssues: false,
    });
    expect(cartTotals([{ price: 90, mrp: 90, qty: 1, gstPct: 5, status: "out_of_stock" }])).toMatchObject({
      total: 0, shipping: 0, hasIssues: true,
    });
  });

  it("adds the shipping fee below the free-shipping amount, like checkout", () => {
    expect(cartTotals([{ price: 100, mrp: 100, qty: 1, gstPct: 5, status: "ok" }])).toMatchObject({
      subtotal: 100, gst: 5, shipping: 49, total: 154,
    });
  });
});
