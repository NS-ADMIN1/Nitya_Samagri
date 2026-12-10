"use client";

// apps/admin/components/help-chats/CustomerOrderPanel.tsx
//
// The right-hand column of the inbox: who the customer is, the order the
// chat is about (read from the main backend, GET /orders/:orderId), the
// chat's priority, and any return or refund requests the assistant raised.
//
// Deciding a request records the decision and tells the customer in the chat.
//   • Approving a REFUND request sends the money back straight away, through
//     the payment gateway (the staff member needs the right to refund).
//   • Approving a RETURN request sends no money. Once the item is back, the
//     "Send refund" button on the approved request sends it.
//   • An order paid in cash cannot be refunded from here: the team sends the
//     money by hand and marks the order Refunded on the Orders page.

import { useState } from "react";
import useSWR from "swr";
import { formatDateTime, formatINR } from "../../lib/format";
import {
  customerLabel,
  decideRequest,
  PRIORITY_META,
  refundRequest,
  REQUEST_META,
  setPriority,
  type ChatDetail,
  type ChatPriority,
  type ChatRequest,
} from "../../lib/helpChats";
import { orderDetailFetcher, paymentLabel } from "../../lib/orders";
import { orderStatusMeta } from "../../lib/orderStatus";
import Button from "../ui/Button";
import Card from "../ui/Card";
import Notice, { errorMessage } from "../ui/Notice";
import StatusPill from "../ui/StatusPill";

interface CustomerOrderPanelProps {
  detail: ChatDetail;
  onChanged: () => void;
}

function SectionTitle({ children }: { children: string }) {
  return <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate">{children}</h3>;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 py-0.5 text-sm">
      <span className="text-slate">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

function OrderSummary({ orderId }: { orderId: string }) {
  const { data: order, error } = useSWR(`/api/v1/orders/${encodeURIComponent(orderId)}`, orderDetailFetcher, {
    shouldRetryOnError: false,
  });

  if (error) return <p className="text-sm text-slate">{errorMessage(error, "this order")}</p>;
  if (!order) return <p className="text-sm text-slate">Loading order…</p>;

  const status = orderStatusMeta(order.status);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 pb-1">
        <span className="text-sm font-semibold">{order.orderId}</span>
        <StatusPill tone={status.tone}>{status.label}</StatusPill>
      </div>
      <Row label="Total" value={formatINR(order.total)} />
      <Row label="Payment" value={paymentLabel(order)} />
      <Row label="Items" value={String(order.items?.length || 0)} />
      {order.courierName && <Row label="Courier" value={order.courierName} />}
      {order.trackingNo && <Row label="AWB" value={order.trackingNo} />}
      <Row label="Placed" value={formatDateTime(order.createdAt)} />
      <Button variant="ghost" size="sm" href={`/orders?open=${encodeURIComponent(order.orderId)}`} className="mt-2 self-start">
        Open order
      </Button>
    </div>
  );
}

const AMOUNT_HINT = "Leave the amount empty to refund everything that was paid.";

/** The refund amount box: empty means "everything"; anything else must be a number above 0. */
function readAmount(text: string): { amount?: number; error?: string } {
  if (!text.trim()) return {};
  const amount = Number(text);
  return amount > 0 ? { amount } : { error: "Enter a refund amount above 0, or leave it empty." };
}

function AmountInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <>
      <label htmlFor={id} className="sr-only">
        Refund amount in rupees (optional)
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min="0"
        step="0.01"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Refund amount ₹ (optional)"
        className="h-10 rounded-[10px] border border-field px-3 text-sm text-navy outline-none placeholder:text-slate focus:border-navy"
      />
    </>
  );
}

/** What happened to the money, once it has been dealt with. */
function refundLine(request: ChatRequest): string {
  const refund = request.refund;
  if (!refund) return "";
  const who = `${refund.by ? ` by ${refund.by}` : ""}${refund.at ? ` · ${formatDateTime(refund.at)}` : ""}`;
  if (refund.status === "sent") return `Refund of ${formatINR(refund.amount || 0)} sent${who}`;
  if (refund.status === "already_refunded") return "This order had already been refunded — no money was sent again.";
  return "Paid in cash — no money was sent. Refund by UPI or bank transfer, then mark the order Refunded on the order page.";
}

