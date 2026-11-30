// apps/panditji_DashBoard/components/referrals/SourceSplit.tsx
//
// "How customers found you": QR code vs referral link, as one split bar.

import Card, { CardHeader } from "../ui/Card";
import Skeleton from "../ui/Skeleton";
import { formatCount } from "../../lib/format";

interface SourceSplitProps {
  qr?: number;
  link?: number;
  loading?: boolean;
}

export default function SourceSplit({ qr = 0, link = 0, loading = false }: SourceSplitProps) {
  const total = qr + link;
  const qrPct = total ? Math.round((qr / total) * 100) : 0;
  return (
    <Card as="section" aria-labelledby="source-title" className="flex flex-col gap-3">
      <CardHeader id="source-title" title="How customers found you" />
      {loading ? (
        <Skeleton className="h-14 w-full" />
      ) : (
        <>
          <div className="flex h-3.5 overflow-hidden rounded-full bg-mist" aria-hidden>
            <div className="bg-navy" style={{ width: `${qrPct}%` }} />
            <div className="bg-saffron" style={{ width: `${total ? 100 - qrPct : 0}%` }} />
          </div>
          <div className="flex flex-wrap justify-between gap-2 text-[13.5px]">
            <span className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-navy" />QR code · <b className="num">{formatCount(qr)}</b>{total ? ` (${qrPct}%)` : ""}</span>
            <span className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-saffron" />Link · <b className="num">{formatCount(link)}</b>{total ? ` (${100 - qrPct}%)` : ""}</span>
          </div>
        </>
      )}
    </Card>
  );
}
