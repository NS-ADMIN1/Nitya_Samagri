"use client";

// components/help/HelpPanel.jsx — the help chat window.
// Full screen on phones; a 380px panel above the help button on desktop.
// The header changes with the screen; the body is one of TopicList,
// OrderPicker, ChatThread (+ MessageComposer) or ChatClosed.

import { useEffect, useRef } from "react";
import { useChatStore } from "../../lib/chatStore";
import { BRAND } from "../../lib/theme";
import Icon from "../ui/Icon";
import ChatClosed from "./ChatClosed";
import ChatThread from "./ChatThread";
import MessageComposer from "./MessageComposer";
import OrderPicker from "./OrderPicker";
import TopicList from "./TopicList";
import { topicTitle } from "./topics";

function HeaderButton({ label, icon, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white hover:bg-navy-soft"
    >
      <Icon name={icon} size={22} strokeWidth={2} />
    </button>
  );
}

export default function HelpPanel() {
  const view = useChatStore((s) => s.view);
  const topic = useChatStore((s) => s.topic);
  const conversation = useChatStore((s) => s.conversation);
  const busy = useChatStore((s) => s.busy);
  const closeChat = useChatStore((s) => s.closeChat);
  const backToTopics = useChatStore((s) => s.backToTopics);
  const askIfSolved = useChatStore((s) => s.askIfSolved);
  const resumeChat = useChatStore((s) => s.resumeChat);
  const headingRef = useRef(null);

  // Escape closes the chat; focus moves into the panel when it opens or the screen changes.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") closeChat();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [closeChat]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [view]);

  const onHome = view === "topics";
  const solved = conversation?.status === "solved";

  let title = "Nitya Samagri Help";
  let subtitle = "We are here to help";
  if (!onHome) {
    title = topicTitle(topic);
    subtitle = conversation?.ref ? `Ref ${conversation.ref}` : BRAND.name + " Help";
  }

  return (
    <section
      id="help-chat-panel"
      role="dialog"
      aria-labelledby="help-chat-title"
      className="fixed inset-0 z-50 flex flex-col bg-offwhite md:inset-auto md:bottom-24 md:right-6 md:h-[min(600px,calc(100vh-120px))] md:w-[380px] md:overflow-hidden md:rounded-2xl md:border md:border-line md:shadow-elevated"
    >
      <header className="flex items-center gap-2 bg-navy px-3 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] text-white md:pt-3">
        {onHome ? (
          <span className="ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white">
            <img src={BRAND.logoMark} alt="" className="h-8 w-8 object-contain" />
          </span>
        ) : (
          <HeaderButton
            label={view === "closed" && !solved ? "Back to the chat" : "Back to topics"}
            icon="chevronLeft"
            onClick={view === "closed" && !solved ? resumeChat : backToTopics}
          />
        )}

        <div className="min-w-0 flex-1 px-1">
          <h2
            id="help-chat-title"
            ref={headingRef}
            tabIndex={-1}
            className="truncate text-base font-semibold outline-none"
          >
            {title}
          </h2>
          <p className="truncate text-xs text-slate-light">{subtitle}</p>
        </div>

        {view === "chat" && conversation && !solved && (
          <button
            type="button"
            onClick={askIfSolved}
            disabled={busy}
            className="min-h-[44px] shrink-0 rounded-full px-3 text-[13px] font-semibold text-gold hover:bg-navy-soft disabled:opacity-50"
          >
            Solved
          </button>
        )}
        <HeaderButton label="Close help chat" icon="close" onClick={closeChat} />
      </header>

      <div className="flex min-h-0 flex-1 flex-col">
        {view === "topics" && <TopicList />}
        {view === "orders" && <OrderPicker />}
        {view === "chat" && (
          <>
            <ChatThread />
            {!solved && <MessageComposer />}
          </>
        )}
        {view === "closed" && <ChatClosed />}
      </div>
    </section>
  );
}
