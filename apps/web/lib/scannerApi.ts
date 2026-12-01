// apps/web/lib/scannerApi.ts
//
// Client for the AI list scanner (the Python service in /cart_scanner,
// served at listscanner.nityasamagri.in/api/scanner). It reads a photo, PDF or typed
// list with Gemini and returns each item matched to REAL products by the
// backend: the pack sizes on offer, every brand's price and stock. Nothing in
// the answer is made up by the AI.
//
// It needs the storefront login — the same access token as the backend.
// Failures come back with a `code` that picks the screen to show
// (unreadable, daily_limit, ai_unavailable, …) and a message ready to show.

import { apiFetch, getAccessToken, refreshAccessToken } from "./auth";

export const SCANNER_URL = (
  process.env.NEXT_PUBLIC_SCANNER_URL ||
  (process.env.NODE_ENV === "production" ? "https://listscanner.nityasamagri.in/api/scanner" : "http://localhost:5100/api/scanner")
).replace(/\/+$/, "");

/** The scanner takes photos and PDFs up to 8 MB (MAX_UPLOAD_MB in cart_scanner). */
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

export type SizeOption = { key: string; label: string | null; inStock: boolean; productCount: number };

export type ProductOption = {
  variantId: string | null;
  label: string | null;
  sizeKey: string;
  price: number;
  mrp: number;
  discountPct: number;
  stock: number;
  inStock: boolean;
  lowStock: boolean;
  imageUrl: string | null;
};

export type MatchedProduct = {
  productId: string;
  slug: string;
  name: string;
  brand: string | null;
  imageUrl: string | null;
  inStock: boolean;
  options: ProductOption[];
};

export type Match = {
  status: "matched" | "not_found";
  match: "exact" | "close" | null;
  sizes: SizeOption[];
  singleSize: boolean;
  suggestedSize: string | null;
  products: MatchedProduct[];
};

export type ScannedItem = {
  id: string;
  name: string;
  written: string[];
  qty: number;
  sizeWritten: string | null;
  nameChanged: boolean;
  repeats: number;
  language: string;
  confidence: "high" | "medium" | "low";
  match: Match;
};

export type ScanResult = {
  scanId: string;
  source: "photo" | "text";
  readWith: "ai" | "basic";
  linesRead: number;
  repeatsMerged: number;
  truncated: boolean;
  maxItems: number;
  scansLeftToday: number;
  empty: boolean;
  items: ScannedItem[];
};

export type ScanFailureCode =
  | "login_required"
  | "unreadable"
  | "daily_limit"
  | "ai_unavailable"
  | "backend_unavailable"
  | "file_too_large"
  | "unsupported_file"
  | "empty_file"
  | "empty_list"
  | "list_too_long"
  | "network"
  | "cancelled"
  | string;

export type ScanOutcome =
  | { ok: true; data: ScanResult }
  | { ok: false; status: number; code: ScanFailureCode; message: string };

const NOT_SIGNED_IN = {
  ok: false as const,
  status: 401,
  code: "login_required",
  message: "Please log in to scan your list.",
};

async function scannerFetch(path: string, body: BodyInit, signal?: AbortSignal): Promise<ScanOutcome> {
  if (!getAccessToken()) return NOT_SIGNED_IN;

  const send = (token: string | null) => {
    const headers: Record<string, string> = {};
    // FormData sets its own multipart boundary; only JSON bodies get a type.
    if (!(body instanceof FormData)) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(`${SCANNER_URL}${path}`, { method: "POST", body, headers, signal });
  };

  let res: Response;
  try {
    res = await send(getAccessToken());
    if (res.status === 401) {
      const renewed = await refreshAccessToken();
      if (!renewed) return NOT_SIGNED_IN;
      res = await send(renewed);
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { ok: false, status: 0, code: "cancelled", message: "Scan cancelled." };
    }
    return {
      ok: false,
      status: 0,
      code: "network",
      message: "You seem to be offline. Your list is saved on this device — please try again.",
    };
  }

  const payload = (await res.json().catch(() => null)) as
    | { success?: boolean; data?: ScanResult; message?: string; code?: string }
    | null;
  if (!res.ok || !payload?.success || !payload.data) {
    return {
      ok: false,
      status: res.status,
      code: payload?.code || (res.status === 401 ? "login_required" : "server_error"),
      message: payload?.message || "Something went wrong. Please try again.",
    };
  }
  return { ok: true, data: payload.data };
}

/** A photo or PDF of the list (form field "photo"). */
export function scanPhoto(file: Blob, filename: string, signal?: AbortSignal) {
  const form = new FormData();
  form.append("photo", file, filename);
  return scannerFetch("/scan", form, signal);
}

/** A typed list, one item per line. */
export function scanText(text: string, signal?: AbortSignal) {
  return scannerFetch("/scan-text", JSON.stringify({ text }), signal);
}

/**
 * Match names straight with the backend (POST /products/match) — no AI.
 * Used when the customer corrects a name ("Search again") or adds an item.
 */
export async function matchNames(
  items: Array<{ name: string; alternatives?: string[]; sizeHint?: string }>
): Promise<{ ok: true; data: Match[] } | { ok: false; message: string }> {
  try {
    const res = await apiFetch<{ data?: { items?: Match[] } }>("/products/match", {
      method: "POST",
      body: JSON.stringify({ items }),
    });
    const found = res.body?.data?.items;
    if (!res.ok || !Array.isArray(found)) {
      return { ok: false, message: res.body?.message || "We couldn't search the shop just now. Please try again." };
    }
    return { ok: true, data: found };
  } catch {
    return { ok: false, message: "You seem to be offline. Please try again." };
  }
}
