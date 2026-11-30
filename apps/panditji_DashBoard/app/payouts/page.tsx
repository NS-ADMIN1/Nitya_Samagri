"use client";

// apps/panditji_DashBoard/app/payouts/page.tsx
//
// Payout History: every payout and withdrawal request, with filters, search,
// page numbers and a downloadable statement.
// Data: GET /pandit/payouts (lib/earnings.ts).

import PanditShell from "../../components/layout/PanditShell";
import PayoutTable from "../../components/earnings/PayoutTable";
import Button from "../../components/ui/Button";
import { useMe } from "../../lib/profile";

export default function PayoutsPage() {
  const { data: me } = useMe();
  return (
    <PanditShell
      title="Payout History"
      subtitle="Every payment made to you and every withdrawal request."
      actions={<Button variant="ghost" icon="wallet" href="/earnings">My Earnings</Button>}
    >
      <PayoutTable panditCode={me?.panditCode} />
    </PanditShell>
  );
}