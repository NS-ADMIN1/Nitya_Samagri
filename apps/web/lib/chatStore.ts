// apps/web/lib/chatStore.ts
//
// State for the help chat (components/help/*): whether the panel is open,
// which screen it shows, and the current conversation. One shared store so
// the launcher button, the panel and Account › Help all agree.
//
// Screens, in the order a customer usually meets them:
//   topics  → "How can we help?"            (TopicList)
//   orders  → "Which order is this about?"  (OrderPicker) — order topics only
//   chat    → the conversation              (ChatThread + MessageComposer)
//   closed  → "Was your problem solved?"    (ChatClosed)
//
// The open chat's id is kept in localStorage, so a customer who reloads the
// page (or comes back later) returns to the same conversation until it is
// solved.

import { create } from "zustand";
import { apiFetch, isLoggedIn } from "./auth";
import {
  getChat,
  getNewMessages,
  sendFeedback,
  sendMessage,
  sendPhoto,
  startChat,
  type ChatConversation,
  type ChatMessage,
  type ChatTopic,
} from "./chatApi";
import { formatDate } from "./format";

const OPEN_CHAT_KEY = "ns_chat_open";
const RECENT_ORDERS = 5;

export type ChatView = "topics" | "orders" | "chat" | "closed";

export type PickerOrder = {
  orderId: string;
  status: string;
  total: number;
  date: string;
  itemCount: number;
  itemNames: string;
};

type ChatState = {
  open: boolean;
  view: ChatView;
  topic: ChatTopic | null;
  conversation: ChatConversation | null;
  messages: ChatMessage[];
  busy: boolean; // starting a chat or waiting for a reply
  error: string;

  orders: PickerOrder[];
  ordersLoading: boolean;
  ordersError: string;

  openChat: () => Promise<void>;
  closeChat: () => void;
  backToTopics: () => void;
  resumeChat: () => void;
  chooseTopic: (topic: ChatTopic, needsOrder: boolean) => Promise<void>;
  pickOrder: (orderId: string | null) => Promise<void>;
  openConversation: (conversationId: string) => Promise<void>;
  send: (text: string) => Promise<boolean>;
  attachPhoto: (file: File) => Promise<boolean>;
  poll: () => Promise<void>;
  askIfSolved: () => void;
  answerSolved: (solved: boolean) => Promise<void>;
  startOver: () => void;
};

function rememberOpenChat(id: string | null) {
  if (typeof window === "undefined") return;
  if (id) localStorage.setItem(OPEN_CHAT_KEY, id);
  else localStorage.removeItem(OPEN_CHAT_KEY);
}

function storedOpenChat(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(OPEN_CHAT_KEY);
}

/** Adds messages that are not on screen yet, keeping the list in order and free of repeats. */
function merge(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const seen = new Set(current.map((m) => m.id));
  const fresh = incoming.filter((m) => !seen.has(m.id));
  return fresh.length ? [...current, ...fresh] : current;
}

function lastServerId(messages: ChatMessage[]): string | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (!messages[i].id.startsWith("local-")) return messages[i].id;
  }
  return undefined;
}

