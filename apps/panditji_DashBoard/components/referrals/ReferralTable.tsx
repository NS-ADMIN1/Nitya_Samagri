"use client";

// apps/panditji_DashBoard/components/referrals/ReferralTable.tsx
//
// Referred customers: status chips (with counts), how they joined, when,
// search by name or customer ID, sorting and page numbers. Only the first
// name, last initial and customer ID are shown — never phone, address,
// purchases or payment details.

import { useState } from "react";
import Avatar from "../ui/Avatar";
import Button from "../ui/Button";
import Card, { CardHeader } from "../ui/Card";
import DataTable, { type Column } from "../ui/DataTable";
import DateRangeSelect from "../ui/DateRangeSelect";
import EmptyState from "../ui/EmptyState";
import FilterChips from "../ui/FilterChips";
import { Select } from "../ui/Field";
import Icon from "../ui/Icon";
import Notice from "../ui/Notice";
import Pager from "../ui/Pager";
import SearchInput from "../ui/SearchInput";
import StatusBadge from "../ui/StatusBadge";
import { DEFAULT_REFERRAL_FILTERS, useReferrals, type ReferralFilters, type ReferralSort, type ReferredCustomer } from "../../lib/referrals";
import { REFERRAL_SOURCE_LABEL, referralStatusMeta, type ReferralSource, type ReferralStatus } from "../../lib/status";
import { formatCount, formatDate, formatINR } from "../../lib/format";

const CHIPS: { id: "all" | ReferralStatus; label: string }[] = [
  { id: "all", label: "All" },
  { id: "registered", label: "No order yet" },
  { id: "first_order", label: "First-time buyers" },
  { id: "repeat", label: "Repeat customers" },
];

const COLUMNS: Column<ReferredCustomer>[] = [
  { id: "id", header: "Customer ID", cell: (c) => c.customerCode, className: "font-semibold" },
  {
    id: "name",
    header: "Customer name",
    cell: (c) => (
      <span className="flex items-center gap-2.5">
        <Avatar name={c.displayName} size={30} tone="mist" />
        {c.displayName}
      </span>
    ),
  },
  { id: "registered", header: "Registered", sortKey: "registered", cell: (c) => formatDate(c.registeredAt) },
  {
    id: "source",
    header: "Joined via",
    cell: (c) => (
      <span className="flex items-center gap-1.5">
        <Icon name={c.source === "qr" ? "qr" : "link"} size={16} className="text-muted" />
        {REFERRAL_SOURCE_LABEL[c.source]}
      </span>
    ),
  },
  { id: "orders", header: "Orders", align: "right", sortKey: "orders", cell: (c) => formatCount(c.orders) },
  {
    id: "status",
    header: "Referral status",
    cell: (c) => {
      const m = referralStatusMeta(c.status);
      return <StatusBadge tone={m.tone}>{m.label}</StatusBadge>;
    },
  },
  { id: "commission", header: "Commission", align: "right", sortKey: "commission", cell: (c) => formatINR(c.commission), className: "font-bold" },
];

export default function ReferralTable({ total }: { total?: number }) {
  const [filters, setFilters] = useState<ReferralFilters>(DEFAULT_REFERRAL_FILTERS);
  const { data, error, isLoading, isValidating, mutate } = useReferrals(filters);

  function update(patch: Partial<ReferralFilters>) {
    setFilters((f) => ({ ...f, page: 1, ...patch }));
  }
  function sortBy(key: string) {
    const k = key as ReferralSort;
    setFilters((f) => ({ ...f, page: 1, sort: k, dir: f.sort === k && f.dir === "desc" ? "asc" : "desc" }));
  }
  const filtered = filters.status !== "all" || filters.source !== "all" || filters.range !== "all" || !!filters.q.trim();
  const clear = () => update({ status: "all", source: "all", range: "all", q: "" });

  const subtitle = data
    ? `${formatCount(data.pagination.total)}${total !== undefined ? ` of ${formatCount(total)}` : ""} customers · ${formatINR(data.totals.commission)} commission`
    : "Customers linked to you";

  return (
    <Card as="section" aria-labelledby="customers-title" className="flex flex-col gap-4">
      <CardHeader
        id="customers-title"
        title="Referred customers"
        subtitle={subtitle}
        action={<Button variant="gold" icon="qr" href="/qr-code">Share my QR to refer more</Button>}
      />

      <FilterChips label="Referral status" value={filters.status} onChange={(status) => update({ status })} options={CHIPS.map((c) => ({ ...c, count: data?.counts[c.id] }))} />

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput value={filters.q} onSearch={(q) => update({ q })} placeholder="Search name or customer ID" />
        <Select value={filters.source} onChange={(e) => update({ source: e.target.value as ReferralSource | "all" })} aria-label="Joined via" className="w-auto min-w-[150px]">
          <option value="all">All sources</option>
          <option value="qr">QR code</option>
          <option value="link">Referral link</option>
        </Select>
        <DateRangeSelect value={filters.range} onChange={(range) => update({ range })} options={["all", "month", "30d", "90d"]} label="Registration date" />
        {filtered && (
          <button type="button" onClick={clear} className="min-h-[44px] font-semibold text-saffron-ink underline">Clear filters</button>
        )}
      </div>

      {error && !data ? (
        <Notice tone="error" action={<Button variant="ghost" size="sm" icon="refresh" onClick={() => mutate()}>Try again</Button>}>
          We could not load your referred customers. Check your internet connection and try again.
        </Notice>
      ) : (
        <>
          <DataTable
            caption="Referred customers"
            columns={COLUMNS}
            rows={data?.customers || []}
            rowKey={(c) => c.id}
            loading={(isLoading && !data) || (isValidating && !!data && data.pagination.page !== filters.page)}
            sort={{ key: filters.sort, dir: filters.dir }}
            onSort={sortBy}
            minWidth={960}
            empty={
              filtered ? (
                <EmptyState icon="users" title="No customers match" text="Try a different name, source or date range." action={<Button variant="ghost" onClick={clear}>Clear filters</Button>} />
              ) : (
                <EmptyState
                  icon="qr"
                  tone="saffron"
                  title="No referred customers yet"
                  text="Share your QR code or link. Everyone who registers with it is linked to you."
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
