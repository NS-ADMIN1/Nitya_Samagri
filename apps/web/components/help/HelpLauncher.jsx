"use client";

// components/help/HelpLauncher.jsx — the round help button on every page,
// and the chat panel it opens. Mounted once in app/layout.tsx.
//
// On phones the button sits above the bottom nav (or the product page's
// buy bar, which is the same height or taller); on desktop it sits in the
// bottom-right corner and turns into a close button while the panel is open.

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useChatStore } from "../../lib/chatStore";
import { usesLegacyChrome } from "../../lib/theme";
import Icon from "../ui/Icon";
import HelpPanel from "./HelpPanel";

const HINT_SEEN_KEY = "ns_chat_hint_seen";

export default function HelpLauncher() {
  const pathname = usePathname();
  const open = useChatStore((s) => s.open);
  const openChat = useChatStore((s) => s.openChat);
  const closeChat = useChatStore((s) => s.closeChat);
  const [showHint, setShowHint] = useState(false);

  // The "Need help?" label shows until the visitor has opened the chat once.
  useEffect(() => {
    try {
      setShowHint(!localStorage.getItem(HINT_SEEN_KEY));
    } catch {
      setShowHint(false);
    }
  }, []);

  if (usesLegacyChrome(pathname)) return null;

  const toggle = () => {
    if (open) {
      closeChat();
      return;
    }
    try {
      localStorage.setItem(HINT_SEEN_KEY, "1");
    } catch {
      // storage blocked — the hint simply shows again next time
    }
    setShowHint(false);
    openChat();
  };

  return (
    <>
      {open && <HelpPanel />}

      <div
        className={`fixed bottom-[84px] right-4 z-40 flex items-center gap-2.5 md:bottom-6 md:right-6 ${
          open ? "max-md:hidden" : ""
        }`}
      >
        {showHint && !open && (
          <div className="rounded-xl border border-line bg-white px-3.5 py-2.5 text-[13px] leading-snug shadow-elevated sm:block">
            <p className="font-semibold">Need help?</p>
            <p className="text-slate">Chat with our team</p>
          </div>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls="help-chat-panel"
          aria-label={open ? "Close help chat" : "Open help chat"}
          className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-gold bg-navy text-gold shadow-elevated transition-colors hover:bg-navy-hover"
        >
          <Icon name={open ? "close" : "chat"} size={26} strokeWidth={2} />
        </button>
      </div>
    </>
  );
}
