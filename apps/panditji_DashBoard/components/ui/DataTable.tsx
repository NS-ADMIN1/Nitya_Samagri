"use client";

// apps/panditji_DashBoard/components/ui/DataTable.tsx
//
// The one table for every list (commissions, orders, referrals, payouts).
// Describe the columns once, pass the rows. Scrolls sideways inside its own
// box on small screens instead of breaking the page. Shows shimmering rows
// while loading and the `empty` block when there is nothing to show.

import type { ReactNode } from "react";
import type { SortDir } from "../../lib/types";
import Icon from "./Icon";
import Skeleton from "./Skeleton";

export interface Column<Row> {
  id: string;
  header: string;
  align?: "left" | "right";
  /** Makes the header a sort button. The value is passed to onSort. */
  sortKey?: string;
  /** What to show in the cell for one row. */
  cell: (row: Row) => ReactNode;
  /** Extra classes for the cells, e.g. "font-semibold". */
  className?: string;
}

interface DataTableProps<Row> {
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  /** Short description of the table for screen readers, e.g. "Commission history". */
  caption: string;
  loading?: boolean;
  /** Shown when there are no rows (usually an <EmptyState>). */
  empty?: ReactNode;
  sort?: { key: string; dir: SortDir };
  onSort?: (key: string) => void;
  /** Width below which the table scrolls sideways. */
  minWidth?: number;
}

const ALIGN = { left: "text-left", right: "text-right" };

export default function DataTable<Row>({
  columns,
  rows,
  rowKey,
  caption,
  loading = false,
  empty = <p className="py-10 text-center text-sm text-slate">Nothing to show yet.</p>,
  sort,
  onSort,
  minWidth = 820,
}: DataTableProps<Row>) {
  const showEmpty = !loading && rows.length === 0;

  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full border-collapse" style={{ minWidth }} aria-busy={loading || undefined}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((col) => {
              const active = sort && col.sortKey && sort.key === col.sortKey;
              const ariaSort = active ? (sort!.dir === "asc" ? "ascending" : "descending") : col.sortKey ? "none" : undefined;
              return (
                <th
                  key={col.id}
                  scope="col"
                  aria-sort={ariaSort}
                  className={`whitespace-nowrap border-b border-line bg-[#FAFAF7] px-3.5 py-3 text-xs font-semibold text-slate ${ALIGN[col.align || "left"]}`}
                >
                  {col.sortKey && onSort ? (
                    <button
                      type="button"
                      onClick={() => onSort(col.sortKey!)}
                      className={`inline-flex items-center gap-1 font-semibold hover:text-navy ${active ? "text-navy" : ""}`}
                    >
                      {col.header}
                      {active && <Icon name={sort!.dir === "asc" ? "sortUp" : "sortDown"} size={14} />}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {loading &&
            Array.from({ length: 6 }, (_, i) => (
              <tr key={`sk-${i}`} aria-hidden>
                {columns.map((col) => (
                  <td key={col.id} className="border-b border-[#EEEFF2] px-3.5 py-4">
                    <Skeleton className="h-3.5 w-4/5" />
                  </td>
                ))}
              </tr>
            ))}
          {!loading &&
            rows.map((row) => (
              <tr key={rowKey(row)} className="hover:bg-[#FDFBF3]">
                {columns.map((col) => (
                  <td
                    key={col.id}
                    className={`num whitespace-nowrap border-b border-[#EEEFF2] px-3.5 py-3 align-middle text-sm text-navy ${ALIGN[col.align || "left"]} ${col.className || ""}`}
                  >
                    {col.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          {showEmpty && (
            <tr>
              <td colSpan={columns.length}>{empty}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
