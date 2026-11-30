"use client";

// apps/panditji_DashBoard/components/commissions/CommissionTable.tsx
//
// Commission history: one row per order, with status chips (and counts),
// date range, order-ID search, sorting, page numbers and CSV export.
// Filtering, sorting and paging all happen on the server.

import { useState } from "react";
import Button from "../ui/Button";
import Card, { CardHeader } from "../ui/Card";
import DataTable, { type Column } from "../ui/DataTable";
import DateRangeSelect from "../ui/DateRangeSelect";
import EmptyState from "../ui/EmptyState";
import FilterChips from "../ui/FilterChips";
import Notice from "../ui/Notice";
import Pager from "../ui/Pager";
import SearchInput from "../ui/SearchInput";
import StatusBadge from "../ui/StatusBadge";
import { useToast } from "../ui/Toast";
import {
  DEFAULT_COMMISSION_FILTERS,
  exportCommissions,
  useCommissions,
  type Commission,
  type CommissionFilters,
  type CommissionSort,
} from "../../lib/commissions";
import { commissionStatusMeta, orderStatusMeta, type CommissionStatus } from "../../lib/status";
import { formatCount, formatDate, formatINR, formatPercent, toISODate } from "../../lib/format";
import type { DateRange } from "../../lib/types";

const RANGES: DateRange[] = ["all", "7d", "30d", "90d", "month", "custom"];
const STATUS_CHIPS: { id: "all" | CommissionStatus; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pending", label: "Pending" },
  { id: "approved", label: "Approved" },
  { id: "paid", label: "Paid" },
  { id: "void", label: "Void" },
];

/** The last column: when the money moved, or when it is expected to. */
function whenText(c: Commission): string {
  switch (c.status) {
    case "paid": return c.paidAt ? `Paid on ${formatDate(c.paidAt)}` : "Paid";
    case "approved": return c.approvedAt ? `Approved on ${formatDate(c.approvedAt)}` : "Approved";
    case "void": return "No commission · order cancelled or returned";
    default: return c.expectedApprovalAt ? `Expected by ${formatDate(c.expectedApprovalAt)}` : "After delivery + 7 days";
  }
}

const COLUMNS: Column<Commission>[] = [
  { id: "date", header: "Order date", sortKey: "date", cell: (c) => formatDate(c.orderDate) },
  { id: "order", header: "Order ID", cell: (c) => c.orderId, className: "font-semibold" },
  { id: "amount", header: "Order amount", align: "right", sortKey: "amount", cell: (c) => formatINR(c.orderAmount) },
  { id: "rate", header: "Rate", align: "right", cell: (c) => <span className="text-slate">{formatPercent(c.rate)}</span> },
  { id: "commission", header: "Commission", align: "right", sortKey: "commission", cell: (c) => formatINR(c.amount), className: "font-bold" },
  {
    id: "orderStatus",
    header: "Order status",
    cell: (c) => {
      const m = orderStatusMeta(c.orderStatus);
      return <StatusBadge tone={m.tone}>{m.label}</StatusBadge>;
    },
  },
  {
    id: "status",
    header: "Commission",
    cell: (c) => {
      const m = commissionStatusMeta(c.status);
      return <StatusBadge tone={m.tone}>{m.label}</StatusBadge>;
    },
  },
  { id: "when", header: "Approved / paid", cell: (c) => <span className="text-[13px] text-slate">{whenText(c)}</span> },
];

interface CommissionTableProps {
  panditCode?: string;
  /** Joining date (ISO), the earliest date the custom range allows. */
  joinedAt?: string;
}

