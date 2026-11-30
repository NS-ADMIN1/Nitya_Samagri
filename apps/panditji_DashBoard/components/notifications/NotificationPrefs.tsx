"use client";

// apps/panditji_DashBoard/components/notifications/NotificationPrefs.tsx
//
// "How we notify you": WhatsApp and email on or off for each kind of
// notification. In-app notifications are always on. Each change is saved
// straight away; if saving fails, the switch goes back and a message says so.

import { useEffect, useState } from "react";
import Card, { CardHeader } from "../ui/Card";
import Skeleton from "../ui/Skeleton";
import { useToast } from "../ui/Toast";
import {
  NOTIFICATION_TYPE_LABEL,
  updateNotificationPreferences,
  useNotificationPreferences,
  type NotificationPreferences,
  type NotificationType,
} from "../../lib/notifications";

const ROWS: { type: NotificationType; label: string }[] = [
  { type: "referral", label: "New referrals" },
  { type: "order", label: "New customer orders" },
  { type: "commission", label: "Commission earned & approved" },
  { type: "payout", label: "Payouts processed or rejected" },
  { type: "account", label: "Profile & verification" },
  { type: "announcement", label: "Announcements from Nitya Samagri" },
];

export default function NotificationPrefs({ phone }: { phone?: string }) {
  const toast = useToast();
  const { data, isLoading } = useNotificationPreferences();
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);

  useEffect(() => {
    if (data) setPrefs(data.preferences);
  }, [data]);

  async function toggle(type: NotificationType, channel: "whatsapp" | "email") {
    if (!prefs) return;
    const before = prefs;
    const next = { ...prefs, [type]: { ...prefs[type], [channel]: !prefs[type][channel] } };
    setPrefs(next);
    try {
      await updateNotificationPreferences(next);
      toast(`${NOTIFICATION_TYPE_LABEL[type]}: ${channel === "whatsapp" ? "WhatsApp" : "email"} ${next[type][channel] ? "on" : "off"}`);
    } catch {
      setPrefs(before);
      toast("Could not save that change. Please try again.", "error");
    }
  }

  return (
    <Card as="section" aria-labelledby="prefs-title" className="flex flex-col">
      <CardHeader id="prefs-title" title="How we notify you" subtitle="App notifications are always on. Choose what else you receive." />
      {isLoading || !prefs ? (
        <div className="flex flex-col gap-3"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>
      ) : (
        <table className="text-[13.5px]">
          <caption className="sr-only">WhatsApp and email notifications</caption>
          <thead>
            <tr className="border-b border-[#EEEFF2] text-xs font-semibold text-slate">
              <th scope="col" className="pb-2 font-semibold">Notification</th>
              <th scope="col" className="w-[76px] pb-2 text-center font-semibold">WhatsApp</th>
              <th scope="col" className="w-[60px] pb-2 text-center font-semibold">Email</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r.type} className="border-b border-[#EEEFF2] last:border-b-0">
                <th scope="row" className="py-1.5 pr-2 font-normal">{r.label}</th>
                {(["whatsapp", "email"] as const).map((ch) => (
                  <td key={ch} className="text-center">
                    <label className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center">
                      <input
                        type="checkbox"
                        checked={prefs[r.type][ch]}
                        onChange={() => toggle(r.type, ch)}
                        aria-label={`${ch === "whatsapp" ? "WhatsApp" : "Email"} for ${r.label}`}
                        className={`h-5 w-5 cursor-pointer ${ch === "whatsapp" ? "accent-whatsapp" : "accent-navy"}`}
                      />
                    </label>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {phone && <p className="mt-3 text-[12.5px] text-slate">WhatsApp messages go to {phone}.</p>}
    </Card>
  );
}
