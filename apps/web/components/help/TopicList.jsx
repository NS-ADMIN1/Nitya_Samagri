"use client";

// components/help/TopicList.jsx — "How can we help?" (the chat's first screen).

import { useChatStore } from "../../lib/chatStore";
import { BRAND } from "../../lib/theme";
import Icon from "../ui/Icon";
import { SUPPORT_HOURS, TOPICS, topicTitle } from "./topics";

export default function TopicList() {
  const chooseTopic = useChatStore((s) => s.chooseTopic);
  const resumeChat = useChatStore((s) => s.resumeChat);
  const conversation = useChatStore((s) => s.conversation);
  const busy = useChatStore((s) => s.busy);
  const error = useChatStore((s) => s.error);

  const openChat = conversation && conversation.status !== "solved" ? conversation : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-6">
      <div className="flex flex-col gap-1.5">
        <p className="heading-display text-[26px]">Namaste</p>
        <p className="text-[15px] leading-relaxed text-slate">
          How can we help you today? Pick a topic and we will take it from there.
        </p>
      </div>

      {openChat && (
        <button
          type="button"
          onClick={resumeChat}
          className="flex items-center gap-3 rounded-xl border border-gold bg-white p-3.5 text-left hover:bg-[#FFFDF6]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gold text-navy">
            <Icon name="chat" size={22} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">Continue your chat</span>
            <span className="block truncate text-[13px] text-slate">
              {topicTitle(openChat.topic)} · Ref {openChat.ref}
            </span>
          </span>
          <Icon name="chevronRight" size={18} className="text-gold-ink" />
        </button>
      )}

      {error && (
        <p role="alert" className="rounded-lg border border-danger bg-white p-3 text-sm text-danger">
          {error}
        </p>
      )}

      <ul className="flex flex-col gap-2.5">
        {TOPICS.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() => chooseTopic(t.id, t.needsOrder)}
              className="flex w-full items-center gap-3.5 rounded-xl border border-line bg-white p-3.5 text-left transition-colors hover:border-gold hover:bg-[#FFFDF6] disabled:opacity-60"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-mist text-navy">
                <Icon name={t.icon} size={22} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold">{t.title}</span>
                <span className="block text-[13px] text-slate">{t.hint}</span>
              </span>
              <Icon name="chevronRight" size={18} className="text-gold-ink" />
            </button>
          </li>
        ))}
      </ul>

      <div className="mt-auto flex flex-col gap-2.5 border-t border-line pt-4">
        <p className="text-[13px] font-semibold text-slate">Prefer to talk to us directly?</p>
        <div className="grid grid-cols-2 gap-2.5">
          <a
            href={BRAND.phoneHref}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-navy text-sm font-semibold text-navy hover:bg-mist"
          >
            <Icon name="phone" size={18} />
            Call us
          </a>
          <a
            href={`mailto:${BRAND.email}`}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-navy text-sm font-semibold text-navy hover:bg-mist"
          >
            <Icon name="mail" size={18} />
            Email us
          </a>
        </div>
        {SUPPORT_HOURS && <p className="text-xs text-slate">Support hours: {SUPPORT_HOURS}</p>}
      </div>
    </div>
  );
}
