// apps/admin/lib/helpChats.ts
//
// The Help chats inbox: types, wording and colours, data loading and the
// team's actions. Everything here talks to the help chat service through
// lib/chatApi.ts — the main backend is not involved, except for the order
// details panel, which reuses GET /orders/:orderId (lib/orders.ts).
//
// Endpoints (all under /api/chat/admin on the chat service):
//   GET   /conversations?view=open|mine|solved&q=&page=&limit=   the list + tab counts
//   GET   /conversations/:id                                      one chat, its messages and requests (re-read every 5 s)
//   POST  /conversations/:id/reply      { text }                  message to the customer
//   POST  /conversations/:id/note       { text }                  note only the team sees
//   POST  /conversations/:id/assign                                assign to the signed-in staff member
//   POST  /conversations/:id/solve                                 close the chat
//   PATCH /conversations/:id            { priority }
//   POST  /requests/:id/decision        { decision, note?, refundAmount? }
//                                        approve / reject a return or refund request.
//                                        Approving a REFUND request sends the money (the chat
//                                        service calls the backend's POST /payments/refund with
//                                        this staff member's login). Approving a RETURN does not.
//   POST  /requests/:id/refund          { amount? }               send the refund for an approved request
//   GET   /summary                                                 { waiting } — the sidebar count

import useSWR from "swr";
import { chatApi } from "./chatApi";
import { HELP_CHAT_ROLES } from "./nav";
import type { PillTone } from "../components/ui/StatusPill";

export { HELP_CHAT_ROLES };

export function canUseHelpChats(role?: string): boolean {
  return !!role && HELP_CHAT_ROLES.includes(role);
}

export type ChatTopic = "order" | "return" | "payment" | "product" | "other";
export type ChatStatus = "bot" | "waiting" | "agent" | "solved";
export type ChatPriority = "low" | "medium" | "high";
export type InboxView = "open" | "mine" | "solved";

export interface ChatCustomer {
  id?: string; // empty for guests
  name?: string;
  phone?: string;
  email?: string;
  guest: boolean;
}

export interface AdminChat {
  id: string;
  ref: string; // ST-20261114-0007
  topic: ChatTopic;
  status: ChatStatus;
  priority: ChatPriority;
  orderId?: string;
  customer: ChatCustomer;
  assignedTo?: { id: string; name: string } | null;
  lastMessage?: string;
  lastMessageAt?: string;
  solved?: boolean | null; // the customer's answer to "Was your problem solved?"
  createdAt: string;
  updatedAt: string;
}

export interface AdminChatMessage {
  id: string;
  role: "customer" | "bot" | "agent" | "system" | "note";
  text: string;
  agentName?: string;
  photoUrl?: string;
  createdAt: string;
}

export type RequestType = "return" | "refund";
export type RequestStatus = "pending" | "approved" | "rejected";

/**
 * What happened to a request's money:
 *   sent              the refund was sent back through the payment gateway
 *   already_refunded  the order had been refunded before; nothing was sent again
 *   by_hand           paid in cash — the team refunds by UPI / bank transfer
 */
export interface RequestRefund {
  status: "sent" | "already_refunded" | "by_hand";
  amount?: number | null; // rupees
  by?: string | null;
  at?: string | null;
}

/** A return or refund request the assistant raised for the team to decide. */
export interface ChatRequest {
  id: string;
  type: RequestType;
  orderId: string;
  reason: string;
  status: RequestStatus;
  decidedBy?: string;
  decisionNote?: string;
  createdAt: string;
  decidedAt?: string;
  refund?: RequestRefund | null; // empty until money has been dealt with
}

export interface InboxPage {
  conversations: AdminChat[];
  counts: { open: number; mine: number };
  pagination: { page: number; limit: number; total: number };
}

export interface ChatDetail {
  conversation: AdminChat;
  messages: AdminChatMessage[];
  requests: ChatRequest[];
}

// ── Wording and colours ────────────────────────────────────────────────────

export const TOPIC_LABEL: Record<ChatTopic, string> = {
  order: "Track my order",
  return: "Return or replace",
  payment: "Payment or refund",
  product: "Product question",
  other: "Something else",
};

export const STATUS_META: Record<ChatStatus, { label: string; tone: PillTone }> = {
  bot: { label: "Assistant replying", tone: "blue" },
  waiting: { label: "Waiting for team", tone: "gold" },
  agent: { label: "Team replying", tone: "teal" },
  solved: { label: "Solved", tone: "grey" },
};

