"use client";

// apps/panditji_DashBoard/components/ui/Toast.tsx
//
// Short confirmations that disappear on their own ("Referral link copied",
// "Profile saved"). PanditShell wraps every page in <ToastProvider>; any
// component then calls:
//   const toast = useToast();
//   toast("Referral link copied");
//   toast("Could not save. Please try again.", "error");

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Icon from "./Icon";

type ToastTone = "success" | "error";
type ShowToast = (message: string, tone?: ToastTone) => void;

const ToastContext = createContext<ShowToast>(() => {});

export function useToast(): ShowToast {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; tone: ToastTone } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback<ShowToast>((message, tone = "success") => {
    setToast({ message, tone });
    if (timer.current) clearTimeout(timer.current);
    // Errors stay a little longer so they can be read.
    timer.current = setTimeout(() => setToast(null), tone === "error" ? 5000 : 2600);
  }, []);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-24 z-[60] flex justify-end sm:inset-x-auto sm:bottom-6 sm:right-6">
        {toast && (
          <div
            role={toast.tone === "error" ? "alert" : "status"}
            className={`pointer-events-auto flex max-w-[420px] items-center gap-2.5 rounded-xl px-4 py-3.5 text-sm font-medium shadow-[0_10px_30px_rgba(7,28,66,0.25)] ${
              toast.tone === "error" ? "bg-danger text-white" : "bg-navy text-white"
            }`}
          >
            <Icon name={toast.tone === "error" ? "alert" : "checkCircle"} className={toast.tone === "error" ? "text-white" : "text-gold"} />
            <span>{toast.message}</span>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
