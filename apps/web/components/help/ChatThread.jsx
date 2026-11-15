"use client";

// components/help/ChatThread.jsx — the conversation: the order it is about,
// the messages, and a typing indicator while a reply is on its way.
// While the chat is on screen it checks for new replies every few seconds.

import { useEffect, useRef } from "react";
import { useChatStore } from "../../lib/chatStore";
import Icon from "../ui/Icon";
import StatusBadge from "../ui/StatusBadge";

const POLL_MS = 5000;

function timeOf(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

function Bubble({ message }) {
  const mine = message.role === "customer";

  if (message.role === "system") {
    return (
      <li className="flex items-center gap-2.5 text-xs text-slate">
        <span aria-hidden="true" className="h-px flex-1 bg-line" />
        <span className="text-center">{message.text}</span>
        <span aria-hidden="true" className="h-px flex-1 bg-line" />
      </li>
    );
  }

  const who = mine ? "You" : message.role === "agent" ? `${message.agentName || "Our team"} · Support` : "Nitya Samagri";
  const initial = (message.role === "agent" ? message.agentName || "S" : "N").charAt(0).toUpperCase();

  return (
    <li className={`flex max-w-[85%] items-end gap-2 ${mine ? "self-end" : "self-start"}`}>
      {!mine && (
        <span
          aria-hidden="true"
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
            message.role === "agent" ? "bg-gold text-navy" : "bg-navy text-gold"
          }`}
        >
          {initial}
        </span>
      )}
      <div className={`flex min-w-0 flex-col gap-1 ${mine ? "items-end" : "items-start"}`}>
        <span className={mine ? "sr-only" : "text-[11px] font-semibold text-slate"}>{who}</span>
        {message.photoUrl && (
          <a href={message.photoUrl} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl border border-line">
            <img src={message.photoUrl} alt="Photo shared in the chat" className="max-h-56 w-auto object-cover" />
          </a>
        )}
        {message.text && (
          <p
            className={`whitespace-pre-line break-words px-3.5 py-2.5 text-[15px] leading-snug ${
              mine
                ? "rounded-[16px_4px_16px_16px] bg-navy text-white"
                : "rounded-[4px_16px_16px_16px] border border-line bg-white text-navy"
            }`}
          >
            {message.text}
          </p>
        )}
        <span className="text-[11px] text-slate">{timeOf(message.createdAt)}</span>
      </div>
    </li>
  );
}

export default function ChatThread() {
  const conversation = useChatStore((s) => s.conversation);
  const messages = useChatStore((s) => s.messages);
  const orders = useChatStore((s) => s.orders);
  const busy = useChatStore((s) => s.busy);
  const error = useChatStore((s) => s.error);
  const poll = useChatStore((s) => s.poll);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, busy]);

  useEffect(() => {
    if (!conversation || conversation.status === "solved") return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") poll();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [conversation?.id, conversation?.status, poll]);

  if (!conversation) return null;

  const order = conversation.orderId ? orders.find((o) => o.orderId === conversation.orderId) : null;
  const waitingForReply = busy && messages[messages.length - 1]?.role === "customer";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {conversation.orderId && (
        <div className="flex items-center gap-3 border-b border-line bg-white px-4 py-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-mist text-navy">
            <Icon name="box" size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Order {conversation.orderId}</p>
            {order && <p className="truncate text-xs text-slate">{order.itemNames || `${order.itemCount} items`}</p>}
          </div>
          {order && <StatusBadge status={order.status} />}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <ol aria-live="polite" aria-label="Messages" className="flex flex-col gap-3">
          {messages.map((m) => (
            <Bubble key={m.id} message={m} />
          ))}
          {waitingForReply && (
            <li className="ml-9 flex gap-1 self-start rounded-2xl border border-line bg-white px-3.5 py-3">
              <span className="sr-only">Writing a reply…</span>
              <span aria-hidden="true" className="h-1.5 w-1.5 animate-pulse rounded-full bg-slate" />
              <span aria-hidden="true" className="h-1.5 w-1.5 animate-pulse rounded-full bg-slate [animation-delay:150ms]" />
              <span aria-hidden="true" className="h-1.5 w-1.5 animate-pulse rounded-full bg-slate [animation-delay:300ms]" />
            </li>
          )}
        </ol>

        {conversation.status === "waiting" && (
          <p className="mt-4 rounded-xl bg-mist px-3.5 py-3 text-[13px] leading-relaxed text-slate">
            We have passed your chat to our team. They will reply here in this chat.
          </p>
        )}
        {conversation.status === "solved" && (
          <p className="mt-4 rounded-xl bg-mist px-3.5 py-3 text-[13px] leading-relaxed text-slate">
            This chat is closed. Need more help? Go back and pick a topic.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-danger bg-white p-3 text-sm text-danger">
            {error}
          </p>
        )}
        <div ref={endRef} />
      </div>
    </div>
  );
}
