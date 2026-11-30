"use client";

// apps/panditji_DashBoard/components/ui/Modal.tsx
//
// A centred pop-up (the withdrawal form). While open it keeps keyboard focus
// inside, closes on Escape, stops the page behind from scrolling, and puts
// focus back where it was when it closes. Drawer.tsx uses the same hook.

import { useEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import Icon from "./Icon";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Focus handling shared by Modal and Drawer. Returns the onKeyDown for the panel. */
export function useDialog(open: boolean, onClose: () => void, panel: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const first = panel.current?.querySelector<HTMLElement>(FOCUSABLE);
    (first || panel.current)?.focus();
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [open, panel]);

  return function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab" || !panel.current) return;
    const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Hide the title row (e.g. a success screen with its own heading). */
  hideHeader?: boolean;
}

export default function Modal({ open, onClose, title, children, hideHeader = false }: ModalProps) {
  const panel = useRef<HTMLDivElement>(null);
  const onKeyDown = useDialog(open, onClose, panel);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/50 p-5">
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="flex max-h-[calc(100vh-40px)] w-full max-w-[480px] flex-col gap-4 overflow-y-auto rounded-[18px] bg-white p-6 shadow-[0_20px_60px_rgba(7,28,66,0.3)] outline-none"
      >
        {!hideHeader && (
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-semibold text-navy">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-mist text-navy hover:bg-line"
            >
              <Icon name="x" size={18} />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
