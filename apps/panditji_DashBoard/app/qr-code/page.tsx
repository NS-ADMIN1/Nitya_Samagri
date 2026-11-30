"use client";

// apps/panditji_DashBoard/app/qr-code/page.tsx
//
// My QR Code: preview the card, choose its style, copy the referral link,
// download PNG / print-ready PDF, share on WhatsApp, and see how many scans
// became customers and commission.
// Data: GET /pandit/qr and the QR image endpoints (see lib/qr.ts).

import { useState } from "react";
import PanditShell from "../../components/layout/PanditShell";
import QrDownloads from "../../components/qr/QrDownloads";
import QrPerformance from "../../components/qr/QrPerformance";
import QrPoster from "../../components/qr/QrPoster";
import QrStyleOptions from "../../components/qr/QrStyleOptions";
import ReferralLinkBox from "../../components/qr/ReferralLinkBox";
import WhatsAppShare from "../../components/qr/WhatsAppShare";
import Button from "../../components/ui/Button";
import Card, { CardHeader } from "../../components/ui/Card";
import Notice from "../../components/ui/Notice";
import StatusBadge from "../../components/ui/StatusBadge";
import { formatPercent } from "../../lib/format";
import { useMe } from "../../lib/profile";
import { useQr, useQrCodeImage, type QrSize, type QrStyle } from "../../lib/qr";
import { SUPPORT } from "../../lib/theme";

export default function QrCodePage() {
  const { data: me } = useMe();
  const subtitle = me
    ? `Share it with families you serve. Every order they place earns you ${formatPercent(me.commissionRate)}.`
    : "Share it with families you serve. Every order they place earns you commission.";
  return (
    <PanditShell title="My QR Code" subtitle={subtitle}>
      <QrContent rate={me?.commissionRate} />
    </PanditShell>
  );
}

function QrContent({ rate }: { rate?: number }) {
  const { data: qr, error, isLoading, mutate } = useQr();
  const image = useQrCodeImage();
  const [style, setStyle] = useState<QrStyle>("classic");
  const [size, setSize] = useState<QrSize>("a6");
  const [showId, setShowId] = useState(true);

  if (error && !qr) {
    return (
      <Notice tone="error" action={<Button variant="ghost" size="sm" icon="refresh" onClick={() => mutate()}>Try again</Button>}>
        We could not load your QR code. Check your internet connection and try again.
      </Notice>
    );
  }

  return (
    <>
      {qr && !qr.active && (
        <Notice tone="warning">
          Your QR code is switched off, so new scans are not linked to you. Please contact{" "}
          <a href={`mailto:${SUPPORT.email}`} className="font-semibold underline">{SUPPORT.email}</a>.
        </Notice>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card as="section" aria-labelledby="preview-title" className="flex flex-col gap-5">
          <CardHeader
            id="preview-title"
            title="Preview"
            subtitle="This is exactly what you download and print."
            action={qr && <StatusBadge tone={qr.active ? "paid" : "danger"}>{qr.active ? `Active · unique to ${qr.panditCode}` : "Switched off"}</StatusBadge>}
          />
          <div className="flex justify-center rounded-[14px] bg-mist p-5 sm:p-7">
            <QrPoster
              style={style}
              showId={showId}
              panditName={qr?.panditName}
              panditCode={qr?.panditCode}
              qrSrc={image.src}
              qrError={image.error}
              referralUrl={qr?.referralUrl}
            />
          </div>
          <QrStyleOptions style={style} size={size} showId={showId} onStyle={setStyle} onSize={setSize} onShowId={setShowId} />
        </Card>

        <div className="flex min-w-0 flex-col gap-6">
          <ReferralLinkBox url={qr?.referralUrl} rate={rate} />
          <QrDownloads panditCode={qr?.panditCode} style={style} size={size} showId={showId} />
          <WhatsAppShare panditName={qr?.panditName} referralUrl={qr?.referralUrl} />
          <Notice tone="info" icon="shield">
            <b>Your QR code works only for you.</b> It carries your Pandit ID{qr ? ` ${qr.panditCode}` : ""}. Nitya Samagri’s servers
            record every scan, sign-up and order against your account, so credit cannot move to anyone else.
          </Notice>
        </div>
      </div>

      <QrPerformance qr={qr} loading={isLoading && !qr} />
    </>
  );
}
