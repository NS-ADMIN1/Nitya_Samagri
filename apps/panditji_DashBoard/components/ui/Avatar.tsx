// apps/panditji_DashBoard/components/ui/Avatar.tsx
//
// Round photo, or initials when there is no photo ("Pt. Rakesh Mishra" → RM).

import { initials } from "../../lib/format";

interface AvatarProps {
  name: string;
  photoUrl?: string;
  /** Diameter in px. */
  size?: number;
  /** "navy" for the Pandit (gold letters), "mist" for customers in lists. */
  tone?: "navy" | "mist";
}

export default function Avatar({ name, photoUrl, size = 36, tone = "navy" }: AvatarProps) {
  const style = { width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.36)) };
  if (photoUrl) {
    // Profile photos are small and already resized by the backend, so a
    // plain <img> is fine here (no next/image optimisation needed).
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={photoUrl} alt="" style={style} className="shrink-0 rounded-full object-cover" />;
  }
  return (
    <span
      aria-hidden
      style={style}
      className={`flex shrink-0 items-center justify-center rounded-full font-bold ${tone === "navy" ? "bg-navy text-gold" : "bg-mist text-navy"}`}
    >
      {initials(name)}
    </span>
  );
}