export const PRIORITY_META: Record<ChatPriority, { label: string; tone: PillTone }> = {
  low: { label: "Low", tone: "grey" },
  medium: { label: "Medium", tone: "navy" },
  high: { label: "High", tone: "red" },
};

export const REQUEST_META: Record<RequestStatus, { label: string; tone: PillTone }> = {
  pending: { label: "Needs a decision", tone: "gold" },
  approved: { label: "Approved", tone: "green" },
  rejected: { label: "Rejected", tone: "grey" },
};

export function customerLabel(c: ChatCustomer): string {
  return c.name || (c.guest ? "Guest" : "Customer");
}

/** Ready-made replies — they fill the reply box so staff can edit before sending. */
export const QUICK_REPLIES: { label: string; text: string }[] = [
  { label: "Checking now", text: "Thank you for waiting. I am checking this for you now." },
  { label: "Ask for a photo", text: "Could you please share a photo of the item? You can use the camera button in this chat." },
  { label: "Refund started", text: "Your refund has been started. We will update you here once it is complete." },
  { label: "Anything else?", text: "Is there anything else I can help you with?" },
];

// ── Loading ────────────────────────────────────────────────────────────────

const LIST_REFRESH_MS = 10_000;
const THREAD_REFRESH_MS = 5_000;
const SUMMARY_REFRESH_MS = 30_000;

export function inboxPath(params: { view: InboxView; q?: string; page?: number; limit?: number }): string {
  const s = new URLSearchParams({ view: params.view });
  if (params.q) s.set("q", params.q);
  if (params.page) s.set("page", String(params.page));
  if (params.limit) s.set("limit", String(params.limit));
  return `/conversations?${s.toString()}`;
}

/** `enabled` is false until the page knows the staff member may see the inbox. */
export function useInbox(params: { view: InboxView; q?: string; page?: number; limit?: number }, enabled = true) {
  return useSWR(enabled ? inboxPath(params) : null, (path: string) => chatApi.get<InboxPage>(path), {
    refreshInterval: LIST_REFRESH_MS,
    keepPreviousData: true,
    shouldRetryOnError: false,
  });
}

export function useChatDetail(id: string | null) {
  return useSWR(id ? `/conversations/${encodeURIComponent(id)}` : null, (path: string) => chatApi.get<ChatDetail>(path), {
    refreshInterval: THREAD_REFRESH_MS,
    shouldRetryOnError: false,
  });
}

/** Chats waiting for the team, for the sidebar badge. Skipped for roles that cannot see the inbox. */
export function useWaitingCount(role?: string): number | undefined {
  const { data } = useSWR(canUseHelpChats(role) ? "/summary" : null, (path: string) => chatApi.get<{ waiting: number }>(path), {
    refreshInterval: SUMMARY_REFRESH_MS,
    shouldRetryOnError: false,
  });
  return data?.waiting;
}

// ── Actions ────────────────────────────────────────────────────────────────

const chatPath = (id: string) => `/conversations/${encodeURIComponent(id)}`;

export function sendReply(id: string, text: string) {
  return chatApi.post<{ conversation: AdminChat; messages: AdminChatMessage[] }>(`${chatPath(id)}/reply`, { text });
}

export function addNote(id: string, text: string) {
  return chatApi.post<{ conversation: AdminChat; messages: AdminChatMessage[] }>(`${chatPath(id)}/note`, { text });
}

export function assignToMe(id: string) {
  return chatApi.post<{ conversation: AdminChat }>(`${chatPath(id)}/assign`);
}

export function markSolved(id: string) {
  return chatApi.post<{ conversation: AdminChat }>(`${chatPath(id)}/solve`);
}

export function setPriority(id: string, priority: ChatPriority) {
  return chatApi.patch<{ conversation: AdminChat }>(chatPath(id), { priority });
}

/**
 * Approve or reject a request. Approving a REFUND request sends the money;
 * `refundAmount` (rupees) sends only part — leave it out to refund everything
 * that was paid. If the refund does not go through this throws and the
 * request stays pending.
 */
export function decideRequest(requestId: string, decision: "approved" | "rejected", note?: string, refundAmount?: number) {
  return chatApi.post<{ request: ChatRequest }>(`/requests/${encodeURIComponent(requestId)}/decision`, {
    decision,
    ...(note ? { note } : {}),
    ...(refundAmount ? { refundAmount } : {}),
  });
}

/** Send the refund for a request that is already approved (a return whose item is back). */
export function refundRequest(requestId: string, amount?: number) {
  return chatApi.post<{ request: ChatRequest }>(`/requests/${encodeURIComponent(requestId)}/refund`, {
    ...(amount ? { amount } : {}),
  });
}
