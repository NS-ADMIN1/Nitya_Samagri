"use client";

// apps/panditji_DashBoard/components/orders/OrderTable.tsx
//
// Orders from referred customers: order-status and commission-status chips
// (with counts), date range, order-ID search, sorting, page numbers, CSV
// export, and a "View" button per row that opens the order panel.
// The filters live in the page, because the cards above also set them.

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
import { exportOrders, type OrderFilters, type OrderSort, type OrdersPage, type PanditOrder } from "../../lib/orders";
import { commissionStatusMeta, orderStatusMeta, ORDER_GROUP_LABEL, type OrderGroup } from "../../lib/status";
import { formatCount, formatDate, formatINR, formatPercent } from "../../lib/format";

const GROUP_CHIPS: { id: "all" | OrderGroup; label: string }[] = [
  { id: "all", label: "All" },
  { id: "in_progress", label: ORDER_GROUP_LABEL.in_progress },
  { id: "delivered", label: ORDER_GROUP_LABEL.delivered },
  { id: "cancelled", label: ORDER_GROUP_LABEL.cancelled },
];

const COMMISSION_CHIPS: { id: OrderFilters["commission"]; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pending", label: "Commission pending" },
  { id: "approved", label: "Commission approved" },
  { id: "paid", label: "Commission paid" },
];

interface OrderTableProps {
  filters: OrderFilters;
  setFilters: (update: (f: OrderFilters) => OrderFilters) => void;
  data?: OrdersPage;
  error?: unknown;
  isLoading: boolean;
  isValidating: boolean;
  retry: () => void;
  onView: (orderId: string) => void;
  panditCode?: string;
}

export default function OrderTable({ filters, setFilters, data, error, isLoading, isValidating, retry, onView, panditCode }: OrderTableProps) {
  const toast = useToast();
  const [exporting, setExporting] = useState(false);

  function update(patch: Partial<OrderFilters>) {
    setFilters((f) => ({ ...f, page: 1, ...patch }));
  }
  function sortBy(key: string) {
    const k = key as OrderSort;
    setFilters((f) => ({ ...f, page: 1, sort: k, dir: f.sort === k && f.dir === "desc" ? "asc" : "desc" }));
  }
  const filtered = filters.group !== "all" || filters.commission !== "all" || filters.range !== "all" || !!filters.q.trim();
  const clear = () => update({ group: "all", commission: "all", range: "all", q: "" });

  async function exportCsv() {
    if (!panditCode) return;
    setExporting(true);
    try {
      await exportOrders(filters, panditCode);
      toast("Orders saved as CSV");
    } catch (err) {
      toast(err instanceof Error ? err.message : "The export did not work. Please try again.", "error");
    } finally {
      setExporting(false);
    }
  }

  const columns: Column<PanditOrder>[] = [
    { id: "order", header: "Order ID", cell: (o) => o.orderId, className: "font-semibold" },
    { id: "date", header: "Order date", sortKey: "date", cell: (o) => formatDate(o.orderDate) },
    { id: "amount", header: "Order amount", align: "right", sortKey: "amount", cell: (o) => formatINR(o.amount) },
    { id: "rate", header: "Commission %", align: "right", cell: (o) => <span className="text-slate">{formatPercent(o.rate)}</span> },
    { id: "commission", header: "Commission", align: "right", cell: (o) => formatINR(o.commission), className: "font-bold" },
    {
      id: "orderStatus",
      header: "Order status",
      cell: (o) => {
        const m = orderStatusMeta(o.orderStatus);
        return <StatusBadge tone={m.tone}>{m.label}</StatusBadge>;
      },
    },
    {
      id: "commissionStatus",
      header: "Commission status",
      cell: (o) => {
        const m = commissionStatusMeta(o.commissionStatus);
        return <StatusBadge tone={m.tone}>{m.label}</StatusBadge>;
      },
    },
    {
      id: "view",
      header: "Details",
      cell: (o) => (
        <Button variant="ghost" size="sm" onClick={() => onView(o.orderId)} aria-label={`View details of ${o.orderId}`}>View</Button>
      ),
    },
  ];

  const subtitle = data
    ? `${formatCount(data.totals.orders)} orders · ${formatINR(data.totals.amount)} order value · ${formatINR(data.totals.commission)} commission`
    : "Orders placed by customers you referred";

  return (
    <Card as="section" aria-labelledby="orders-title" className="flex flex-col gap-4">
      <CardHeader
        id="orders-title"
        title="Orders from your customers"
        subtitle={subtitle}
        action={
          <Button variant="ghost" icon="download" onClick={exportCsv} loading={exporting} loadingText="Exporting…" disabled={!panditCode || !data?.totals.orders}>
            Export CSV
          </Button>
        }
      />

      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="w-[120px] text-xs font-semibold uppercase tracking-[0.05em] text-muted">Order status</span>
          <FilterChips label="Order status" value={filters.group} onChange={(group) => update({ group })} options={GROUP_CHIPS.map((c) => ({ ...c, count: data?.counts.group[c.id] }))} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="w-[120px] text-xs font-semibold uppercase tracking-[0.05em] text-muted">Commission</span>
          <FilterChips label="Commission status" value={filters.commission} onChange={(commission) => update({ commission })} options={COMMISSION_CHIPS.map((c) => ({ ...c, count: data?.counts.commission[c.id] }))} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput value={filters.q} onSearch={(q) => update({ q })} placeholder="Search order ID" />
        <DateRangeSelect value={filters.range} onChange={(range) => update({ range })} options={["all", "7d", "30d", "90d", "month"]} label="Order date" />
        {filtered && (
          <button type="button" onClick={clear} className="min-h-[44px] font-semibold text-saffron-ink underline">Clear filters</button>
        )}
      </div>

      {error && !data ? (
        <Notice tone="error" action={<Button variant="ghost" size="sm" icon="refresh" onClick={retry}>Try again</Button>}>
          We could not load your orders. Check your internet connection and try again.
        </Notice>
      ) : (
        <>
          <DataTable
            caption="Orders from referred customers"
            columns={columns}
            rows={data?.orders || []}
            rowKey={(o) => o.id}
            loading={(isLoading && !data) || (isValidating && !!data && data.pagination.page !== filters.page)}
            sort={{ key: filters.sort, dir: filters.dir }}
            onSort={sortBy}
            minWidth={1040}
            empty={
              filtered ? (
                <EmptyState icon="bag" title="No orders match these filters" text="Change the status or date range to see more orders." action={<Button variant="ghost" onClick={clear}>Clear filters</Button>} />
              ) : (
                <EmptyState icon="bag" tone="saffron" title="No orders yet" text="Orders from customers you refer will appear here, with the commission each one earns." action={<Button variant="gold" icon="whatsapp" href="/qr-code">Share my QR code</Button>} />
              )
            }
          />
          {data && <Pager page={data.pagination.page} limit={data.pagination.limit} total={data.pagination.total} onPage={(page) => setFilters((f) => ({ ...f, page }))} />}
        </>
      )}
    </Card>
  );
}
