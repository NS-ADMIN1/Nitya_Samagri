"use client";

// apps/admin/components/help-chats/CustomerOrderPanel.tsx
//
// The right-hand column of the inbox: who the customer is, the order the
// chat is about (read from the main backend, GET /orders/:orderId), the
// chat's priority, and any return or refund requests the assistant raised.
//
// Approving a request records the decision and tells the customer in the
// chat. It does not move money: refunds are still done on the Orders page,
// which the "Open order" link goes to.

import { useState } from "react";
import useSWR from "swr";
import { formatDateTime, formatINR } from "../../lib/format";
import {
  customerLabel,
  decideRequest,
  PRIORITY_META,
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

function RequestCard({ request, onChanged }: { request: ChatRequest; onChanged: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<null | "approved" | "rejected">(null);
  const [error, setError] = useState("");
  const meta = REQUEST_META[request.status];

  const decide = async (decision: "approved" | "rejected") => {
    setBusy(decision);
    setError("");
    try {
      await decideRequest(request.id, decision, note.trim() || undefined);
      onChanged();
    } catch (e) {
      setError(errorMessage(e, "this request"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="flex flex-col gap-2 rounded-[10px] border border-line p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">
          {request.type === "refund" ? "Refund" : "Return / replace"} · {request.orderId}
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
          <div className="flex gap-2">
            <Button size="sm" icon="check" loading={busy === "approved"} disabled={!!busy} onClick={() => decide("approved")}>
              Approve
            </Button>
            <Button variant="danger" size="sm" loading={busy === "rejected"} disabled={!!busy} onClick={() => decide("rejected")}>
              Reject
            </Button>
          </div>
          {request.type === "refund" && (
            <p className="text-[11px] leading-relaxed text-slate">
              Approving does not send money. Do the refund from the order page.
            </p>
          )}
        </>
      ) : (
        <p className="text-[11px] text-slate">
          {meta.label}
          {request.decidedBy ? ` by ${request.decidedBy}` : ""}
          {request.decidedAt ? ` · ${formatDateTime(request.decidedAt)}` : ""}
          {request.decisionNote ? ` — “${request.decisionNote}”` : ""}
        </p>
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
