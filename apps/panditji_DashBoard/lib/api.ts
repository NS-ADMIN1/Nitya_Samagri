// apps/panditji_DashBoard/lib/api.ts
// Same pattern as the fetch wrapper in apps/admin — a separate copy, since
// the apps are independent Next.js projects (no shared package in this repo).
// Adds blob() and download() for the QR images, PDFs and CSV exports, which
// need the sign-in token too.

import { getPanditSession, setPanditSession, clearPanditSession } from "./panditAuth";
import { apiUrl } from "./apiBase";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

interface RequestOptions extends RequestInit {
  auth?: boolean;
  skipRefresh?: boolean;
}

/** Sends the request with the session token; on 401 renews the token once and retries. */
async function send(path: string, options: RequestOptions = {}): Promise<Response> {
  const { auth = true, skipRefresh = false, headers, ...rest } = options;
  const session = auth ? getPanditSession() : null;
  const isForm = typeof FormData !== "undefined" && rest.body instanceof FormData;

  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      ...rest,
      headers: {
        ...(isForm ? {} : { "Content-Type": "application/json" }),
        ...(session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {}),
        ...headers,
      },
    });
  } catch {
    throw new ApiError("Can't reach the server. Check your internet connection and try again.", 0);
  }

  if (res.status === 401 && auth && session?.refreshToken && !skipRefresh) {
    const refreshed = await tryRefresh(session.refreshToken);
    if (refreshed) return send(path, { ...options, skipRefresh: true });
    clearPanditSession();
  }
  return res;
}

async function errorFrom(res: Response): Promise<ApiError> {
  const body = await res.json().catch(() => ({}));
  // Prefer field-level validation errors over the generic top-level message,
  // so the screen can tell the Pandit exactly what to fix.
  const detail = Array.isArray(body?.errors) && body.errors.length
    ? body.errors.map((e: { field?: string; message: string }) => (e.field ? `${e.field}: ${e.message}` : e.message)).join("; ")
    : undefined;
  return new ApiError(detail || body?.message || "Something went wrong. Please try again.", res.status);
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const res = await send(path, options);
  if (!res.ok) throw await errorFrom(res);
  return (await res.json().catch(() => ({}))) as T;
}

export async function tryRefresh(refreshToken: string): Promise<boolean> {
  try {
    const res = await fetch(apiUrl("/auth/refresh"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return false;
    const body = await res.json();
    setPanditSession({ accessToken: body.data.accessToken, refreshToken: body.data.refreshToken });
    return true;
  } catch {
    return false;
  }
}

/** A file from the API (QR image, PDF, CSV) as a Blob. */
async function blob(path: string): Promise<Blob> {
  const res = await send(path, { method: "GET" });
  if (!res.ok) throw await errorFrom(res);
  return res.blob();
}

/** Fetches a file from the API and saves it on the device under `filename`. */
async function download(path: string, filename: string): Promise<void> {
  const file = await blob(path);
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>(path, { ...options, method: "GET" }),
  post: <T>(path: string, data?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "POST", body: data ? JSON.stringify(data) : undefined }),
  patch: <T>(path: string, data?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "PATCH", body: data ? JSON.stringify(data) : undefined }),
  /** multipart/form-data upload (e.g. a profile photo). */
  upload: <T>(path: string, form: FormData, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "POST", body: form }),
  blob,
  download,
};

/** SWR fetcher: GET the path and return the response's `data`. */
export const fetchData = <T>(path: string) => api.get<{ data: T }>(path).then((r) => r.data);

/** Builds "path?a=1&b=2", leaving out empty values. */
export function withQuery(path: string, params: Record<string, string | number | boolean | undefined | null>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "" || value === false) continue;
    qs.set(key, String(value));
  }
  const s = qs.toString();
  return s ? `${path}?${s}` : path;
}
