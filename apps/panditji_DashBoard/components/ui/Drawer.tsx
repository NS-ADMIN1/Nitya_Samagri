"use client";

// apps/panditji_DashBoard/components/ui/Drawer.tsx
//
// A panel that slides in from the right (order details). Same focus and
// Escape handling as Modal. Full width on phones.

import { useRef, type ReactNode } from "react";
import Icon from "./Icon";
import { useDialog } from "./Modal";

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Small label above the title, e.g. "Order details". */
  eyebrow?: string;
  children: ReactNode;
}

export default function Drawer({ open, onClose, title, eyebrow, children }: DrawerProps) {
  const panel = useRef<HTMLElement>(null);
  const onKeyDown = useDialog(open, onClose, panel);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50">
      <button type="button" aria-label="Close panel" tabIndex={-1} onClick={onClose} className="absolute inset-0 h-full w-full cursor-default bg-navy/50" />
      <aside
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="absolute inset-y-0 right-0 flex w-full max-w-[440px] flex-col gap-5 overflow-y-auto bg-white p-6 shadow-[-20px_0_60px_rgba(7,28,66,0.25)] outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {eyebrow && <span className="text-xs font-semibold uppercase tracking-[0.05em] text-muted">{eyebrow}</span>}
            <h2 className="mt-0.5 text-[22px] font-bold text-navy">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-mist text-navy hover:bg-line"
          >
            <Icon name="x" size={18} />
          </button>
        </div>
        {children}
      </aside>
    </div>
  );
}