export default function CommissionTable({ panditCode, joinedAt }: CommissionTableProps) {
  const toast = useToast();
  const [filters, setFilters] = useState<CommissionFilters>(() => {
    const today = new Date();
    return { ...DEFAULT_COMMISSION_FILTERS, from: toISODate(new Date(today.getFullYear(), today.getMonth(), 1)), to: toISODate(today) };
  });
  const [exporting, setExporting] = useState(false);
  const { data, error, isLoading, isValidating, mutate } = useCommissions(filters);

  /** Any filter change goes back to page 1. */
  function update(patch: Partial<CommissionFilters>) {
    setFilters((f) => ({ ...f, page: 1, ...patch }));
  }

  function sortBy(key: string) {
    const k = key as CommissionSort;
    setFilters((f) => ({ ...f, page: 1, sort: k, dir: f.sort === k && f.dir === "desc" ? "asc" : "desc" }));
  }

  const filtered = filters.status !== "all" || filters.range !== "all" || !!filters.q.trim();
  function clear() {
    update({ status: "all", range: "all", q: "" });
  }

  async function exportCsv() {
    if (!panditCode) return;
    setExporting(true);
    try {
      await exportCommissions(filters, panditCode);
      toast("Commission history saved as CSV");
    } catch (err) {
      toast(err instanceof Error ? err.message : "The export did not work. Please try again.", "error");
    } finally {
      setExporting(false);
    }
  }

  const counts = data?.counts;
  const summary = data
    ? `${formatCount(data.totals.orders)} orders · ${formatINR(data.totals.commission)} commission in this view`
    : "One row per order";

  return (
    <Card as="section" aria-labelledby="history-title" className="flex flex-col gap-4">
      <CardHeader
        id="history-title"
        title="Commission history"
        subtitle={summary}
        action={
          <Button variant="ghost" icon="download" onClick={exportCsv} loading={exporting} loadingText="Exporting…" disabled={!panditCode || !data?.totals.orders}>
            Export CSV
          </Button>
        }
      />

      <FilterChips
        label="Commission status"
        value={filters.status}
        onChange={(status) => update({ status })}
        options={STATUS_CHIPS.map((c) => ({ ...c, count: counts?.[c.id] }))}
      />

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput value={filters.q} onSearch={(q) => update({ q })} placeholder="Search order ID, e.g. 56118" />
        <DateRangeSelect
          value={filters.range}
          onChange={(range) => update({ range })}
          options={RANGES}
          from={filters.from}
          to={filters.to}
          onCustomChange={(from, to) => update({ from, to })}
          min={joinedAt ? toISODate(new Date(joinedAt)) : undefined}
        />
        {filtered && (
          <button type="button" onClick={clear} className="min-h-[44px] font-semibold text-saffron-ink underline">
            Clear filters
          </button>
        )}
      </div>

      {error && !data ? (
        <Notice tone="error" action={<Button variant="ghost" size="sm" icon="refresh" onClick={() => mutate()}>Try again</Button>}>
          We could not load your commissions. Check your internet connection and try again. Your money is safe.
        </Notice>
      ) : (
        <>
          <DataTable
            caption="Commission history"
            columns={COLUMNS}
            rows={data?.commissions || []}
            rowKey={(c) => c.id}
            loading={(isLoading && !data) || (isValidating && !!data && data.pagination.page !== filters.page)}
            sort={{ key: filters.sort, dir: filters.dir }}
            onSort={sortBy}
            minWidth={1040}
            empty={
              filtered ? (
                <EmptyState
                  title="No commissions match these filters"
                  text="Try another date range or status, or clear the search."
                  action={<Button variant="ghost" onClick={clear}>Clear filters</Button>}
                />
              ) : (
                <EmptyState
                  icon="qr"
                  tone="saffron"
                  title="No commissions yet"
                  text="When a family you serve orders using your QR code or link, your commission appears here."
                  action={<Button variant="gold" icon="whatsapp" href="/qr-code">Share my QR code</Button>}
                />
              )
            }
          />
          {data && <Pager page={data.pagination.page} limit={data.pagination.limit} total={data.pagination.total} onPage={(page) => setFilters((f) => ({ ...f, page }))} />}
        </>
      )}
    </Card>
  );
}
