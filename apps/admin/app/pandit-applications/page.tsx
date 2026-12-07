"use client";

// apps/admin/app/pandit-applications/page.tsx
//
// Pandit partners → Applications: Pandits who registered on
// panditji.nityasamagri.in/register. Review one, then Approve (creates the
// Pandit with a Pandit ID and rate) or Decline (with a reason they will see).
// Opens on "Waiting". Filtering, search and paging are done by the API
// (lib/panditApplications.ts). Needs the partners.manage permission.

import { useEffect, useState } from "react";
import useSWR from "swr";
import AdminShell from "../../components/layout/AdminShell";
import ApplicationPanel from "../../components/pandit-applications/ApplicationPanel";
import ApplicationsTable from "../../components/pandit-applications/ApplicationsTable";
import Card from "../../components/ui/Card";
import Notice, { errorMessage } from "../../components/ui/Notice";
import Pager from "../../components/ui/Pager";
import SearchInput from "../../components/ui/SearchInput";
import Tabs, { type TabItem } from "../../components/ui/Tabs";
import { plural } from "../../lib/format";
import {
  applicationsFetcher,
  applicationsUrl,
  usePendingApplications,
  type ApplicationStatus,
  type PanditApplication,
} from "../../lib/panditApplications";

const LIMIT = 25;

type TabId = ApplicationStatus | "all";

const EMPTY: Record<TabId, string> = {
  pending: "No applications waiting. New ones appear here as Pandits register.",
  approved: "No approved applications yet",
  declined: "No declined applications",
  all: "No applications yet. Pandits register at panditji.nityasamagri.in/register.",
};

export default function PanditApplicationsPage() {
  const [tab, setTab] = useState<TabId>("pending");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState(""); // `search`, applied after a short pause
  const [page, setPage] = useState(1);
  // The application open on the right. Kept as the row itself (not looked up
  // in the list), so it stays open after it is approved and leaves "Waiting".
  const [open, setOpen] = useState<PanditApplication | null>(null);

  // Wait until typing stops before asking the API.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const { data, error, isLoading } = useSWR(
    applicationsUrl({ status: tab === "all" ? undefined : tab, q: query || undefined, page, limit: LIMIT }),
    applicationsFetcher,
    { keepPreviousData: true, shouldRetryOnError: false },
  );
  const applications = data?.applications || [];
  const counts = data?.counts;
  const waiting = usePendingApplications();

  const tabs: TabItem<TabId>[] = [
    { id: "pending", label: "Waiting", count: counts?.pending ?? waiting },
    { id: "approved", label: "Approved", count: counts?.approved },
    { id: "declined", label: "Declined", count: counts?.declined },
    { id: "all", label: "All", count: counts?.all },
  ];

  const subtitle =
    waiting === undefined
      ? "Pandits who registered on the Pandit Dashboard"
      : waiting === 0
        ? "Nothing waiting for review"
        : `${plural(waiting, "application")} waiting for review`;

  return (
    <AdminShell title="Pandit applications" subtitle={subtitle}>
      <Tabs
        label="Filter applications"
        items={tabs}
        value={tab}
        onChange={(id) => {
          setTab(id);
          setPage(1);
        }}
      />

      <div className="flex flex-col items-start gap-5 xl:flex-row">
        <div className="w-full min-w-0 xl:flex-[3]">
          <Card padded={false}>
            <div className="flex flex-wrap items-center gap-3 px-4 pb-3.5 pt-4">
              <SearchInput value={search} onChange={setSearch} placeholder="Search by name, mobile, city or email" />
            </div>
            {error ? (
              <div className="px-4 pb-4">
                <Notice tone="error">{errorMessage(error, "Pandit applications")}</Notice>
              </div>
            ) : (
              <>
                <ApplicationsTable
                  applications={applications}
                  loading={isLoading && !data}
                  emptyText={query ? `No applications match "${query}"` : EMPTY[tab]}
                  selectedId={open?.id || null}
                  onOpen={setOpen}
                />
                <Pager page={page} limit={LIMIT} total={data?.pagination.total || 0} onPage={setPage} />
              </>
            )}
          </Card>
        </div>

        {open && (
          <aside aria-label="Application details" className="w-full min-w-0 xl:sticky xl:top-5 xl:flex-1 xl:basis-[380px]">
            <ApplicationPanel summary={open} onClose={() => setOpen(null)} />
          </aside>
        )}
      </div>
    </AdminShell>
  );
}
