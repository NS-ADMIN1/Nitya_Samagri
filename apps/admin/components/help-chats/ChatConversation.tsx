"use client";

// apps/admin/components/help-chats/ChatConversation.tsx
//
// One help chat: the messages, and the box to answer. Staff can reply to the
// customer or write an internal note (only the team sees notes). Ready-made
// replies fill the box so they can be edited before sending.
// Ctrl/Cmd + Enter sends.

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { formatDateTime } from "../../lib/format";
import {
  addNote,
  assignToMe,
  customerLabel,
  markSolved,
  QUICK_REPLIES,
  sendReply,
  STATUS_META,
  TOPIC_LABEL,
  type AdminChatMessage,
  type ChatDetail,
} from "../../lib/helpChats";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import Notice, { errorMessage } from "../ui/Notice";
import StatusPill from "../ui/StatusPill";

type Mode = "reply" | "note";

interface ChatConversationProps {
  detail: ChatDetail;
  /** The signed-in staff member, to tell "assigned to me" apart. */
  myId?: string;
  /** Reload the chat and the list after an action. */
  onChanged: () => void;
  /** Phone only: go back to the list. */
  onBack: () => void;
}

function Message({ message }: { message: AdminChatMessage }) {
  if (message.role === "system") {
    return (
      <li className="flex items-center gap-2.5 text-xs text-slate">
        <span aria-hidden className="h-px flex-1 bg-line" />
        <span className="text-center">{message.text}</span>
        <span aria-hidden className="h-px flex-1 bg-line" />
      </li>
    );
  }

  if (message.role === "note") {
    return (
      <li className="self-center rounded-[10px] border border-[#EBD9A4] bg-[#FBF1D3] px-3.5 py-2 text-[13px] text-[#6B4F08]">
        <span className="font-semibold">Internal note{message.agentName ? ` · ${message.agentName}` : ""}:</span> {message.text}
        <span className="ml-2 text-[11px] opacity-80">{formatDateTime(message.createdAt)}</span>
      </li>
    );
  }

  const fromTeam = message.role === "agent";
  const who =
    message.role === "customer" ? "Customer" : message.role === "bot" ? "Assistant" : message.agentName || "Team";

  return (
    <li className={`flex max-w-[78%] flex-col gap-1 ${fromTeam ? "items-end self-end" : "items-start self-start"}`}>
      <span className="text-[11px] font-semibold text-slate">
        {who} · {formatDateTime(message.createdAt)}
      </span>
      {message.photoUrl && (
        <a href={message.photoUrl} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-[10px] border border-line">
          {/* eslint-disable-next-line @next/next/no-img-element -- customer photo from the chat service's storage */}
          <img src={message.photoUrl} alt="Photo from the customer" className="max-h-64 w-auto object-cover" />
        </a>
      )}
      {message.text && (
        <p
          className={`whitespace-pre-line break-words px-3.5 py-2.5 text-sm leading-snug ${
            fromTeam
              ? "rounded-[14px_4px_14px_14px] bg-navy text-white"
              : message.role === "bot"
                ? "rounded-[4px_14px_14px_14px] border border-[#CFDBF3] bg-[#F3F6FD] text-navy"
                : "rounded-[4px_14px_14px_14px] border border-line bg-white text-navy"
          }`}
        >
          {message.text}
        </p>
      )}
    </li>
  );
}

