"use client";

// apps/panditji_DashBoard/components/dashboard/QrMiniCard.tsx
//
// The Pandit's QR code in small, with scan and customer counts and the two
// things they do most: share on WhatsApp, or open My QR Code to download.

import Card from "../ui/Card";
import Button from "../ui/Button";
import Skeleton from "../ui/Skeleton";
import { useQr, useQrCodeImage, defaultShareMessage, whatsappShareUrl } from "../../lib/qr";
import { formatCount } from "../../lib/format";

interface QrMiniCardProps {
  scans?: number;
  customers?: number;
}

export default function QrMiniCard({ scans, customers }: QrMiniCardProps) {
  const { data: qr } = useQr();
  const { src, error } = useQrCodeImage();

  const share = qr ? whatsappShareUrl(defaultShareMessage(qr.panditName, qr.referralUrl)) : undefined;

  return (
    <Card as="section" tone="saffron" aria-labelledby="qr-mini-title" className="flex flex-col gap-3.5">
      <div className="flex items-center gap-4">
        <div className="flex h-[126px] w-[126px] shrink-0 items-center justify-center rounded-xl border border-saffron-line bg-white p-2.5">
          {src ? (
            // A local object URL for the QR from the API — next/image is not needed.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={qr ? `QR code that opens ${qr.referralUrl}` : "Your QR code"} className="h-full w-full" />
          ) : error ? (
            <span className="text-center text-xs text-slate">QR not available right now</span>
          ) : (
            <Skeleton className="h-full w-full" />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="qr-mini-title" className="text-[17px] font-semibold">Your QR code</h2>
          <span className="text-[13px] text-slate">{qr ? `Linked only to ${qr.panditCode}` : "Linked only to you"}</span>
          <span className="num text-[13px]">
            <b>{formatCount(scans)}</b> scans · <b>{formatCount(customers)}</b> customers
          </span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="whatsapp" icon="whatsapp" href={share} newTab disabled={!share} className="flex-1">WhatsApp</Button>
        <Button variant="ghost" icon="download" href="/qr-code" className="flex-1">Download</Button>
      </div>
    </Card>
  );
}
