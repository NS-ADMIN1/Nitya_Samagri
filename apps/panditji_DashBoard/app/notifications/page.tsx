"use client";

// apps/panditji_DashBoard/app/notifications/page.tsx
//
// Notifications: new referrals, customer orders, commission earned and
// approved, payouts processed or rejected, profile verification and
// announcements — plus the Pandit's WhatsApp / email choices.
// Data: GET /pandit/notifications, GET /pandit/notification-preferences.

import PanditShell from "../../components/layout/PanditShell";
import NotificationList from "../../components/notifications/NotificationList";
import NotificationPrefs from "../../components/notifications/NotificationPrefs";
import Notice from "../../components/ui/Notice";
import { useProfile } from "../../lib/profile";

export default function NotificationsPage() {
  const { data } = useProfile();
  return (
    <PanditShell title="Notifications" subtitle="Referrals, orders, commissions, payouts and messages from Nitya Samagri.">
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
        <NotificationList />
        <div className="flex min-w-0 flex-col gap-5">
          <NotificationPrefs phone={data?.profile.phone} />
          <Notice tone="warning">
            Nitya Samagri will never ask for your OTP, bank PIN or UPI PIN in a notification, call or WhatsApp message.
          </Notice>
        </div>
      </div>
    </PanditShell>
  );
}