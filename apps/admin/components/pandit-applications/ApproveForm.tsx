"use client";

// apps/admin/components/pandit-applications/ApproveForm.tsx
//
// Approve an application: optionally set the commission rate (empty = the
// programme's default rate), then create the Pandit. The Pandit gets a
// Pandit ID and QR code and can sign in straight away with their mobile.

import { useState, type FormEvent } from "react";
import Button from "../ui/Button";
import { Field, Input } from "../ui/Field";
import Notice, { errorMessage } from "../ui/Notice";
import { approveApplication, useDefaultRate, type ApproveResult, type PanditApplication } from "../../lib/panditApplications";

interface ApproveFormProps {
  application: PanditApplication;
  onDone: (result: ApproveResult) => void;
  onBack: () => void;
}

export default function ApproveForm({ application, onDone, onBack }: ApproveFormProps) {
  const defaultRate = useDefaultRate();
  const [rate, setRate] = useState("");
  const [rateError, setRateError] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const typed = rate.trim();
    const value = typed === "" ? undefined : Number(typed);
    if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > 50)) {
      setRateError("Enter a rate from 0 to 50, or leave it empty.");
      return;
    }
    setRateError("");
    setSaving(true);
    try {
      onDone(await approveApplication(application.id, value));
    } catch (err) {
      setError(errorMessage(err, "this application"));
      setSaving(false);
    }
  };

  const defaultText = defaultRate !== undefined ? `${defaultRate}%` : "the programme rate";

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3 rounded-xl border border-line bg-offwhite p-3.5">
      <p className="text-sm text-navy">
        Approve <b>{application.name}</b>? This creates their Pandit account with a Pandit ID and QR code. They can sign in
        straight away with the mobile number they applied with.
      </p>
      <Field
        id="approve-rate"
        label="Commission rate"
        helper={`Leave empty to use ${defaultText}. You can change it later; a change applies to new orders only.`}
        error={rateError || undefined}
      >
        <Input
          id="approve-rate"
          prefix="%"
          inputMode="decimal"
          placeholder={defaultRate !== undefined ? String(defaultRate) : ""}
          value={rate}
          invalid={!!rateError}
          onChange={(e) => {
            setRate(e.target.value.replace(/[^\d.]/g, "").slice(0, 5));
            setRateError("");
          }}
        />
      </Field>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex gap-2">
        <Button type="submit" icon="check" loading={saving} fullWidth>
          Approve and create Pandit
        </Button>
        <Button variant="ghost" onClick={onBack} disabled={saving}>
          Back
        </Button>
      </div>
    </form>
  );
}
