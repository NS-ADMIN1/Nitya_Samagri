"use client";

// apps/panditji_DashBoard/components/earnings/WithdrawModal.tsx
//
// "Withdraw money": amount (with quick picks), where to send it (verified
// accounts only), then a confirmation with the request ID. The backend
// checks the amount and the account again before accepting.

import { useEffect, useState } from "react";
import Button from "../ui/Button";
import { Field, Input } from "../ui/Field";
import Icon from "../ui/Icon";
import Modal from "../ui/Modal";
import Notice from "../ui/Notice";
import StatusBadge from "../ui/StatusBadge";
import { requestWithdrawal, withdrawalError, type Payout, type PayoutRules } from "../../lib/earnings";
import type { PayoutMethod } from "../../lib/profile";
import { verificationStatusMeta } from "../../lib/status";
import { formatDate, formatINR, plural } from "../../lib/format";

interface WithdrawModalProps {
  open: boolean;
  onClose: () => void;
  available: number;
  rules: PayoutRules;
  methods: PayoutMethod[];
}

export default function WithdrawModal({ open, onClose, available, rules, methods }: WithdrawModalProps) {
  const usable = methods.filter((m) => m.status === "verified");
  const preferred = usable.find((m) => m.isDefault) || usable[0];

  const [amount, setAmount] = useState(String(available));
  const [methodId, setMethodId] = useState(preferred?.id || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Payout | null>(null);

  // Start fresh each time the form opens.
  useEffect(() => {
    if (!open) return;
    setAmount(String(available));
    setMethodId(preferred?.id || "");
    setError("");
    setBusy(false);
    setDone(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const n = parseInt(amount || "0", 10) || 0;
  const quick = Array.from(new Set([rules.minWithdrawal, 1000, 2000].filter((v) => v < available))).concat(available);

  async function submit() {
    const problem = withdrawalError(n, available, rules.minWithdrawal);
    if (problem) return setError(problem);
    if (!methodId) return setError("Add and verify a bank account or UPI ID first.");
    setBusy(true);
    setError("");
    try {
      setDone(await requestWithdrawal(n, methodId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "We could not send your request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={done ? "Request sent" : "Withdraw money"} hideHeader={!!done}>
      {done ? (
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-paid-soft text-paid">
            <Icon name="check" size={30} />
          </span>
          <h2 className="font-display text-2xl font-semibold">Request sent</h2>
          <p className="text-slate">We will send the money to your account and let you know when it is processed.</p>
          <dl className="w-full rounded-xl border border-line px-4 py-1 text-left text-[13.5px]">
            <div className="flex justify-between gap-3 border-b border-[#EEEFF2] py-2.5"><dt className="text-slate">Request ID</dt><dd className="font-semibold">{done.code}</dd></div>
            <div className="flex justify-between gap-3 border-b border-[#EEEFF2] py-2.5"><dt className="text-slate">Amount</dt><dd className="num font-semibold">{formatINR(done.amount)}</dd></div>
            <div className="flex justify-between gap-3 border-b border-[#EEEFF2] py-2.5"><dt className="text-slate">To</dt><dd className="font-semibold">{done.methodLabel}</dd></div>
            <div className="flex justify-between gap-3 py-2.5"><dt className="text-slate">Expected by</dt><dd className="font-semibold">{done.expectedBy ? formatDate(done.expectedBy) : `within ${plural(rules.processingDays, "working day")}`}</dd></div>
          </dl>
          <Button variant="primary" fullWidth onClick={onClose}>Done</Button>
        </div>
      ) : (
        <>
          <Notice tone="info" icon="wallet">
            Available to withdraw: <b>{formatINR(available)}</b> · minimum {formatINR(rules.minWithdrawal)}
          </Notice>

          <Field id="withdraw-amount" label="Amount" error={error || undefined}>
            <Input
              id="withdraw-amount"
              prefix="₹"
              inputMode="numeric"
              large
              invalid={!!error}
              value={amount}
              onChange={(e) => { setAmount(e.target.value.replace(/\D/g, "").slice(0, 7)); setError(""); }}
            />
          </Field>
          <div role="group" aria-label="Quick amounts" className="flex flex-wrap gap-2">
            {quick.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => { setAmount(String(v)); setError(""); }}
                className="h-9 rounded-full border border-field bg-white px-3.5 text-[13px] font-medium hover:border-navy"
              >
                {v === available ? `Full ${formatINR(v)}` : formatINR(v)}
              </button>
            ))}
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-xs font-semibold uppercase tracking-[0.05em] text-muted">Send to</legend>
            {methods.map((m) => {
              const ok = m.status === "verified";
              const meta = verificationStatusMeta(m.status);
              const on = methodId === m.id;
              return (
                <label
                  key={m.id}
                  className={`flex items-center gap-3 rounded-xl p-3 ${ok ? "cursor-pointer" : "cursor-not-allowed opacity-60"} ${on ? "border-2 border-navy" : "border border-line"}`}
                >
                  <input type="radio" name="withdraw-method" value={m.id} checked={on} disabled={!ok} onChange={() => setMethodId(m.id)} className="h-[18px] w-[18px] accent-navy" />
                  <span className="min-w-0 flex-1">
                    <b className="block truncate">{m.type === "upi" ? `UPI · ${m.label}` : m.label}</b>
                    <span className="text-[13px] text-slate">{ok ? (m.type === "bank" ? "Verified bank account" : "Verified UPI ID") : "Fix verification on My Profile to use this"}</span>
                  </span>
                  <StatusBadge tone={meta.tone}>{ok ? "Verified" : meta.label}</StatusBadge>
                </label>
              );
            })}
          </fieldset>

          <Button variant="gold" size="lg" fullWidth onClick={submit} loading={busy} loadingText="Sending request…" disabled={!usable.length}>
            {n ? `Withdraw ${formatINR(n)}` : "Withdraw"}
          </Button>
          <p className="text-[12.5px] text-slate">
            Nitya Samagri checks every request before paying. Processed within {plural(rules.processingDays, "working day")}; you get a notification when it is done.
          </p>
        </>
      )}
    </Modal>
  );
}
