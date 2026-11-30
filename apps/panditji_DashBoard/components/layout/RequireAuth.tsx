"use client";

// apps/panditji_DashBoard/components/layout/RequireAuth.tsx
//
// Gates a page behind sign-in (PanditShell already does this for every
// page that uses it). Sends the visitor to /login when there is no session.
// The session is only checked for presence here; the API checks the token
// on every request, and PanditShell signs the Pandit out if it is refused.
//
// Also exports useSignOut(), used by the sidebar and the phone menu.

import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { mutate } from "swr";
import { isPanditAuthed, logoutPandit } from "../../lib/panditAuth";

export default function RequireAuth({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [status, setStatus] = useState<"checking" | "authed" | "redirecting">("checking");

  useEffect(() => {
    if (isPanditAuthed()) {
      setStatus("authed");
    } else {
      setStatus("redirecting");
      router.replace("/login");
    }
  }, [router]);

  if (status !== "authed") {
    return (
      <div role="status" className="flex min-h-screen items-center justify-center bg-offwhite font-sans text-sm text-slate">
        {status === "checking" ? "Checking your sign-in…" : "Taking you to the sign-in page…"}
      </div>
    );
  }

  return <>{children}</>;
}

/**
 * Signs out on the server and this device, forgets every cached screen (so
 * the next person on this phone never sees this Pandit's numbers), then
 * goes to the sign-in page.
 */
export function useSignOut(): () => Promise<void> {
  const router = useRouter();
  return useCallback(async () => {
    await logoutPandit();
    await mutate(() => true, undefined, { revalidate: false });
    router.replace("/login");
  }, [router]);
}
