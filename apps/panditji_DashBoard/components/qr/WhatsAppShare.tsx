"use client";

// apps/panditji_DashBoard/components/qr/WhatsAppShare.tsx
//
// A ready-made message with the referral link that the Pandit can edit, then
// send from WhatsApp to any contact or group.

import { useEffect, useState } from "react";
import Card, { CardHeader } from "../ui/Card";
import Button from "../ui/Button";
import { Field, Textarea } from "../ui/Field";
import { defaultShareMessage, whatsappShareUrl } from "../../lib/qr";

interface WhatsAppShareProps {
  panditName?: string;
  referralUrl?: string;
}

export default function WhatsAppShare({ panditName, referralUrl }: WhatsAppShareProps) {
  const [message, setMessage] = useState("");

  // Fill in the message once the link has loaded (and keep the Pandit's edits after that).
  useEffect(() => {
    if (panditName && referralUrl) setMessage((m) => m || defaultShareMessage(panditName, referralUrl));
  }, [panditName, referralUrl]);

  const linkMissing = !!referralUrl && !message.includes(referralUrl);

  return (
    <Card as="section" aria-labelledby="share-title" className="flex flex-col gap-3.5">
      <CardHeader id="share-title" title="Share on WhatsApp" />
      <Field
        id="share-message"
        label="Message to send"
        helper={linkMissing ? "Your referral link is not in the message any more, so new customers will not be linked to you." : undefined}
      >
        <Textarea id="share-message" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
      </Field>
      <Button variant="whatsapp" icon="whatsapp" href={message ? whatsappShareUrl(message) : undefined} newTab disabled={!message} className="self-start">
        Share on WhatsApp
      </Button>
    </Card>
  );
}