function RequestCard({ request, onChanged }: { request: ChatRequest; onChanged: () => void }) {
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState<null | "approved" | "rejected" | "refund">(null);
  const [error, setError] = useState("");
  const meta = REQUEST_META[request.status];
  const isRefund = request.type === "refund";
  // An approved request whose money has not been dealt with yet: a return
  // waiting for its item, or a refund approved before approving sent money.
  const canSendRefund = request.status === "approved" && !request.refund;

  const run = async (action: "approved" | "rejected" | "refund") => {
    const money = action === "rejected" ? {} : readAmount(amount);
    if (money.error) {
      setError(money.error);
      return;
    }
    setBusy(action);
    setError("");
    try {
      if (action === "refund") await refundRequest(request.id, money.amount);
      else await decideRequest(request.id, action, note.trim() || undefined, isRefund ? money.amount : undefined);
      onChanged();
    } catch (e) {
      // The chat service says exactly why a refund was not sent ("Your account
      // is not allowed to send refunds", the payment gateway's reason, …) — show its words.
      setError((e as { message?: string } | null)?.message || errorMessage(e, "this request"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="flex flex-col gap-2 rounded-[10px] border border-line p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">
          {isRefund ? "Refund" : "Return / replace"} · {request.orderId}
        </span>
        <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
      </div>
      <p className="text-[13px] text-slate">{request.reason}</p>
      <p className="text-[11px] text-slate">Raised {formatDateTime(request.createdAt)}</p>

      {request.status === "pending" ? (
        <>
          <label htmlFor={`req-note-${request.id}`} className="sr-only">
            Note to the customer (optional)
          </label>
          <input
            id={`req-note-${request.id}`}
            value={note}
            maxLength={500}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note to the customer (optional)"
            className="h-10 rounded-[10px] border border-field px-3 text-sm text-navy outline-none placeholder:text-slate focus:border-navy"
          />
          {isRefund && <AmountInput id={`req-amount-${request.id}`} value={amount} onChange={setAmount} />}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon="check" loading={busy === "approved"} disabled={!!busy} onClick={() => run("approved")}>
              {isRefund ? "Approve and send refund" : "Approve"}
            </Button>
            <Button variant="danger" size="sm" loading={busy === "rejected"} disabled={!!busy} onClick={() => run("rejected")}>
              Reject
            </Button>
          </div>
          <p className="text-[11px] leading-relaxed text-slate">
            {isRefund
              ? `Approving sends the money back now, to the way the customer paid. ${AMOUNT_HINT}`
              : "Approving a return sends no money. Send the refund from here once the item is back."}
          </p>
        </>
      ) : (
        <>
          <p className="text-[11px] text-slate">
            {meta.label}
            {request.decidedBy ? ` by ${request.decidedBy}` : ""}
            {request.decidedAt ? ` · ${formatDateTime(request.decidedAt)}` : ""}
            {request.decisionNote ? ` — “${request.decisionNote}”` : ""}
          </p>
          {request.refund && <p className="text-[11px] font-semibold text-navy">{refundLine(request)}</p>}
          {canSendRefund && (
            <>
              <AmountInput id={`req-amount-${request.id}`} value={amount} onChange={setAmount} />
              <div className="flex gap-2">
                <Button size="sm" loading={busy === "refund"} disabled={!!busy} onClick={() => run("refund")}>
                  Send refund
                </Button>
              </div>
              <p className="text-[11px] leading-relaxed text-slate">
                No money has been sent for this request yet. Send refund pays it back now, to the way the customer paid. {AMOUNT_HINT}
              </p>
            </>
          )}
        </>
      )}
      {error && <Notice tone="error">{error}</Notice>}
    </li>
  );
}

export default function CustomerOrderPanel({ detail, onChanged }: CustomerOrderPanelProps) {
  const { conversation: chat, requests } = detail;
  const c = chat.customer;
  const [saving, setSaving] = useState<ChatPriority | null>(null);
  const [error, setError] = useState("");

  const changePriority = async (p: ChatPriority) => {
    if (p === chat.priority) return;
    setSaving(p);
    setError("");
    try {
      await setPriority(chat.id, p);
      onChanged();
    } catch (e) {
      setError(errorMessage(e, "this chat"));
    } finally {
      setSaving(null);
    }
  };

  return (
    <Card className="flex flex-col gap-5">
      <section>
        <SectionTitle>Customer</SectionTitle>
        <p className="text-[15px] font-semibold">{customerLabel(c)}</p>
        {c.phone && (
          <a href={`tel:${c.phone}`} className="block text-sm text-navy underline-offset-2 hover:underline">
            {c.phone}
          </a>
        )}
        {c.email && <p className="truncate text-sm text-slate">{c.email}</p>}
        {c.guest && <p className="mt-1 text-xs text-slate">Not logged in — confirm the order ID and phone number in the chat.</p>}
      </section>

      {chat.orderId && (
        <section className="border-t border-line pt-4">
          <SectionTitle>Order</SectionTitle>
          <OrderSummary orderId={chat.orderId} />
        </section>
      )}

      {requests.length > 0 && (
        <section className="border-t border-line pt-4">
          <SectionTitle>Requests</SectionTitle>
          <ul className="flex flex-col gap-2.5">
            {requests.map((r) => (
              <RequestCard key={r.id} request={r} onChanged={onChanged} />
            ))}
          </ul>
        </section>
      )}

      <section className="border-t border-line pt-4">
        <SectionTitle>Priority</SectionTitle>
        <div role="group" aria-label="Chat priority" className="flex gap-2">
          {(Object.keys(PRIORITY_META) as ChatPriority[]).map((p) => {
            const on = chat.priority === p;
            return (
              <button
                key={p}
                type="button"
                aria-pressed={on}
                disabled={!!saving || chat.status === "solved"}
                onClick={() => changePriority(p)}
                className={`h-9 rounded-[8px] border px-3 text-[13px] font-semibold disabled:opacity-60 ${
                  on ? "border-navy bg-navy text-white" : "border-line text-navy hover:bg-mist"
                }`}
              >
                {saving === p ? "Saving…" : PRIORITY_META[p].label}
              </button>
            );
          })}
        </div>
        {error && (
          <div className="mt-2">
            <Notice tone="error">{error}</Notice>
          </div>
        )}
      </section>

      <p className="text-[11px] text-slate">Started {formatDateTime(chat.createdAt)}</p>
    </Card>
  );
}
