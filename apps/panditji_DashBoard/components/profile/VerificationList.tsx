"use client";

// apps/panditji_DashBoard/components/profile/VerificationList.tsx
//
// What Nitya Samagri has checked: mobile, email, PAN, bank, UPI and photo,
// each with its status (and the reason when a check failed). Also the
// "Sign out of other devices" button.

import { useState } from "react";
import Button from "../ui/Button";
import Icon, { type IconName } from "../ui/Icon";
import StatusBadge from "../ui/StatusBadge";
import { useToast } from "../ui/Toast";
import { logoutOtherDevices, type VerificationCheck } from "../../lib/profile";
import { verificationStatusMeta } from "../../lib/status";
import { formatDate } from "../../lib/format";

const ICON: Record<VerificationCheck["key"], IconName> = {
  mobile: "phone",
  email: "mail",
  pan: "file",
  bank: "bank",
  upi: "phone",
  photo: "camera",
};

const TONE = {
  verified: "bg-paid-soft text-paid",
  pending: "bg-saffron-soft text-saffron-ink",
  failed: "bg-danger-soft text-danger",
  not_added: "bg-mist text-slate",
};

export default function VerificationList({ checks }: { checks: VerificationCheck[] }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function signOutOthers() {
    setBusy(true);
    try {
      await logoutOtherDevices();
      toast("Signed out of all other devices");
    } catch (err) {
      toast(err instanceof Error ? err.message : "That did not work. Please try again.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col">
      <ul>
        {checks.map((c) => {
          const meta = verificationStatusMeta(c.status);
          return (
            <li key={c.key} className="flex items-center gap-3.5 border-b border-[#EEEFF2] py-3.5">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONE[c.status] || TONE.not_added}`}>
                <Icon name={ICON[c.key]} />
              </span>
              <div className="min-w-0 flex-1">
                <b className="font-semibold">{c.label}</b>
                <p className="text-[13px] text-slate">
                  {c.detail}
                  {c.status === "failed" && c.reason ? ` · ${c.reason}` : ""}
                  {c.updatedAt ? ` · ${formatDate(c.updatedAt)}` : ""}
                </p>
              </div>
              <StatusBadge tone={meta.tone}>{c.status === "verified" ? "Verified" : meta.label}</StatusBadge>
            </li>
          );
        })}
      </ul>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button variant="ghost" icon="logout" onClick={signOutOthers} loading={busy} loadingText="Signing out…">Sign out of other devices</Button>
        <span className="text-[13px] text-slate">Use this if you signed in on a phone you no longer have.</span>
      </div>
    </div>
  );
}
