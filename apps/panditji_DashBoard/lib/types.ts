// apps/panditji_DashBoard/lib/types.ts
//
// Shapes shared by several screens. Each area file (commissions.ts,
// orders.ts, …) declares the shapes only it uses.
//
// All money values from the API are in rupees (numbers, may have paise).
// All dates are ISO strings. Every amount is calculated by the backend;
// the portal only shows them.

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
}

export type SortDir = "asc" | "desc";

/** Date-range filter used on Commissions, Orders and Referrals. */
export type DateRange = "all" | "7d" | "30d" | "90d" | "month" | "custom";

export const DATE_RANGE_LABEL: Record<DateRange, string> = {
  all: "All time",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  month: "This month",
  custom: "Custom dates…",
};

/** The signed-in Pandit, as GET /pandit/me returns it. Used by the sidebar, topbar and greeting. */
export interface PanditMe {
  id: string;
  name: string;
  /** Public Pandit ID, e.g. "NSP-1042". */
  panditCode: string;
  /** Commission rate in percent, set by the Super Admin (read-only here). */
  commissionRate: number;
  /** When the current rate started. */
  rateSince?: string;
  city?: string;
  photoUrl?: string;
  status: "active" | "inactive" | "pending_approval";
  joinedAt: string;
  unreadNotifications: number;
}

export type ActivityType = "commission" | "referral" | "order" | "payout";

/** One line in "Recent activity" (dashboard) — already worded by the backend. */
export interface ActivityItem {
  id: string;
  type: ActivityType;
  /**
   * What happened: "commission_earned", "commission_approved",
   * "referral_qr" (joined by scanning the QR), "referral_link",
   * "order_placed", "payout_processed", "payout_rejected".
   */
  event: string;
  title: string;
  detail: string;
  /** Rupees, when the line is about money. */
  amount?: number;
  /** Status key for the badge (commission, order or payout status). */
  status?: string;
  createdAt: string;
}
