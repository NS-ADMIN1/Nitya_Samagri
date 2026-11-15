"use client";

// apps/admin/components/help-chats/ChatList.tsx
//
// The list of help chats on the left of the inbox. Newest activity first
// (the chat service sorts). The open chat is marked with a gold edge.

import { formatWhen } from "../../lib/format";
import { customerLabel, PRIORITY_META, STATUS_META, TOPIC_LABEL, type AdminChat } from "../../lib/helpChats";
import StatusPill from "../ui/StatusPill";

interface ChatListProps {
  chats: AdminChat[];
  loading: boolean;
  selectedId: string | null;
  onOpen: (chat: AdminChat) => void;
  emptyText: string;
}

export default function ChatList({ chats, loading, selectedId, onOpen, emptyText }: ChatListProps) {
  if (loading && chats.length === 0) {
    return <p className="px-4 py-6 text-sm text-slate">Loading chats…</p>;
  }
  if (chats.length === 0) {
    return <p className="px-4 py-6 text-sm text-slate">{emptyText}</p>;
  }

  return (
    <ul className="divide-y divide-line border-t border-line">
      {chats.map((chat) => {
        const on = chat.id === selectedId;
        const status = STATUS_META[chat.status];
        return (
          <li key={chat.id}>
            <button
              type="button"
              onClick={() => onOpen(chat)}
              aria-current={on ? "true" : undefined}
              className={`flex w-full flex-col gap-1 border-l-[3px] px-4 py-3.5 text-left transition-colors ${
                on ? "border-gold bg-[#FFFDF6]" : "border-transparent hover:bg-mist"
              }`}
            >
              <span className="flex w-full items-baseline justify-between gap-3">
                <span className="truncate text-sm font-semibold">{customerLabel(chat.customer)}</span>
                <span className="shrink-0 text-xs tabular-nums text-slate">{formatWhen(chat.lastMessageAt || chat.updatedAt)}</span>
              </span>
              <span className="truncate text-xs font-semibold text-navy-soft">
                {TOPIC_LABEL[chat.topic] || "Help"}
                {chat.orderId ? ` · ${chat.orderId}` : ""}
              </span>
              {chat.lastMessage && <span className="line-clamp-1 text-[13px] text-slate">{chat.lastMessage}</span>}
              <span className="mt-1 flex flex-wrap items-center gap-1.5">
                <StatusPill tone={status.tone}>{status.label}</StatusPill>
                {chat.priority === "high" && <StatusPill tone={PRIORITY_META.high.tone}>High priority</StatusPill>}
                {chat.assignedTo && <span className="text-xs text-slate">· {chat.assignedTo.name}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
