"use client";

// apps/panditji_DashBoard/components/earnings/PayoutMethods.tsx
//
// The bank account and UPI ID payouts go to, with their verification
// status. Details are masked. Changes are made on My Profile → Bank & UPI.

import Link from "next/link";
import Button from "../ui/Button";
import Card, { CardHeader } from "../ui/Card";
import Icon from "../ui/Icon";
import Notice from "../ui/Notice";
import Skeleton from "../ui/Skeleton";
import StatusBadge from "../ui/StatusBadge";
import { usePayoutMethods, type PayoutMethod } from "../../lib/profile";
import { verificationStatusMeta } from "../../lib/status";

function MethodRow({ m }: { m: PayoutMethod }) {
  const meta = verificationStatusMeta(m.status);
  const failed = m.status === "failed";
  return (
    <li className={`flex items-start gap-3 rounded-xl border p-3.5 ${failed ? "border-danger-line bg-[#FFFAF9]" : "border-line"}`}>
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${failed ? "bg-danger-soft text-danger" : "bg-[#E9EDF5] text-navy"}`}>
        <Icon name={m.type === "bank" ? "bank" : "phone"} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <b className="truncate">{m.type === "upi" ? `UPI · ${m.label}` : m.label}</b>
        {m.type === "bank" && (m.holderName || m.ifsc) && (
          <span className="text-[13px] text-slate">{[m.holderName, m.ifsc && `IFSC ${m.ifsc}`].filter(Boolean).join(" · ")}</span>
        )}
        {failed && m.reason && <span className="text-[13px] text-slate">{m.reason}</span>}
        <span className="mt-1.5 flex flex-wrap items-center gap-2">
          <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
          {m.isDefault && <StatusBadge tone="neutral" dot={false}>Default</StatusBadge>}
          {failed && (
            <Link href="/profile?tab=bank" className="text-[13px] font-semibold underline">
              Update {m.type === "upi" ? "UPI ID" : "bank account"}
            </Link>
          )}
        </span>
      </div>
    </li>
  );
}

export default function PayoutMethods() {
  const { data, error, isLoading } = usePayoutMethods();
  const methods = data?.methods || [];

  return (
    <Card as="section" aria-labelledby="methods-title" className="flex flex-col gap-3.5">
      <CardHeader id="methods-title" title="Payout methods" action={<Button variant="quiet" size="sm" href="/profile?tab=bank">Manage</Button>} />
      {isLoading && !data ? (
        <div className="flex flex-col gap-3"><Skeleton className="h-20 w-full rounded-xl" /><Skeleton className="h-20 w-full rounded-xl" /></div>
      ) : error && !data ? (
        <Notice tone="error">We could not load your payout methods.</Notice>
      ) : methods.length === 0 ? (
        <Notice tone="warning" action={<Button variant="gold" size="sm" href="/profile?tab=bank">Add</Button>}>
          Add a bank account or UPI ID so Nitya Samagri can pay you.
        </Notice>
      ) : (
        <ul className="flex flex-col gap-3">
          {methods.map((m) => <MethodRow key={m.id} m={m} />)}
        </ul>
      )}
      <p className="text-[12.5px] text-slate">
        For your safety, any change to bank or UPI details is verified by Nitya Samagri before the next payout.
      </p>
    </Card>
  );
}
