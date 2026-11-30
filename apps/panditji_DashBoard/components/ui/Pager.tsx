"use client";

// apps/panditji_DashBoard/components/ui/Pager.tsx
// "Showing 1–10 of 206" with page numbers (1 2 3 … 21) and Previous / Next.

import Icon from "./Icon";

interface PagerProps {
  page: number;
  limit: number;
  total: number;
  onPage: (page: number) => void;
}

/** 1 … (page-1) page (page+1) … last */
function pageList(page: number, pages: number): (number | "gap")[] {
  const out: (number | "gap")[] = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 1) out.push(i);
    else if (out[out.length - 1] !== "gap") out.push("gap");
  }
  return out;
}

const BOX = "inline-flex h-[38px] min-w-[38px] items-center justify-center rounded-[9px] border text-[13px] font-semibold";

export default function Pager({ page, limit, total, onPage }: PagerProps) {
  const pages = Math.max(1, Math.ceil(total / limit));
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-[13px] text-slate">
      <span>
        {total === 0
          ? "No results"
          : `Showing ${from.toLocaleString("en-IN")}–${to.toLocaleString("en-IN")} of ${total.toLocaleString("en-IN")}`}
      </span>
      {pages > 1 && (
        <nav aria-label="Pages" className="flex gap-1.5">
          <button
            type="button"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
            className={`${BOX} border-field bg-white text-navy disabled:opacity-40`}
          >
            <Icon name="chevronLeft" size={18} />
          </button>
          {pageList(page, pages).map((p, i) =>
            p === "gap" ? (
              <span key={`gap-${i}`} aria-hidden className={`${BOX} border-transparent text-slate`}>…</span>
            ) : (
              <button
                key={p}
                type="button"
                aria-current={p === page ? "page" : undefined}
                aria-label={`Page ${p}`}
                onClick={() => onPage(p)}
                className={`${BOX} ${p === page ? "border-navy bg-navy text-white" : "border-field bg-white text-navy hover:border-navy"}`}
              >
                {p}
              </button>
            )
          )}
          <button
            type="button"
            aria-label="Next page"
            disabled={page >= pages}
            onClick={() => onPage(page + 1)}
            className={`${BOX} border-field bg-white text-navy disabled:opacity-40`}
          >
            <Icon name="chevronRight" size={18} />
          </button>
        </nav>
      )}
    </div>
  );
}
