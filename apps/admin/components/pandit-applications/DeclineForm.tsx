"use client";

// apps/admin/components/pandit-applications/DeclineForm.tsx
//
// Decline an application. The reason is required: the applicant sees it when
// they try to sign in to the Pandit Dashboard, so write it to them.

import { useState, type FormEvent } from "react";
import Button from "../ui/Button";
import { Field, Textarea } from "../ui/Field";
import Notice, { errorMessage } from "../ui/Notice";
import { declineApplication, type PanditApplication } from "../../lib/panditApplications";

const MIN = 3;
const MAX = 300;

/** Common reasons, to start from (they can be edited before sending). */
const QUICK_REASONS = [
  "We could not reach you on this mobile number. Please call us so we can complete your application.",
  "We are not adding new Pandit partners in your city yet. We will contact you when we do.",
  "Some of your details could not be confirmed. Please contact us to talk it through.",
];

interface DeclineFormProps {
  application: PanditApplication;
  onDone: (application: PanditApplication) => void;
  onBack: () => void;
}

export default function DeclineForm({ application, onDone, onBack }: DeclineFormProps) {
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (reason.trim().length < MIN) {
      setReasonError("Write the reason the Pandit will see.");
      return;
    }
    setReasonError("");
    setSaving(true);
    try {
      onDone(await declineApplication(application.id, reason));
    } catch (err) {
      setError(errorMessage(err, "this application"));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3 rounded-xl border border-danger-line bg-danger-soft p-3.5">
      <p className="text-sm text-navy">
        Decline <b>{application.name}</b>? They will see your reason when they try to sign in. Their number can't apply again by itself —
        they would contact you.
      </p>

      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-semibold text-navy">Start from a common reason</span>
        <div className="flex flex-col gap-1.5">
          {QUICK_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setReason(r);
                setReasonError("");
              }}
              className="min-h-[44px] rounded-[10px] border border-line bg-white px-3 py-2 text-left text-[13px] text-navy hover:border-navy"
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      <Field
        id="decline-reason"
        label="Reason the Pandit will see"
        helper={`${reason.trim().length} / ${MAX}`}
        error={reasonError || undefined}
      >
        <Textarea
          id="decline-reason"
          rows={3}
          maxLength={MAX}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setReasonError("");
          }}
        />
      </Field>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="flex gap-2">
        <Button type="submit" variant="danger" loading={saving} fullWidth>
          Decline application
        </Button>
        <Button variant="ghost" onClick={onBack} disabled={saving}>
          Back
        </Button>
      </div>
    </form>
  );
}
