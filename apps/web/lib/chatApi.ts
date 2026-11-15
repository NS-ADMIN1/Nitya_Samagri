// apps/web/lib/chatApi.ts
//
// Client for the help chat service (the Python chatbot in /chatbot, served at
// chat.nityasamagri.in behind devops/nginx/sites/chatbot.conf). It is a
// separate service from the main backend, so it has its own base URL, but it
// accepts the same customer login: we send the backend access token and the
// chatbot checks it against the backend's /auth/me.
//
// Visitors who are not logged in can still chat about general questions.
// The service then hands back a guestToken when the chat starts; we keep it
// in localStorage and send it as X-Chat-Guest so the guest can reopen their
// own chat after a page reload, and nobody else's.
//
// Every response uses the backend's envelope: { success, data } on success,
// { success: false, message } on failure.

import { getAccessToken, refreshAccessToken } from "./auth";

export const CHAT_URL = (
  process.env.NEXT_PUBLIC_CHAT_URL ||
  (process.env.NODE_ENV === "production" ? "https://chat.nityasamagri.in" : "http://localhost:5000")
).replace(/\/+$/, "");

const CHAT_PREFIX = "/api/chat";
const GUEST_TOKEN_KEY = "ns_chat_guest";

/** Largest photo the chat accepts — matches client_max_body_size 5M in chatbot.conf. */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export type ChatTopic = "order" | "return" | "payment" | "product" | "other";

// bot     — the assistant is answering
// waiting — handed to the team, nobody has picked it up yet
// agent   — a team member is replying
// solved  — the customer or the team closed it
export type ChatStatus = "bot" | "waiting" | "agent" | "solved";

export type ChatMessage = {
  id: string;
  role: "customer" | "bot" | "agent" | "system";
  text: string;
  agentName?: string;
  photoUrl?: string;
  createdAt: string; // ISO date
};

export type ChatConversation = {
  id: string;
  ref: string; // e.g. ST-20261114-0007, shown to the customer
  topic: ChatTopic;
  status: ChatStatus;
  orderId?: string;
  agentName?: string;
  solved?: boolean | null; // the customer's answer to "Was your problem solved?"
  lastMessage?: string;
  createdAt: string;
  updatedAt: string;
};

type Envelope<T> = { success: boolean; data?: T; message?: string };
export type ChatResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

function getGuestToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(GUEST_TOKEN_KEY);
}

function saveGuestToken(token: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(GUEST_TOKEN_KEY, token);
}

async function chatFetch<T>(path: string, init: RequestInit = {}): Promise<ChatResult<T>> {
  const send = (token: string | null) => {
    const headers: Record<string, string> = { ...((init.headers as Record<string, string>) || {}) };
    // FormData sets its own multipart boundary; only JSON bodies get a type.
    if (init.body && !(init.body instanceof FormData)) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;
    const guest = getGuestToken();
    if (guest) headers["X-Chat-Guest"] = guest;
    return fetch(`${CHAT_URL}${CHAT_PREFIX}${path}`, { ...init, headers });
  };

  let res: Response;
  try {
    res = await send(getAccessToken());
    if (res.status === 401 && getAccessToken()) {
      const renewed = await refreshAccessToken();
      if (renewed) res = await send(renewed);
    }
  } catch {
    return { ok: false, status: 0, message: "We couldn't reach our help desk. Please check your connection and try again." };
  }

  const body = (await res.json().catch(() => null)) as Envelope<T> | null;
  if (!res.ok || !body?.success || body.data === undefined) {
    return {
      ok: false,
      status: res.status,
      message: body?.message || "Something went wrong. Please try again.",
    };
  }
  return { ok: true, data: body.data };
}

/** Start a new chat. orderId is optional; text is the customer's first message, if any. */
export async function startChat(input: { topic: ChatTopic; orderId?: string; text?: string }) {
  const res = await chatFetch<{ conversation: ChatConversation; messages: ChatMessage[]; guestToken?: string }>(
    "/conversations",
    { method: "POST", body: JSON.stringify(input) }
  );
  if (res.ok && res.data.guestToken) saveGuestToken(res.data.guestToken);
  return res;
}

export function getChat(conversationId: string) {
  return chatFetch<{ conversation: ChatConversation; messages: ChatMessage[] }>(
    `/conversations/${encodeURIComponent(conversationId)}`
  );
}

/** Messages newer than afterId (the last one already shown), plus the chat's current status. */
export function getNewMessages(conversationId: string, afterId?: string) {
  const query = afterId ? `?after=${encodeURIComponent(afterId)}` : "";
  return chatFetch<{ conversation: ChatConversation; messages: ChatMessage[] }>(
    `/conversations/${encodeURIComponent(conversationId)}/messages${query}`
  );
}

/** Sends the customer's message; the reply carries it back with any answers that followed. */
export function sendMessage(conversationId: string, text: string) {
  return chatFetch<{ conversation: ChatConversation; messages: ChatMessage[] }>(
    `/conversations/${encodeURIComponent(conversationId)}/messages`,
    { method: "POST", body: JSON.stringify({ text }) }
  );
}

export function sendPhoto(conversationId: string, file: File) {
  const form = new FormData();
  form.append("photo", file);
  return chatFetch<{ conversation: ChatConversation; messages: ChatMessage[] }>(
    `/conversations/${encodeURIComponent(conversationId)}/photos`,
    { method: "POST", body: form }
  );
}

/** The customer's answer to "Was your problem solved?". "No" reopens the chat for the team. */
export function sendFeedback(conversationId: string, solved: boolean) {
  return chatFetch<{ conversation: ChatConversation }>(
    `/conversations/${encodeURIComponent(conversationId)}/feedback`,
    { method: "POST", body: JSON.stringify({ solved }) }
  );
}

/** The logged-in customer's past chats, newest first (Account › Help). */
export function listMyChats() {
  return chatFetch<{ conversations: ChatConversation[] }>("/conversations");
}