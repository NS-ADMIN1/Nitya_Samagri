// src/modules/products/product.match.ts
//
// POST /products/match — turns names from a customer's shopping list (read
// by the list scanner, or typed) into real catalogue products. For each name
// it returns the active products that match, the pack sizes they come in
// (grouped, so "1 kg" from two brands is one choice), and each product's
// price and stock for every size.
//
// Nothing is made up here: a name with no match comes back "not_found", and
// only pack sizes that exist on a product are listed. The cart and checkout
// check prices and stock again on their own.
import { Product, IProduct } from "../../database/models/Product";
import { ProductVariant } from "../../database/models/ProductVariant";
import { ProductImage } from "../../database/models/ProductImage";
import { escapeRegex } from "../../utils/escapeRegex";
import { discountPercent } from "../cart/cart.rules";
import { ProductMatchInput } from "./product.schema";
import { SizeKey, compareSizes, searchWords, sizeKey } from "./product.match.rules";

const MAX_PRODUCTS_PER_NAME = 12;
const CLOSE_SCORE_SHARE     = 0.75; // a "close" match must score at least 75% of the best one
const ONE_SIZE              = "standard"; // the size key of a product sold without pack sizes

type MatchItem = ProductMatchInput["items"][number];
type Found = Pick<IProduct, "name" | "slug" | "price" | "mrp" | "stock" | "lowStockAt"> & { _id: unknown; brandId?: unknown };
type Search = { found: Found[]; match: "exact" | "close" | null };

/** ASCII words match at a word start ("oil" not inside "boil"); Hindi words anywhere. */
function wordPattern(word: string): RegExp {
  return /^[a-z0-9]+$/.test(word)
    ? new RegExp(`(^|[^a-z0-9])${escapeRegex(word)}`, "i")
    : new RegExp(escapeRegex(word), "i");
}

/** Active products whose name or search tags contain every word, in any order. */
async function findWithAllWords(words: string[]): Promise<Found[]> {
  if (words.length === 0) return [];
  const rows = await Product.find({
    status: "active",
    $and: words.map((word) => {
      const pattern = wordPattern(word);
      return { $or: [{ name: pattern }, { tags: pattern }] };
    }),
  })
    .populate("brandId", "name")
    .limit(MAX_PRODUCTS_PER_NAME)
    .lean();
  return rows as unknown as Found[];
}

/** Text search (name, description, tags) for any of the words; only results close to the best are kept. */
async function findWithAnyWord(words: string[]): Promise<Found[]> {
  if (words.length === 0) return [];
  const rows = (await Product.find(
    { status: "active", $text: { $search: words.join(" ") } },
    { score: { $meta: "textScore" } }
  )
    .sort({ score: { $meta: "textScore" } })
    .populate("brandId", "name")
    .limit(MAX_PRODUCTS_PER_NAME)
    .lean()) as unknown as Array<Found & { score: number }>;

  const best = rows[0]?.score ?? 0;
  return rows.filter((row) => row.score >= best * CLOSE_SCORE_SHARE);
}

/**
 * The name, then each other spelling the scanner read (Hindi, Hinglish),
 * with all of its words; if none matches, a looser text search on any word.
 */
async function findForName(item: MatchItem): Promise<Search> {
  const names = [item.name, ...(item.alternatives ?? [])];

  for (const name of names) {
    const found = await findWithAllWords(searchWords(name));
    if (found.length > 0) return { found, match: "exact" };
  }

  const found = await findWithAnyWord([...new Set(names.flatMap(searchWords))].slice(0, 10));
  return { found, match: found.length > 0 ? "close" : null };
}

type Variant = { _id: unknown; productId: unknown; label: string; price: number; mrp: number; stock: number; imageUrl?: string };
type Image   = { productId: unknown; url: string; isPrimary: boolean };

function option(
  variantId: string | null,
  label: string | null,
  prices: { price: number; mrp: number; stock: number },
  lowStockAt: number,
  imageUrl: string | null
) {
  const size = label ? sizeKey(label) : null;
  return {
    variantId,
    label,
    sizeKey:     size?.key || ONE_SIZE,
    price:       prices.price,
    mrp:         prices.mrp,
    discountPct: discountPercent(prices.mrp, prices.price),
    stock:       prices.stock,
    inStock:     prices.stock > 0,
    lowStock:    prices.stock > 0 && prices.stock <= lowStockAt,
    imageUrl,
  };
}

