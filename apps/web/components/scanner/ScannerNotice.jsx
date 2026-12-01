"use client";

// components/scanner/ScannerNotice.jsx — what the customer sees when a scan
// can't go ahead: blurry photo, nothing on it, today's scans used up, the
// scanner busy, no connection… Each says what happened and what to do next.
// `code` comes from the scanner (lib/scannerApi.ts); `message` is its text.

import Link from "next/link";
import Icon from "../ui/Icon";

const NOTICES = {
  unreadable: { title: "We couldn't read this photo", actions: ["retake", "type"] },
  empty: { title: "We didn't find any items", actions: ["retake", "type"] },
  daily_limit: { title: "Today's photo scans are used up", actions: ["type"] },
  ai_unavailable: { title: "The scanner is busy right now", actions: ["type", "retry"] },
  backend_unavailable: { title: "We couldn't check our shop", actions: ["retry"] },
  network: { title: "You're offline", actions: ["retry"] },
  login_required: { title: "Please log in to scan your list", actions: ["login"] },
  file_too_large: { title: "This file is too large", actions: ["retake"] },
  unsupported_file: { title: "This file can't be read", actions: ["retake"] },
  empty_file: { title: "Please choose a photo", actions: ["retake"] },
  photo: { title: "This photo can't be used", actions: ["retake"] },
};

export default function ScannerNotice({ code, message, onRetake, onType, onRetry, onDismiss }) {
  const notice = NOTICES[code] || { title: "Something went wrong", actions: ["retry"] };
  const buttons = {
    retake: onRetake && (
      <button key="retake" type="button" onClick={onRetake} className="btn btn-gold">
        <Icon name="camera" size={18} />
        {code === "empty" ? "Try another photo" : "Retake photo"}
      </button>
    ),
    type: onType && (
      <button key="type" type="button" onClick={onType} className="btn btn-outline">
        Type my list
      </button>
    ),
    retry: onRetry && (
      <button key="retry" type="button" onClick={onRetry} className="btn btn-gold">
        Try again
      </button>
    ),
    login: (
      <Link key="login" href="/login?next=/scan-list" className="btn btn-gold">
        Log in
      </Link>
    ),
  };

  return (
    <div role="alert" className="flex flex-col gap-3 rounded-md border-2 border-gold-ink bg-[#FFFBEF] p-4 md:p-5">
      <div className="flex items-start gap-3">
        <Icon name="alert" size={22} className="mt-0.5 text-gold-ink" />
        <div className="flex flex-col gap-1">
          <p className="text-base font-semibold">{notice.title}</p>
          {message && <p className="text-sm leading-relaxed text-slate">{message}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2.5">
        {notice.actions.map((a) => buttons[a]).filter(Boolean)}
        {onDismiss && (
          <button type="button" onClick={onDismiss} className="min-h-[48px] px-2 text-sm font-semibold underline">
            Close
          </button>
        )}
      </div>
    </div>
  );
}
