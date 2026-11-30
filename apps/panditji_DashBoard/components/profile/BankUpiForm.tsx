"use client";

// apps/panditji_DashBoard/components/profile/BankUpiForm.tsx
//
// Bank account and UPI ID for payouts. Saved details are shown masked and
// are never sent back to the browser in full. Every change is verified by
// Nitya Samagri before money is sent; until then payouts keep going to the
// current verified account.

import { useState, type FormEvent } from "react";
import Button from "../ui/Button";
import { Field, Input } from "../ui/Field";
import Icon from "../ui/Icon";
import Notice from "../ui/Notice";
import Skeleton from "../ui/Skeleton";
import StatusBadge from "../ui/StatusBadge";
import { useToast } from "../ui/Toast";
import { IFSC_PATTERN, UPI_PATTERN, submitBankAccount, submitUpi, usePayoutMethods, type PayoutMethod } from "../../lib/profile";
import { verificationStatusMeta } from "../../lib/status";
import { formatDate } from "../../lib/format";

function MethodStatus({ m }: { m?: PayoutMethod }) {
  if (!m) return <StatusBadge tone="neutral">Not added</StatusBadge>;
  const meta = verificationStatusMeta(m.status);
  return <StatusBadge tone={meta.tone}>{m.status === "verified" && m.verifiedAt ? `Verified on ${formatDate(m.verifiedAt)}` : meta.label}</StatusBadge>;
}

function BankSection({ bank }: { bank?: PayoutMethod }) {
  const toast = useToast();
  const [open, setOpen] = useState(!bank);
  const [holder, setHolder] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [acc, setAcc] = useState("");
  const [acc2, setAcc2] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (holder.trim().length < 3) return setError("Enter the account holder name exactly as in your bank passbook.");
    if (!IFSC_PATTERN.test(ifsc)) return setError("IFSC should look like SBIN0001234 (11 characters).");
    if (acc.length < 9) return setError("The account number looks too short.");
    if (acc !== acc2) return setError("The two account numbers do not match.");
    setSaving(true);
    setError("");
    try {
      await submitBankAccount({ accountHolder: holder.trim(), accountNumber: acc, ifsc });
      setOpen(false);
      setHolder(""); setIfsc(""); setAcc(""); setAcc2("");
      toast("Bank account sent for verification");
    } catch (err) {
      setError(err instanceof Error ? err.message : "We could not save the bank account. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="bank-title" className="flex flex-col gap-4 rounded-2xl border border-line p-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3 id="bank-title" className="flex items-center gap-2.5 font-semibold"><Icon name="bank" />Bank account</h3>
        <MethodStatus m={bank} />
      </div>
      {bank && (
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-xs font-semibold uppercase tracking-[0.05em] text-muted">Account holder</dt><dd className="font-semibold">{bank.holderName || "—"}</dd></div>
          <div><dt className="text-xs font-semibold uppercase tracking-[0.05em] text-muted">Bank</dt><dd className="font-semibold">{bank.bankName || "—"}</dd></div>
          <div><dt className="text-xs font-semibold uppercase tracking-[0.05em] text-muted">Account number</dt><dd className="num font-semibold">•••• •••• {bank.accountLast4 || "••••"}</dd></div>
          <div><dt className="text-xs font-semibold uppercase tracking-[0.05em] text-muted">IFSC</dt><dd className="font-semibold">{bank.ifsc || "—"}</dd></div>
        </dl>
      )}
      {bank?.status === "failed" && bank.reason && <Notice tone="error">{bank.reason}</Notice>}
      {bank?.status === "pending" && <Notice tone="info">We are checking this account. Payouts continue to your last verified account until then.</Notice>}

      {open ? (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4 border-t border-dashed border-line pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="bk-holder" label="Account holder name">
              <Input id="bk-holder" autoComplete="off" value={holder} onChange={(e) => { setHolder(e.target.value); setError(""); }} />
            </Field>
            <Field id="bk-ifsc" label="IFSC" helper="Printed on your cheque book or passbook">
              <Input id="bk-ifsc" autoComplete="off" placeholder="e.g. SBIN0001234" value={ifsc} onChange={(e) => { setIfsc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11)); setError(""); }} />
            </Field>
            <Field id="bk-acc" label="Account number">
              <Input id="bk-acc" inputMode="numeric" autoComplete="off" value={acc} onChange={(e) => { setAcc(e.target.value.replace(/\D/g, "").slice(0, 18)); setError(""); }} />
            </Field>
            <Field id="bk-acc2" label="Re-enter account number">
              <Input id="bk-acc2" inputMode="numeric" autoComplete="off" value={acc2} onPaste={(e) => e.preventDefault()} onChange={(e) => { setAcc2(e.target.value.replace(/\D/g, "").slice(0, 18)); setError(""); }} />
            </Field>
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <div className="flex flex-wrap gap-2.5">
            <Button type="submit" variant="gold" loading={saving} loadingText="Sending…">Submit for verification</Button>
            {bank && <Button variant="ghost" onClick={() => { setOpen(false); setError(""); }} disabled={saving}>Cancel</Button>}
          </div>
        </form>
      ) : (
        <Button variant="ghost" icon="edit" onClick={() => setOpen(true)} className="self-start">Change bank account</Button>
      )}
    </section>
  );
}

