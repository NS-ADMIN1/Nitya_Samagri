// apps/panditji_DashBoard/components/commissions/CommissionStages.tsx
//
// "Where your commission is": pending, approved and paid amounts, and the
// lifetime total. Figures from GET /pandit/commissions/summary.

import Card, { CardHeader } from "../ui/Card";
import Skeleton from "../ui/Skeleton";
import StatusBadge from "../ui/StatusBadge";
import type { CommissionSummary } from "../../lib/commissions";
import { COMMISSION_STATUS } from "../../lib/status";
import { formatINR } from "../../lib/format";

interface CommissionStagesProps {
  summary?: CommissionSummary;
  loading?: boolean;
}

const STAGES = ["pending", "approved", "paid"] as const;

export default function CommissionStages({ summary, loading = false }: CommissionStagesProps) {
  return (
    <Card as="section" aria-labelledby="stages-title" className="flex flex-col gap-3">
      <CardHeader id="stages-title" title="Where your commission is" />
      <ul className="flex flex-col gap-3">
        {STAGES.map((key) => {
          const meta = COMMISSION_STATUS[key];
          return (
            <li key={key} className="flex items-center gap-3">
              <StatusBadge tone={meta.tone} className="w-[96px] shrink-0 justify-center">{meta.label}</StatusBadge>
              <span className="flex-1 text-[13px] text-slate">{meta.help}</span>
              {loading ? <Skeleton className="h-4 w-16" /> : <b className="num">{formatINR(summary?.[key])}</b>}
            </li>
          );
        })}
      </ul>
      <div className="h-px bg-[#EEEFF2]" />
      <div className="flex justify-between font-semibold">
        <span>Lifetime commission</span>
        {loading ? <Skeleton className="h-4 w-20" /> : <span className="num">{formatINR(summary?.lifetime)}</span>}
      </div>
    </Card>
  );
}
