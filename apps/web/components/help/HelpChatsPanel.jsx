"use client";

// components/account/HelpChatsPanel.jsx — Account › Help: the customer's
// past help chats, newest first. Tapping one reopens it in the help chat.

import { useEffect, useState } from "react";
import { listMyChats } from "../../lib/chatApi";
import { useChatStore } from "../../lib/chatStore";
import { formatDate } from "../../lib/format";
import Icon from "../ui/Icon";
import { topicTitle } from "../help/topics";

const STATUS = {
  bot: { label: "Open", tone: "border-gold text-navy" },
  waiting: { label: "Waiting for our team", tone: "border-gold text-navy" },
  agent: { label: "Our team is replying", tone: "border-gold text-navy" },
  solved: { label: "Closed", tone: "border-field bg-mist text-slate" },
};

export default function HelpChatsPanel() {
  const openConversation = useChatStore((s) => s.openConversation);
  const openChat = useChatStore((s) => s.openChat);
  const startOver = useChatStore((s) => s.startOver);
  const [chats, setChats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    listMyChats().then((res) => {
      if (!alive) return;
      if (res.ok) setChats(res.data.conversations);
      else setError(res.message);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  const newChat = () => {
    startOver();
    openChat();
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="heading-display text-2xl">Help</h2>
        <button type="button" onClick={newChat} className="btn btn-navy min-h-[44px] px-4">
          <Icon name="chat" size={18} />
          New chat
        </button>
      </div>

      {loading && <p className="text-sm text-slate">Loading your chats…</p>}
      {error && (
        <p role="alert" className="rounded border border-danger p-4 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      {!loading && !error && chats.length === 0 && (
        <p className="text-slate">You have not chatted with us yet. Tap New chat if you need help with anything.</p>
      )}

      {chats.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {chats.map((c) => {
            const status = STATUS[c.status] || STATUS.bot;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => openConversation(c.id)}
                  className="flex w-full flex-wrap items-center gap-x-4 gap-y-1.5 rounded-md border border-line p-4 text-left hover:border-navy md:px-5"
                >
                  <span className="flex min-w-[180px] flex-1 flex-col gap-0.5">
                    <span className="text-[15px] font-semibold">{topicTitle(c.topic)}</span>
                    <span className="text-[13px] text-slate">
                      Ref {c.ref} · {formatDate(c.updatedAt)}
                      {c.orderId ? ` · Order ${c.orderId}` : ""}
                    </span>
                    {c.lastMessage && <span className="line-clamp-1 text-[13px] text-slate">{c.lastMessage}</span>}
                  </span>
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${status.tone}`}>
                    {status.label}
                  </span>
                  <Icon name="chevronRight" size={18} className="text-slate" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
