"use client";

// apps/panditji_DashBoard/app/profile/page.tsx
//
// My Profile: personal details, Bank & UPI, and verification & security.
// Open a tab directly with /profile?tab=bank or /profile?tab=verify (the
// "Update UPI ID" links on My Earnings do this).
// The "confirm your email" link lands here as /profile?email=verified (or
// expired / taken) and the result is shown at the top.
// Data: GET /pandit/profile, GET /pandit/payout-methods (lib/profile.ts).

import { useEffect, useState } from "react";
import PanditShell from "../../components/layout/PanditShell";
import BankUpiForm from "../../components/profile/BankUpiForm";
import PersonalForm from "../../components/profile/PersonalForm";
import ProfileCard from "../../components/profile/ProfileCard";
import VerificationList from "../../components/profile/VerificationList";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import Notice from "../../components/ui/Notice";
import Skeleton from "../../components/ui/Skeleton";
import Tabs from "../../components/ui/Tabs";
import { useMe, useProfile } from "../../lib/profile";

type Tab = "personal" | "bank" | "verify";

/** What the backend's email confirmation link reports (?email=…). */
const EMAIL_RESULT: Record<string, { tone: "success" | "warning" | "error"; text: string }> = {
  verified: { tone: "success", text: "Your new email address is confirmed. You can now sign in with it." },
  expired: { tone: "warning", text: "That confirmation link has expired or was replaced by a newer one. Save your email again to get a new link." },
  taken: { tone: "error", text: "That email address is already used by another account. Please use a different one." },
};

const TABS: { id: Tab; label: string }[] = [
  { id: "personal", label: "Personal details" },
  { id: "bank", label: "Bank & UPI" },
  { id: "verify", label: "Verification & security" },
];

export default function ProfilePage() {
  return (
    <PanditShell title="My Profile" subtitle="Your details, payout accounts and verification status.">
      <ProfileContent />
    </PanditShell>
  );
}

function ProfileContent() {
  const { data, error, isLoading, mutate } = useProfile();
  const { data: me } = useMe();
  const [tab, setTab] = useState<Tab>("personal");
  const [emailResult, setEmailResult] = useState<string | null>(null);

  // ?tab=bank opens Bank & UPI; ?email= is the result of the email link.
  // Read once from the address (no Suspense needed).
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const wanted = query.get("tab");
    if (wanted === "bank" || wanted === "verify" || wanted === "personal") setTab(wanted);
    const email = query.get("email");
    if (email && EMAIL_RESULT[email]) {
      setEmailResult(email);
      if (email === "verified") mutate();
    }
  }, [mutate]);

  const loading = isLoading && !data;

  return (
    <>
      {emailResult && <Notice tone={EMAIL_RESULT[emailResult].tone}>{EMAIL_RESULT[emailResult].text}</Notice>}
      {error && !data && (
        <Notice tone="error" action={<Button variant="ghost" size="sm" icon="refresh" onClick={() => mutate()}>Try again</Button>}>
          We could not load your profile. Check your internet connection and try again.
        </Notice>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)]">
        <ProfileCard profile={data?.profile} me={me} loading={loading} />

        <Card padded={false} className="min-w-0">
          <Tabs tabs={TABS} value={tab} onChange={setTab} label="Profile sections" idPrefix="profile" />
          <div role="tabpanel" id={`profile-panel-${tab}`} aria-labelledby={`profile-tab-${tab}`} className="p-5 sm:p-6">
            {tab === "personal" &&
              (data ? <PersonalForm profile={data.profile} /> : <div className="flex flex-col gap-4"><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-full" /><Skeleton className="h-24 w-full" /></div>)}
            {tab === "bank" && <BankUpiForm />}
            {tab === "verify" &&
              (data ? <VerificationList checks={data.verification} /> : <div className="flex flex-col gap-4"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>)}
          </div>
        </Card>
      </div>
    </>
  );
}