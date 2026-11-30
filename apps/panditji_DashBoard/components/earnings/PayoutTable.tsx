"use client";

// apps/panditji_DashBoard/components/earnings/PayoutTable.tsx
//
// Every payout and withdrawal request with its bank transaction ID (UTR).
// Full version (Payout History page): status chips, search, page numbers and
// the statement download. Compact version (My Earnings): the latest five.

import { useState } from "react";
import Button from "../ui/Button";
import Card, { CardHeader } from "../ui/Card";
import DataTable, { type Column } from "../ui/DataTable";
import EmptyState from "../ui/EmptyState";
import FilterChips from "../ui/FilterChips";
import Notice from "../ui/Notice";
import Pager from "../ui/Pager";
import SearchInput from "../ui/SearchInput";
import StatusBadge from "../ui/StatusBadge";
import { useToast } from "../ui/Toast";
import { DEFAULT_PAYOUT_FILTERS, downloadStatement, usePayouts, type Payout, type PayoutFilters } from "../../lib/earnings";
import { payoutStatusMeta, type PayoutStatus } from "../../lib/status";
import { formatDate, formatINR } from "../../lib/format";

const CHIPS: { id: "all" | PayoutStatus; label: string }[] = [
  { id: "all", label: "All" },
  { id: "processed", label: "Processed" },
  { id: "processing", label: "Processing" },
  { id: "rejected", label: "Rejected" },
];

const COLUMNS: Column<Payout>[] = [
  { id: "code", header: "Payout ID", cell: (p) => p.code, className: "font-semibold" },
  { id: "date", header: "Date", cell: (p) => formatDate(p.date) },
  { id: "amount", header: "Amount", align: "right", cell: (p) => formatINR(p.amount), className: "font-bold" },
  { id: "method", header: "Payment method", cell: (p) => p.methodLabel },
  { id: "utr", header: "Transaction ID (UTR)", cell: (p) => <span className="font-mono text-[12.5px]">{p.utr || "—"}</span> },
  {
    id: "status",
    header: "Status",
    cell: (p) => {
      const m = payoutStatusMeta(p.status);
      return <StatusBadge tone={m.tone}>{m.label}</StatusBadge>;
    },
  },
  {
    id: "note",
    header: "Details",
    cell: (p) => (
      <span className="block min-w-[220px] whitespace-normal text-[13px] text-slate">
        {p.note || (p.kind === "withdrawal" ? "Your withdrawal request" : "Monthly payout")}
        {p.status === "processing" && p.expectedBy ? ` · expected by ${formatDate(p.expectedBy)}` : ""}
      </span>
    ),
  },
];

interface PayoutTableProps {
  /** The latest five, no filters, with a link to Payout History. */
  compact?: boolean;
  panditCode?: string;
}

export default function PayoutTable({ compact = false, panditCode }: PayoutTableProps) {
  const toast = useToast();
  const [filters, setFilters] = useState<PayoutFilters>(compact ? { ...DEFAULT_PAYOUT_FILTERS, limit: 5 } : DEFAULT_PAYOUT_FILTERS);
  const [downloading, setDownloading] = useState(false);
  const { data, error, isLoading, mutate } = usePayouts(filters);

  function update(patch: Partial<PayoutFilters>) {
    setFilters((f) => ({ ...f, page: 1, ...patch }));
  }

  async function statement() {
    if (!panditCode) return;
    setDownloading(true);
    try {
      await downloadStatement(panditCode);
      toast("Payout statement saved as PDF");
    } catch (err) {
      toast(err instanceof Error ? err.message : "The download did not work. Please try again.", "error");
    } finally {
      setDownloading(false);
    }
  }

  const filtered = filters.status !== "all" || !!filters.q.trim();

  return (
    <Card as="section" aria-labelledby="payouts-title" className="flex flex-col gap-4">
      <CardHeader
        id="payouts-title"
        title={compact ? "Recent payouts" : "All payouts"}
        subtitle="Every payment to you, with the bank transaction ID (UTR)"
        action={
          compact ? (
            <Button variant="quiet" size="sm" href="/payouts" iconRight="arrowRight">See all payouts</Button>
          ) : (
            <Button variant="ghost" icon="download" onClick={statement} loading={downloading} loadingText="Preparing…" disabled={!panditCode}>
              Download statement
            </Button>
          )
        }
      />

      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <FilterChips label="Payout status" value={filters.status} onChange={(status) => update({ status })} options={CHIPS.map((c) => ({ ...c, count: data?.counts[c.id] }))} />
          <SearchInput value={filters.q} onSearch={(q) => update({ q })} placeholder="Search payout ID or UTR" />
        </div>
      )}

      {error && !data ? (
        <Notice tone="error" action={<Button variant="ghost" size="sm" icon="refresh" onClick={() => mutate()}>Try again</Button>}>
          We could not load your payouts. Check your internet connection and try again.
        </Notice>
      ) : (
        <>
          <DataTable
            caption="Payout history"
            columns={COLUMNS}
            rows={data?.payouts || []}
            rowKey={(p) => p.id}
            loading={isLoading && !data}
            minWidth={1080}
            empty={
              filtered ? (
                <EmptyState title="No payouts found" text="Check the payout ID or UTR, or clear the filter." action={<Button variant="ghost" onClick={() => update({ status: "all", q: "" })}>Clear filters</Button>} />
              ) : (
                <EmptyState icon="bank" title="No payouts yet" text="Your first payout is made once you have enough approved commission and a verified bank account or UPI ID." />
              )
            }
          />
          {!compact && data && <Pager page={data.pagination.page} limit={data.pagination.limit} total={data.pagination.total} onPage={(page) => setFilters((f) => ({ ...f, page }))} />}
        </>
      )}
    </Card>
  );
}