export const useChatStore = create<ChatState>((set, get) => ({
  open: false,
  view: "topics",
  topic: null,
  conversation: null,
  messages: [],
  busy: false,
  error: "",

  orders: [],
  ordersLoading: false,
  ordersError: "",

  openChat: async () => {
    set({ open: true, error: "" });
    // Already showing a chat in this tab — just reopen the panel.
    if (get().conversation) return;
    const saved = storedOpenChat();
    if (saved) await get().openConversation(saved);
  },

  closeChat: () => set({ open: false }),

  // Leaves the current chat in place, so TopicList can offer "Continue your chat".
  backToTopics: () => set({ view: "topics", error: "" }),

  resumeChat: () => {
    if (get().conversation) set({ view: "chat", topic: get().conversation!.topic, error: "" });
  },

  chooseTopic: async (topic, needsOrder) => {
    set({ topic, error: "" });
    if (!needsOrder) {
      await get().pickOrder(null);
      return;
    }
    set({ view: "orders" });
    if (!isLoggedIn()) return; // OrderPicker offers log in / continue as guest

    set({ ordersLoading: true, ordersError: "" });
    const res = await apiFetch<{ data: { orders: any[] } }>(`/orders?limit=${RECENT_ORDERS}`);
    if (res.ok) {
      const orders: PickerOrder[] = (res.body.data?.orders || []).map((o: any) => {
        const items: any[] = o.items || [];
        return {
          orderId: o.orderId,
          status: o.status,
          total: o.total ?? 0,
          date: formatDate(o.createdAt),
          itemCount: items.reduce((sum, it) => sum + (it.qty || 0), 0),
          itemNames: items.map((it) => it.productName).filter(Boolean).join(", "),
        };
      });
      set({ orders, ordersLoading: false });
    } else {
      set({ ordersLoading: false, ordersError: res.body.message || "We couldn't load your orders." });
    }
  },

  pickOrder: async (orderId) => {
    const topic = get().topic || "other";
    set({ busy: true, error: "" });
    const res = await startChat({ topic, ...(orderId ? { orderId } : {}) });
    if (!res.ok) {
      set({ busy: false, error: res.message });
      return;
    }
    rememberOpenChat(res.data.conversation.id);
    set({
      busy: false,
      view: "chat",
      conversation: res.data.conversation,
      messages: res.data.messages,
    });
  },

  openConversation: async (conversationId) => {
    set({ busy: true, error: "" });
    const res = await getChat(conversationId);
    if (!res.ok) {
      // Gone, or it belongs to another login — forget it and start fresh.
      if (storedOpenChat() === conversationId) rememberOpenChat(null);
      set({ busy: false, view: "topics", conversation: null, messages: [] });
      return;
    }
    const { conversation, messages } = res.data;
    if (conversation.status === "solved") rememberOpenChat(null);
    else rememberOpenChat(conversation.id);
    set({
      open: true,
      busy: false,
      topic: conversation.topic,
      conversation,
      messages,
      view: "chat",
    });
  },

  send: async (text) => {
    const { conversation } = get();
    const trimmed = text.trim();
    if (!conversation || !trimmed) return false;

    // Show the customer's message straight away; the server's copy replaces it.
    const localId = `local-${Date.now()}`;
    const pending: ChatMessage = { id: localId, role: "customer", text: trimmed, createdAt: new Date().toISOString() };
    set((s) => ({ messages: [...s.messages, pending], busy: true, error: "" }));

    const res = await sendMessage(conversation.id, trimmed);
    if (!res.ok) {
      set((s) => ({ messages: s.messages.filter((m) => m.id !== localId), busy: false, error: res.message }));
      return false;
    }
    set((s) => ({
      busy: false,
      conversation: res.data.conversation,
      messages: merge(s.messages.filter((m) => m.id !== localId), res.data.messages),
    }));
    return true;
  },

  attachPhoto: async (file) => {
    const { conversation } = get();
    if (!conversation) return false;
    set({ busy: true, error: "" });
    const res = await sendPhoto(conversation.id, file);
    if (!res.ok) {
      set({ busy: false, error: res.message });
      return false;
    }
    set((s) => ({ busy: false, conversation: res.data.conversation, messages: merge(s.messages, res.data.messages) }));
    return true;
  },

  // Called every few seconds while the chat is on screen, so team replies
  // appear without the customer refreshing.
  poll: async () => {
    const { conversation, messages, busy } = get();
    if (!conversation || busy || conversation.status === "solved") return;
    const res = await getNewMessages(conversation.id, lastServerId(messages));
    if (!res.ok) return; // stay quiet; the next poll tries again
    // The customer may have left this chat while the request was out.
    if (get().conversation?.id !== conversation.id) return;
    set((s) => ({ conversation: res.data.conversation, messages: merge(s.messages, res.data.messages) }));
    if (res.data.conversation.status === "solved" && get().view === "chat") {
      rememberOpenChat(null);
      set({ view: "closed" });
    }
  },

  askIfSolved: () => set({ view: "closed", error: "" }),

  answerSolved: async (solved) => {
    const { conversation } = get();
    if (!conversation) return;
    set({ busy: true, error: "" });
    const res = await sendFeedback(conversation.id, solved);
    if (!res.ok) {
      set({ busy: false, error: res.message });
      return;
    }
    if (solved) rememberOpenChat(null);
    set({ busy: false, conversation: res.data.conversation });
  },

  startOver: () => {
    rememberOpenChat(null);
    set({ view: "topics", topic: null, conversation: null, messages: [], error: "" });
  },
}));