// src/modules/products/product.match.rules.ts
//
// Plain text helpers for matching a name from a customer's shopping list
// (read by the list scanner, or typed) to catalogue products — no database.
// They only tidy text so it can be compared. Products, pack sizes, prices
// and stock always come from the catalogue (product.match.ts).

/** "१ किलो" → "1 किलो": Devanagari digits to 0–9. */
export function toAsciiDigits(text: string): string {
  return text.replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));
}

export type SizeUnit = "g" | "ml" | "pc";

/**
 * Unit words as written on packs and lists — English, Hinglish and Hindi —
 * with how many of the base unit (grams, millilitres, pieces) each is.
 */
const UNITS: Record<string, [SizeUnit, number]> = {
  g: ["g", 1], gm: ["g", 1], gms: ["g", 1], gr: ["g", 1], gram: ["g", 1], grams: ["g", 1],
  "ग्राम": ["g", 1], "ग्रा": ["g", 1],
  kg: ["g", 1000], kgs: ["g", 1000], kilo: ["g", 1000], kilos: ["g", 1000],
  kilogram: ["g", 1000], kilograms: ["g", 1000], "किलो": ["g", 1000], "किग्रा": ["g", 1000],
  ml: ["ml", 1], mls: ["ml", 1], millilitre: ["ml", 1], milliliter: ["ml", 1],
  millilitres: ["ml", 1], milliliters: ["ml", 1], "मिली": ["ml", 1],
  l: ["ml", 1000], lt: ["ml", 1000], ltr: ["ml", 1000], ltrs: ["ml", 1000], litre: ["ml", 1000],
  liter: ["ml", 1000], litres: ["ml", 1000], liters: ["ml", 1000], "लीटर": ["ml", 1000], "लिटर": ["ml", 1000],
  pc: ["pc", 1], pcs: ["pc", 1], piece: ["pc", 1], pieces: ["pc", 1], stick: ["pc", 1], sticks: ["pc", 1],
  "पीस": ["pc", 1],
};

const AMOUNT_AND_UNIT = /^(\d+(?:\.\d+)?)\s*([a-zऀ-ॿ]+)\.?$/;

export interface SizeKey {
  key:    string;           // what pack sizes are grouped by: "1000g", "500ml", "20pc", or tidy text
  amount: number | null;    // in the base unit, when the label is a number and a unit
  unit:   SizeUnit | null;
}

/**
 * One comparable key for a pack-size label, so "1 KG", "1kg", "1 Kg." and
 * "1000 g" are the same size, and "500 gm" is the same as "500g". A label
 * that isn't a number and a unit ("Small", "Pack of 2") is compared by its
 * tidy text.
 */
export function sizeKey(label: string): SizeKey {
  const text  = toAsciiDigits(label).toLowerCase().replace(/\s+/g, " ").trim();
  const match = text.match(AMOUNT_AND_UNIT);
  const unit  = match ? UNITS[match[2]] : undefined;

  if (match && unit) {
    const amount = Math.round(parseFloat(match[1]) * unit[1] * 100) / 100;
    return { key: `${amount}${unit[0]}`, amount, unit: unit[0] };
  }
  return { key: text.replace(/[^a-z0-9ऀ-ॿ]+/g, ""), amount: null, unit: null };
}

const UNIT_ORDER: Record<SizeUnit, number> = { g: 0, ml: 1, pc: 2 };

/** Smallest first: weights, then volumes, then counts; other labels after, A–Z. */
export function compareSizes(a: SizeKey, b: SizeKey): number {
  if (a.unit && b.unit) return UNIT_ORDER[a.unit] - UNIT_ORDER[b.unit] || (a.amount ?? 0) - (b.amount ?? 0);
  if (a.unit) return -1;
  if (b.unit) return 1;
  return a.key.localeCompare(b.key);
}

/** Words that say nothing about which product is meant. */
const FILLER_WORDS = new Set([
  "a", "an", "and", "the", "of", "for", "with", "or",
  "ka", "ki", "ke", "aur", "wala", "wali", "wale",
  "pack", "packs", "packet", "packets", "pkt", "box", "bottle", "jar", "pouch", "piece", "pieces",
  "का", "की", "के", "और", "वाला", "वाली",
]);

function isSizeWord(word: string): boolean {
  if (/^\d+(?:\.\d+)?$/.test(word)) return true;
  const match = word.match(/^(\d+(?:\.\d+)?)([a-zऀ-ॿ]+)$/);
  return Boolean(match && UNITS[match[2]]);
}

/**
 * The words to search the catalogue with: lower-cased, without sizes
 * ("1 kg"), numbers or filler words. Hindi words are kept as they are.
 */
export function searchWords(name: string): string[] {
  const words = toAsciiDigits(name)
    .toLowerCase()
    .split(/[^a-z0-9ऀ-ॿ]+/)
    .filter((w) => w.length > 0)
    .filter((w) => !FILLER_WORDS.has(w) && !UNITS[w] && !isSizeWord(w))
    .filter((w) => !/^[a-z]$/.test(w));
  return [...new Set(words)].slice(0, 6);
}
