// apps/panditji_DashBoard/components/dashboard/CommissionSteps.tsx
//
// "How your commission works" in three lines: Pending → Approved → Paid.

import Card from "../ui/Card";
import Button from "../ui/Button";
import StatusBadge from "../ui/StatusBadge";
import { COMMISSION_STATUS } from "../../lib/status";

const STEPS = [
  { key: "pending" as const, text: "A customer orders using your QR code or link." },
  { key: "approved" as const, text: "The order is delivered and the 7-day return window closes." },
  { key: "paid" as const, text: "The money is sent to your bank in the next payout." },
];

export default function CommissionSteps() {
  return (
    <Card as="section" aria-labelledby="how-title" className="flex flex-col gap-3.5">
      <h2 id="how-title" className="text-[17px] font-semibold">How your commission works</h2>
      <ol className="flex flex-col gap-3 text-[13.5px]">
        {STEPS.map((s) => (
          <li key={s.key} className="flex items-start gap-3">
            <StatusBadge tone={COMMISSION_STATUS[s.key].tone} className="w-[92px] shrink-0 justify-center">
              {COMMISSION_STATUS[s.key].label}
            </StatusBadge>
            <span className="text-slate">{s.text}</span>
          </li>
        ))}
      </ol>
      <Button variant="quiet" size="sm" href="/commissions" iconRight="arrowRight" className="self-start px-0">See my commissions</Button>
    </Card>
  );
}
