// apps/panditji_DashBoard/lib/format.ts — how money, dates and counts are
// written across the portal. Same rules as apps/admin/lib/format.ts.

/** ₹1,240 · ₹3,09,530 (Indian digit grouping; paise shown only when present). */
export function formatINR(amount: number | undefined | null): string {
  const n = Number(amount) || 0;
  const sign = n < 0 ? "-" : "";
  return `${sign}₹${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: Number.isInteger(n) ? 0 : 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 })}`;
}

/** "+₹185" for money coming in (activity lists). */
export function formatINRGain(amount: number | undefined | null): string {
  return `+${formatINR(amount)}`;
}

export function formatCount(n: number | undefined | null): string {
  return (Number(n) || 0).toLocaleString("en-IN");
}

/** "9.1%" — one decimal place, no trailing ".0". */
export function formatPercent(value: number | undefined | null): string {
  const n = Number(value) || 0;
  return `${Number.isInteger(n) ? n : n.toFixed(1).replace(/\.0$/, "")}%`;
}

function toDate(iso: string | undefined | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "23 Nov 2026" — tables and detail panels. */
export function formatDate(iso: string | undefined | null): string {
  const d = toDate(iso);
  return d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";
}

/** "Today, 10:42 am", "Yesterday, 6:05 pm", otherwise "21 Nov" (adds the year when it is not this year). */
export function formatWhen(iso: string | undefined | null): string {
  const d = toDate(iso);
  if (!d) return "—";
  const now = new Date();
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  if (sameDay(d, now)) return `Today, ${time}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return `Yesterday, ${time}`;
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

/** "Monday, 23 November 2026" — the dashboard greeting. */
export function formatLongDate(date: Date = new Date()): string {
  return date.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/** Whole days from today to `iso` ("8 days from today"); 0 for today, negative if past. */
export function daysFromToday(iso: string | undefined | null): number {
  const d = toDate(iso);
  if (!d) return 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const day = new Date(d);
  day.setHours(0, 0, 0, 0);
  return Math.round((day.getTime() - today.getTime()) / 86400000);
}

/** yyyy-mm-dd for <input type="date"> and API date filters, in local time. */
export function toISODate(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${formatCount(n)} ${n === 1 ? one : many}`;
}

/** First letters of the first two words: "Pt. Rakesh Mishra" → "RM" (skips "Pt."). */
export function initials(name: string | undefined | null): string {
  const words = (name || "").replace(/^(pt|pandit)\.?\s+/i, "").trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("") || "?";
}
