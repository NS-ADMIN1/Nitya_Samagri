// apps/admin/lib/chatApi.ts
//
// Fetch wrapper for the help chat service's team endpoints — the Python
// chatbot in /chatbot, served at chat.nityasamagri.in (see
// devops/nginx/sites/chatbot.conf). It is a separate service from the main
// backend, so it has its own address, but it accepts the same staff login:
// we send the admin access token and the chatbot checks it with the
// backend's /auth/me, then allows only the roles in HELP_CHAT_ROLES
// (lib/nav.ts).
//
// Errors are thrown as ApiError, like lib/api.ts, so pages can show them
// with errorMessage() from components/ui/Notice.

import { ApiError, tryRefresh } from "./api";
import { clearAdminSession, getAdminSession } from "./adminAuth";

export const CHAT_URL = (
  process.env.NEXT_PUBLIC_CHAT_URL ||
  (process.env.NODE_ENV === "production" ? "https://chat.nityasamagri.in" : "http://localhost:5000")
).replace(/\/+$/, "");

const ADMIN_PREFIX = "/api/chat/admin";

async function request<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  const session = getAdminSession();
  let res: Response;
  try {
    res = await fetch(`${CHAT_URL}${ADMIN_PREFIX}${path}`, {
      ...init,
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {}),
        ...(init.headers || {}),
      },
    });
  } catch {
    throw new ApiError("Could not reach the help chat service. Check your connection and try again.", 0);
  }

  if (res.status === 401 && !retried && session?.refreshToken) {
    if (await tryRefresh(session.refreshToken)) return request<T>(path, init, true);
    clearAdminSession();
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok || body?.success === false) {
    throw new ApiError(body?.message || "Something went wrong", res.status);
  }
  return body.data as T;
}

export const chatApi = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, data?: unknown) =>
    request<T>(path, { method: "POST", body: data === undefined ? undefined : JSON.stringify(data) }),
  patch: <T>(path: string, data: unknown) => request<T>(path, { method: "PATCH", body: JSON.stringify(data) }),
};