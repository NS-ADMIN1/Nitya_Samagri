"use client";

// components/help/ChatClosed.jsx — "Was your problem solved?"
// Shown when the customer taps "Solved" or the team closes the chat.
// "Yes" closes it; "Not yet" sends it back to the team and returns to the chat.

import Link from "next/link";
import { isLoggedIn } from "../../lib/auth";
import { useChatStore } from "../../lib/chatStore";
import Icon from "../ui/Icon";

export default function ChatClosed() {
  const conversation = useChatStore((s) => s.conversation);
  const answerSolved = useChatStore((s) => s.answerSolved);
  const resumeChat = useChatStore((s) => s.resumeChat);
  const startOver = useChatStore((s) => s.startOver);
  const closeChat = useChatStore((s) => s.closeChat);
  const busy = useChatStore((s) => s.busy);
  const error = useChatStore((s) => s.error);

  const answer = conversation?.solved;
  const answered = answer === true || answer === false;

  const notYet = async () => {
    await answerSolved(false);
    if (!useChatStore.getState().error) resumeChat();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 pb-6 pt-10">
      <div className="flex flex-col items-center gap-3.5 text-center">
        <span className="flex h-[72px] w-[72px] items-center justify-center rounded-full border-2 border-gold bg-[#FBF3DC] text-gold-ink">
          <Icon name="check" size={34} strokeWidth={2.2} />
        </span>
        <p className="heading-display text-2xl">Thank you for reaching out</p>
        <p className="max-w-[300px] text-[15px] leading-relaxed text-slate">
          {isLoggedIn()
            ? "This chat is saved. You can find it any time under Account › Help."
            : `Your chat reference is ${conversation?.ref || "shown above"}. Mention it if you contact us again.`}
        </p>
      </div>

      {!answered && (
        <div className="flex flex-col gap-3.5 rounded-2xl border border-line bg-white p-4">
          <p className="text-center text-base font-semibold">Was your problem solved?</p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => answerSolved(true)}
              className="min-h-[48px] rounded-full border border-navy bg-navy text-[15px] font-semibold text-white disabled:opacity-50"
            >
              Yes, solved
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={notYet}
              className="min-h-[48px] rounded-full border border-navy bg-white text-[15px] font-semibold text-navy disabled:opacity-50"
            >
              Not yet
            </button>
          </div>
        </div>
      )}

      {answer === true && (
        <p role="status" className="rounded-2xl border border-line bg-white p-4 text-center text-[15px]">
          Glad we could help. Thank you for your feedback.
        </p>
      )}

      {error && (
        <p role="alert" className="text-center text-sm text-danger">
          {error}
        </p>
      )}

      <div className="mt-auto flex flex-col gap-2.5">
        <Link href="/shop" onClick={closeChat} className="btn btn-gold">
          Continue shopping
        </Link>
        <button type="button" onClick={startOver} className="min-h-[44px] text-sm font-semibold text-navy hover:underline">
          Ask something else
        </button>
      </div>
    </div>
  );
}