/** The answer for one name: its products, and the pack sizes on offer across them. */
function describeMatch(item: MatchItem, search: Search, variants: Variant[], images: Image[]) {
  const sizeOrder = new Map<string, SizeKey>();

  const products = search.found
    .map((product) => {
      const id        = String(product._id);
      const photos    = images.filter((i) => String(i.productId) === id);
      const mainPhoto = (photos.find((i) => i.isPrimary) || photos[0])?.url || null;
      const sizes     = variants.filter((v) => String(v.productId) === id);

      const options = sizes.length > 0
        ? sizes.map((v) => option(String(v._id), v.label, v, product.lowStockAt, v.imageUrl || mainPhoto))
        : [option(null, null, product, product.lowStockAt, mainPhoto)];

      for (const v of sizes) {
        const key = sizeKey(v.label);
        if (!sizeOrder.has(key.key)) sizeOrder.set(key.key, key);
      }

      return {
        productId: id,
        slug:      product.slug,
        name:      product.name,
        brand:     (product.brandId as { name?: string } | null | undefined)?.name ?? null,
        imageUrl:  mainPhoto,
        inStock:   options.some((o) => o.inStock),
        options,
      };
    })
    .sort((a, b) =>
      Number(b.inStock) - Number(a.inStock) ||
      Math.min(...a.options.map((o) => o.price)) - Math.min(...b.options.map((o) => o.price))
    );

  // Every pack size on offer for this name, each listed once. When brands
  // write the same size differently ("1 kg", "1000 gm"), the button shows
  // the label most of them use — the shorter one on a tie.
  const sizes  = new Map<string, { key: string; inStock: boolean; productCount: number }>();
  const labels = new Map<string, Map<string | null, number>>();
  for (const product of products) {
    const counted = new Set<string>();
    for (const o of product.options) {
      const entry = sizes.get(o.sizeKey) ?? { key: o.sizeKey, inStock: false, productCount: 0 };
      entry.inStock = entry.inStock || o.inStock;
      if (!counted.has(o.sizeKey)) {
        entry.productCount += 1;
        counted.add(o.sizeKey);
      }
      sizes.set(o.sizeKey, entry);

      const used = labels.get(o.sizeKey) ?? new Map<string | null, number>();
      used.set(o.label, (used.get(o.label) ?? 0) + 1);
      labels.set(o.sizeKey, used);
    }
  }

  const labelFor = (key: string): string | null =>
    [...(labels.get(key) ?? new Map<string | null, number>()).entries()]
      .sort(([a, countA], [b, countB]) => countB - countA || (a ?? "").length - (b ?? "").length)[0]?.[0] ?? null;

  const sortKey  = (key: string): SizeKey => sizeOrder.get(key) ?? { key, amount: null, unit: null };
  const sizeList = [...sizes.values()]
    .sort((a, b) => compareSizes(sortKey(a.key), sortKey(b.key)))
    .map((size) => ({ key: size.key, label: labelFor(size.key), inStock: size.inStock, productCount: size.productCount }));
  const hinted   = item.sizeHint ? sizeKey(item.sizeHint).key : null;

  return {
    query:         item.name,
    status:        products.length > 0 ? ("matched" as const) : ("not_found" as const),
    match:         search.match,
    sizes:         sizeList,
    singleSize:    sizeList.length === 1,
    suggestedSize: hinted && sizes.has(hinted) ? hinted : null, // the size written on the list, if we stock it
    products,
  };
}

export async function matchProducts(input: ProductMatchInput) {
  const searches = await Promise.all(input.items.map(findForName));
  const ids      = [...new Set(searches.flatMap((s) => s.found.map((p) => String(p._id))))];

  let variants: Variant[] = [];
  let images:   Image[]   = [];
  if (ids.length > 0) {
    [variants, images] = (await Promise.all([
      ProductVariant.find({ productId: { $in: ids }, isActive: true }).lean(),
      ProductImage.find({ productId: { $in: ids } }).sort({ sortOrder: 1 }).lean(),
    ])) as unknown as [Variant[], Image[]];
  }

  return { items: input.items.map((item, i) => describeMatch(item, searches[i], variants, images)) };
}
