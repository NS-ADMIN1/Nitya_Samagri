"use client";

// apps/panditji_DashBoard/components/qr/ReferralLinkBox.tsx — the referral link with a Copy button.

import { useEffect, useRef, useState } from "react";
import Card, { CardHeader } from "../ui/Card";
import Button from "../ui/Button";
import Skeleton from "../ui/Skeleton";
import { useToast } from "../ui/Toast";
import { formatPercent } from "../../lib/format";

interface ReferralLinkBoxProps {
  url?: string;
  rate?: number;
}

export default function ReferralLinkBox({ url, rate }: ReferralLinkBoxProps) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      toast("Couldn't copy here. Press and hold the link to copy it.", "error");
    }
  }

  return (
    <Card as="section" aria-labelledby="link-title">
      <CardHeader id="link-title" title="Your referral link" />
      <div className="flex flex-wrap gap-2">
        {url ? (
          <input
            readOnly
            value={url}
            aria-label="Referral link"
            onFocus={(e) => e.target.select()}
            className="h-11 min-w-0 flex-[1_1_240px] rounded-[10px] border border-field bg-[#F5F6F8] px-3.5 text-sm font-semibold text-navy"
          />
        ) : (
          <Skeleton className="h-11 flex-[1_1_240px]" />
        )}
        <Button variant={copied ? "primary" : "gold"} icon={copied ? "check" : "copy"} onClick={copy} disabled={!url}>
          {copied ? "Link copied" : "Copy link"}
        </Button>
      </div>
      <p className="mt-3 text-[13px] text-slate">
        Anyone who opens this link or scans your QR code and then registers is linked to you. You earn
        {rate !== undefined ? ` ${formatPercent(rate)}` : " your commission"} on all their orders.
      </p>
    </Card>
  );
}
