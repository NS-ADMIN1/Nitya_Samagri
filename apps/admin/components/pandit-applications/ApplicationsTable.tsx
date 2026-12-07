"use client";

// apps/admin/components/pandit-applications/ApplicationsTable.tsx
//
// The list of applications. Click a row (or its Review / View button) to
// open it on the right.

import Button from "../ui/Button";
import DataTable, { type Column } from "../ui/DataTable";
import StatusPill from "../ui/StatusPill";
import ApplicantPhoto from "./ApplicantPhoto";
import { formatWhen } from "../../lib/format";
import { APPLICATION_STATUS, showPhone, type PanditApplication } from "../../lib/panditApplications";

/** "Hindi, Sanskrit +2" */
function shortList(values: string[], show = 2): string {
  if (!values.length) return "—";
  const rest = values.length - show;
  return `${values.slice(0, show).join(", ")}${rest > 0 ? ` +${rest}` : ""}`;
}

const BASE_COLUMNS: Column<PanditApplication>[] = [
  {
    id: "pandit",
    header: "Pandit",
    cell: (a) => (
      <div className="flex items-center gap-3">
        <ApplicantPhoto name={a.name} url={a.photoUrl} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="font-semibold">{a.name}</span>
          <span className="text-xs text-slate">
            {a.city}, {a.state}
          </span>
        </div>
      </div>
    ),
  },
  {
    id: "mobile",
    header: "Mobile",
    cell: (a) => <span className="whitespace-nowrap tabular-nums">{showPhone(a.phone)}</span>,
  },
  {
    id: "experience",
    header: "Experience",
    cell: (a) => <span className="whitespace-nowrap">{a.experienceYears} {a.experienceYears === 1 ? "year" : "years"}</span>,
  },
  {
    id: "languages",
    header: "Languages",
    cell: (a) => <span className="text-slate">{shortList(a.languages)}</span>,
  },
  {
    id: "poojas",
    header: "Poojas",
    cell: (a) => <span className="text-slate">{shortList(a.specializations, 1)}</span>,
  },
  {
    id: "applied",
    header: "Applied",
    cell: (a) => <span className="whitespace-nowrap text-slate">{formatWhen(a.appliedAt)}</span>,
  },
  {
    id: "status",
    header: "Status",
    cell: (a) => (
      <div className="flex flex-col items-start gap-1">
        <StatusPill tone={APPLICATION_STATUS[a.status].tone}>{APPLICATION_STATUS[a.status].label}</StatusPill>
        {a.panditCode && <span className="text-xs font-semibold tabular-nums text-slate">{a.panditCode}</span>}
      </div>
    ),
  },
];

interface ApplicationsTableProps {
  applications: PanditApplication[];
  loading: boolean;
  emptyText: string;
  selectedId: string | null;
  onOpen: (application: PanditApplication) => void;
}

export default function ApplicationsTable({ applications, loading, emptyText, selectedId, onOpen }: ApplicationsTableProps) {
  // Each row also has a button, so the list works with the keyboard too.
  const columns: Column<PanditApplication>[] = [
    ...BASE_COLUMNS,
    {
      id: "open",
      header: "",
      align: "right",
      cell: (a) => (
        <Button
          variant={a.status === "pending" ? "primary" : "ghost"}
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            onOpen(a);
          }}
        >
          {a.status === "pending" ? "Review" : "View"}
        </Button>
      ),
    },
  ];

  return (
    <DataTable
      caption="Pandit applications"
      columns={columns}
      rows={applications}
      rowKey={(a) => a.id}
      loading={loading}
      emptyText={emptyText}
      selectedKey={selectedId}
      onRowClick={onOpen}
    />
  );
}
