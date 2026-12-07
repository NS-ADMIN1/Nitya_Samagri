"use client";

// apps/admin/components/pandit-applications/ApplicationPanel.tsx
//
// One application, beside the list: who they are, what they perform, where
// they serve, and — while it is waiting — Approve or Decline. Loads
// GET /admin/pandits/applications/:id for who reviewed it and the Pandit ID.
//
// After approving, the panel shows the new Pandit ID (and anything that
// didn't work, e.g. the email confirmation) until it is closed.

import { useEffect, useState, type ReactNode } from "react";
import useSWR from "swr";
import Button from "../ui/Button";
import Card from "../ui/Card";
import Icon from "../ui/Icon";
import Notice, { errorMessage } from "../ui/Notice";
import StatusPill from "../ui/StatusPill";
import ApplicantPhoto from "./ApplicantPhoto";
import ApproveForm from "./ApproveForm";
import DeclineForm from "./DeclineForm";
import { formatDateTime } from "../../lib/format";
import {
  APPLICATION_STATUS,
  applicationFetcher,
  applicationUrl,
  showPhone,
  type ApproveResult,
  type PanditApplication,
} from "../../lib/panditApplications";

interface ApplicationPanelProps {
  /** The row that was opened; shown straight away while the full record loads. */
  summary: PanditApplication;
  onClose: () => void;
}

type Mode = "view" | "approve" | "decline";

function SectionTitle({ children }: { children: string }) {
  return <h3 className="mb-2 font-sans text-[13px] font-semibold text-navy">{children}</h3>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1 text-sm">
      <span className="text-slate">{label}</span>
      <span className="text-right font-medium">{children}</span>
    </div>
  );
}

function Chips({ values }: { values: string[] }) {
  if (!values.length) return <p className="text-sm text-slate">—</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {values.map((v) => (
        <span key={v} className="rounded-full bg-mist px-2.5 py-1 text-[13px] text-navy">
          {v}
        </span>
      ))}
    </div>
  );
}

export default function ApplicationPanel({ summary, onClose }: ApplicationPanelProps) {
  const { data: detail, error: loadError } = useSWR(applicationUrl(summary.id), applicationFetcher, { shouldRetryOnError: false });
  const [mode, setMode] = useState<Mode>("view");
  const [approved, setApproved] = useState<ApproveResult | null>(null);

  // Start clean whenever a different application is opened.
  useEffect(() => {
    setMode("view");
    setApproved(null);
  }, [summary.id]);

  const a = approved?.application || detail || summary;
  const status = APPLICATION_STATUS[a.status];
  const address = [a.address, a.city, a.state].filter(Boolean).join(", ");

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <ApplicantPhoto name={a.name} url={a.photoUrl} size={56} />
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-[0.06em] text-slate">Application</div>
            <div className="truncate text-lg font-bold tracking-[-0.01em] text-navy">{a.name}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusPill tone={status.tone}>{status.label}</StatusPill>
          <button
            type="button"
            aria-label="Close application"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-[10px] text-slate hover:bg-mist"
          >
            <Icon name="close" />
          </button>
        </div>
      </div>

      {/* ── Actions / result ───────────────────────────────────────────── */}
      <div className="mt-4 flex flex-col gap-2.5">
        {approved ? (
          <div role="status" className="flex flex-col gap-2 rounded-xl border border-[#BFE3CB] bg-[#E1F2E7] p-3.5 text-sm text-[#1A6337]">
            <span className="flex items-center gap-2 font-semibold">
              <Icon name="check" size={17} strokeWidth={2.4} />
              Approved · Pandit ID {approved.pandit.panditCode}
            </span>
            <span className="text-navy">
              {approved.pandit.name} can sign in now at panditji.nityasamagri.in with {showPhone(a.phone)}.
              {approved.pandit.commissionRate !== undefined && ` Commission rate: ${approved.pandit.commissionRate}%.`}
            </span>
          </div>
        ) : null}
        {approved?.warnings.map((w) => (
          <Notice key={w} tone="warning">
            {w}
          </Notice>
        ))}

        {a.status === "pending" && !approved && (
          <>
            {mode === "approve" && <ApproveForm application={a} onDone={setApproved} onBack={() => setMode("view")} />}
            {mode === "decline" && <DeclineForm application={a} onDone={() => setMode("view")} onBack={() => setMode("view")} />}
            {mode === "view" && (
              <div className="flex gap-2.5">
                <Button icon="check" onClick={() => setMode("approve")} fullWidth>
                  Approve
                </Button>
                <Button variant="danger" onClick={() => setMode("decline")}>
                  Decline
                </Button>
              </div>
            )}
          </>
        )}

        {a.status !== "pending" && !approved && (
          <div className="rounded-xl border border-line bg-offwhite p-3.5 text-sm">
            <span className="font-semibold">
              {a.status === "approved" ? "Approved" : "Declined"}
              {a.reviewedAt ? ` · ${formatDateTime(a.reviewedAt)}` : ""}
              {a.reviewedBy ? ` · by ${a.reviewedBy}` : ""}
            </span>
            {a.status === "approved" && a.panditCode && <span className="mt-1 block text-slate">Pandit ID {a.panditCode}</span>}
            {a.status === "declined" && a.reason && (
              <span className="mt-1.5 block text-navy">
                <span className="block text-xs text-slate">Reason the Pandit sees</span>
                {a.reason}
              </span>
            )}
          </div>
        )}
      </div>

      <hr className="my-4 border-0 border-t border-line" />

      {/* ── Contact ────────────────────────────────────────────────────── */}
      <SectionTitle>Contact</SectionTitle>
      <div className="flex flex-col gap-2 text-sm">
        <div className="flex items-center gap-2.5">
          <Icon name="phone" size={17} className="text-slate" />
          <a href={`tel:${a.phone}`} className="font-medium text-navy underline">
            {showPhone(a.phone)}
          </a>
          <span className="text-xs text-slate">· verified with OTP</span>
        </div>
        {a.email && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <Icon name="mail" size={17} className="text-slate" />
            <a href={`mailto:${a.email}`} className="break-all font-medium text-navy underline">
              {a.email}
            </a>
            <span className="text-xs text-slate">· not verified; a confirm link is sent after approval</span>
          </div>
        )}
        <div className="flex items-start gap-2.5">
          <Icon name="pin" size={17} className="mt-0.5 text-slate" />
          <span>
            {address} {a.pin}
          </span>
        </div>
      </div>

      <hr className="my-4 border-0 border-t border-line" />

      {/* ── About ──────────────────────────────────────────────────────── */}
      <SectionTitle>About</SectionTitle>
      <Row label="Experience">
        {a.experienceYears} {a.experienceYears === 1 ? "year" : "years"}
      </Row>
      <Row label="Applied">{formatDateTime(a.appliedAt)}</Row>
      <Row label="Photo">{a.photoUrl ? "Sent — goes to the photo check after approval" : "Not sent"}</Row>
      {a.bio && <p className="mt-2 rounded-[10px] bg-mist px-3 py-2 text-[13px] text-navy">{a.bio}</p>}

      <div className="mt-3.5">
        <SectionTitle>{`Languages (${a.languages.length})`}</SectionTitle>
        <Chips values={a.languages} />
      </div>
      <div className="mt-3.5">
        <SectionTitle>{`Poojas and sanskars (${a.specializations.length})`}</SectionTitle>
        <Chips values={a.specializations} />
      </div>

      {loadError && (
        <div className="mt-4">
          <Notice tone="error">{errorMessage(loadError, "this application")}</Notice>
        </div>
      )}
    </Card>
  );
}
