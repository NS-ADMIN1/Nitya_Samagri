"use client";

// apps/panditji_DashBoard/components/layout/PanditShell.tsx
//
// The frame around every signed-in page: sign-in check, sidebar (computer) or
// bottom bar (phone), the title bar, toasts, then the page's content.
// A page only has to do:
//
//   <PanditShell title="My Commissions" subtitle="Every order and what it earns you">
//     …page content…
//   </PanditShell>

import { useEffect, type ReactNode } from "react";
import { ApiError } from "../../lib/api";
import { getPanditSession } from "../../lib/panditAuth";
import { useMe } from "../../lib/profile";
import { SUPPORT } from "../../lib/theme";
import Notice from "../ui/Notice";
import { ToastProvider } from "../ui/Toast";
import MobileNav from "./MobileNav";
import RequireAuth, { useSignOut } from "./RequireAuth";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";

interface PanditShellProps {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}

export default function PanditShell(props: PanditShellProps) {
  return (
    <RequireAuth>
      <ToastProvider>
        <Frame {...props} />
      </ToastProvider>
    </RequireAuth>
  );
}

function Frame({ title, subtitle, actions, children }: PanditShellProps) {
  const { data: me, error } = useMe();
  const signOut = useSignOut();

  // The server refused the session (expired and could not be renewed, or
  // the account was switched off): sign out cleanly instead of showing errors.
  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) void signOut();
  }, [error, signOut]);

  // Until /pandit/me answers, show the name saved at sign-in.
  const saved = getPanditSession()?.user;
  const name = me?.name || saved?.name || "Pandit ji";
  const unread = me?.unreadNotifications || 0;

  return (
    <div className="flex min-h-screen bg-offwhite font-sans text-navy">
      <Sidebar unread={unread} />
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 px-4 pb-28 pt-5 sm:px-8 lg:pb-12 lg:pt-7">
          <Topbar
            title={title}
            subtitle={subtitle}
            actions={actions}
            name={name}
            panditCode={me?.panditCode || saved?.panditCode}
            photoUrl={me?.photoUrl}
            unread={unread}
          />
          {me && me.status !== "active" && (
            <Notice tone="warning">
              {me.status === "pending_approval"
                ? "Your account is waiting for approval by Nitya Samagri. Commissions start once it is approved."
                : "Your account is not active right now, so new orders do not earn commission."}{" "}
              For help, write to <a href={`mailto:${SUPPORT.email}`} className="font-semibold underline">{SUPPORT.email}</a>.
            </Notice>
          )}
          {children}
        </main>
      </div>
      <MobileNav unread={unread} />
    </div>
  );
}
