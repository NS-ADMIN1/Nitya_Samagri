// apps/panditji_DashBoard/lib/nav.ts
//
// The sidebar menu (desktop) and the bottom bar + "More" sheet (phone).
// Order follows the approved design. Every Pandit sees every item; the API
// only ever returns the signed-in Pandit's own data.

import { SUPPORT } from "./theme";

/** Icon names used by the menus (components/ui/Icon.tsx draws them). */
export type NavIconName =
  | "grid" | "user" | "qr" | "users" | "bag" | "percent" | "wallet"
  | "clock" | "bell" | "help" | "logout" | "home" | "menu";

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: NavIconName;
  /** Opens outside the portal (email link). */
  external?: boolean;
  /** Shows the unread-notifications count. */
  showUnread?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { id: "dashboard",     label: "Dashboard",      href: "/dashboard",     icon: "grid" },
  { id: "profile",       label: "My Profile",     href: "/profile",       icon: "user" },
  { id: "qr",            label: "My QR Code",     href: "/qr-code",       icon: "qr" },
  { id: "referrals",     label: "My Referrals",   href: "/referrals",     icon: "users" },
  { id: "orders",        label: "My Orders",      href: "/orders",        icon: "bag" },
  { id: "commissions",   label: "My Commissions", href: "/commissions",   icon: "percent" },
  { id: "earnings",      label: "My Earnings",    href: "/earnings",      icon: "wallet" },
  { id: "payouts",       label: "Payout History", href: "/payouts",       icon: "clock" },
  { id: "notifications", label: "Notifications",  href: "/notifications", icon: "bell", showUnread: true },
];

/** Below the main menu, above Logout. */
export const HELP_ITEM: NavItem = {
  id: "help",
  label: "Help & Support",
  href: `mailto:${SUPPORT.email}`,
  icon: "help",
  external: true,
};

/** Phone bottom bar: four items plus a "More" button that opens the full menu. */
export const MOBILE_TABS: NavItem[] = [
  { id: "dashboard", label: "Home",     href: "/dashboard", icon: "home" },
  { id: "qr",        label: "My QR",    href: "/qr-code",   icon: "qr" },
  { id: "orders",    label: "Orders",   href: "/orders",    icon: "bag" },
  { id: "earnings",  label: "Earnings", href: "/earnings",  icon: "wallet" },
];

/** True when `pathname` is this item's page (or a page under it). */
export function isActive(item: NavItem, pathname: string): boolean {
  if (item.external) return false;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