function UpiSection({ upi }: { upi?: PayoutMethod }) {
  const toast = useToast();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const failed = upi?.status === "failed";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!UPI_PATTERN.test(value.trim())) return setError("Enter a valid UPI ID, for example name@okhdfcbank.");
    setSaving(true);
    setError("");
    try {
      await submitUpi(value);
      setValue("");
      toast("UPI ID sent for verification");
    } catch (err) {
      setError(err instanceof Error ? err.message : "We could not save the UPI ID. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="upi-title" className={`flex flex-col gap-4 rounded-2xl border p-5 ${failed ? "border-danger-line bg-[#FFFAF9]" : "border-line"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3 id="upi-title" className="flex items-center gap-2.5 font-semibold"><Icon name="phone" />UPI ID</h3>
        <MethodStatus m={upi} />
      </div>
      {upi && <p className="font-semibold">{upi.upiId || upi.label}</p>}
      {failed && (
        <Notice tone="error">
          {upi?.reason || "This UPI ID could not be verified."} Enter a UPI ID registered in your own name.
        </Notice>
      )}
      <form onSubmit={submit} noValidate className="flex flex-col gap-2">
        <Field id="upi-id" label={upi ? "New UPI ID" : "UPI ID"} error={error || undefined}>
          <div className="flex flex-wrap gap-2">
            <Input id="upi-id" placeholder="name@bank" autoComplete="off" value={value} invalid={!!error} className="min-w-[220px] flex-1" onChange={(e) => { setValue(e.target.value); setError(""); }} />
            <Button type="submit" variant="gold" loading={saving} loadingText="Sending…">Verify UPI ID</Button>
          </div>
        </Field>
      </form>
    </section>
  );
}

export default function BankUpiForm() {
  const { data, isLoading, error } = usePayoutMethods();
  const methods = data?.methods || [];
  const bank = methods.find((m) => m.type === "bank");
  const upi = methods.find((m) => m.type === "upi");

  if (isLoading && !data) return <div className="flex flex-col gap-4"><Skeleton className="h-40 w-full rounded-2xl" /><Skeleton className="h-32 w-full rounded-2xl" /></div>;
  if (error && !data) return <Notice tone="error">We could not load your payout details. Please refresh the page.</Notice>;

  return (
    <div className="flex flex-col gap-5">
      <Notice tone="info" icon="shield">
        Bank and UPI details are stored securely and shown only in part. Every change is verified by Nitya Samagri before money is sent.
        Until then, payouts go to your last verified account.
      </Notice>
      <BankSection bank={bank} />
      <UpiSection upi={upi} />
    </div>
  );
}