export default function ChatConversation({ detail, myId, onChanged, onBack }: ChatConversationProps) {
  const { conversation: chat, messages } = detail;
  const [mode, setMode] = useState<Mode>("reply");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<null | "send" | "assign" | "solve">(null);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const solved = chat.status === "solved";
  const mine = !!myId && chat.assignedTo?.id === myId;
  const status = STATUS_META[chat.status];

  // A different chat was opened: start with a clean box.
  useEffect(() => {
    setText("");
    setMode("reply");
    setError("");
  }, [chat.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [chat.id, messages.length]);

  const run = async (kind: "send" | "assign" | "solve", action: () => Promise<unknown>) => {
    setBusy(kind);
    setError("");
    try {
      await action();
      onChanged();
      return true;
    } catch (e) {
      setError(errorMessage(e, "this chat"));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const send = async () => {
    const value = text.trim();
    if (!value || busy) return;
    const ok = await run("send", () => (mode === "note" ? addNote(chat.id, value) : sendReply(chat.id, value)));
    if (ok) setText("");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      send();
    }
  };

  return (
    <section aria-label="Conversation" className="flex min-h-[560px] min-w-0 flex-1 flex-col overflow-hidden rounded-[14px] border border-line bg-white lg:h-[calc(100vh-190px)]">
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to the list"
          className="flex h-11 w-11 items-center justify-center rounded-[10px] text-navy hover:bg-mist xl:hidden"
        >
          <Icon name="chevronLeft" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold">{customerLabel(chat.customer)}</h2>
          <p className="truncate text-xs text-slate">
            Ref {chat.ref} · {TOPIC_LABEL[chat.topic] || "Help"}
          </p>
        </div>
        <StatusPill tone={status.tone}>{status.label}</StatusPill>
        {!solved && !mine && (
          <Button variant="ghost" size="sm" loading={busy === "assign"} disabled={!!busy} onClick={() => run("assign", () => assignToMe(chat.id))}>
            Assign to me
          </Button>
        )}
        {!solved && (
          <Button size="sm" icon="check" loading={busy === "solve"} disabled={!!busy} onClick={() => run("solve", () => markSolved(chat.id))}>
            Mark solved
          </Button>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto bg-offwhite px-4 py-4">
        <ol aria-label="Messages" aria-live="polite" className="flex flex-col gap-3">
          {messages.map((m) => (
            <Message key={m.id} message={m} />
          ))}
        </ol>
        <div ref={endRef} />
      </div>

      {error && (
        <div className="px-4 pt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      {solved ? (
        <div className="border-t border-line px-4 py-3.5 text-sm text-slate">
          This chat is solved{chat.solved === true ? " — the customer confirmed it." : "."}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5 border-t border-line px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Who sees this message" className="flex rounded-[10px] border border-line p-0.5">
              {(["reply", "note"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                  className={`h-9 rounded-[8px] px-3 text-[13px] font-semibold ${
                    mode === m ? (m === "note" ? "bg-[#FBF1D3] text-[#6B4F08]" : "bg-navy text-white") : "text-navy hover:bg-mist"
                  }`}
                >
                  {m === "reply" ? "Reply to customer" : "Internal note"}
                </button>
              ))}
            </div>
            {mode === "reply" &&
              QUICK_REPLIES.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => setText(q.text)}
                  className="h-9 rounded-full border border-line px-3 text-xs font-semibold text-navy hover:bg-mist"
                >
                  {q.label}
                </button>
              ))}
          </div>
          <div className="flex items-end gap-2">
            <label htmlFor="help-chat-reply" className="sr-only">
              {mode === "note" ? "Internal note" : "Reply to the customer"}
            </label>
            <textarea
              id="help-chat-reply"
              rows={2}
              value={text}
              maxLength={2000}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={mode === "note" ? "Note for the team — the customer will not see this" : "Reply to the customer…"}
              className={`min-h-[44px] flex-1 resize-y rounded-[10px] border px-3.5 py-2.5 font-sans text-sm text-navy outline-none placeholder:text-slate focus:border-navy ${
                mode === "note" ? "border-[#EBD9A4] bg-[#FFFBEF]" : "border-field bg-white"
              }`}
            />
            <Button
              variant={mode === "note" ? "ghost" : "gold"}
              icon="send"
              loading={busy === "send"}
              disabled={!text.trim() || !!busy}
              onClick={send}
            >
              {mode === "note" ? "Add note" : "Send"}
            </Button>
          </div>
          <p className="text-[11px] text-slate">Ctrl + Enter to send</p>
        </div>
      )}
    </section>
  );
}
