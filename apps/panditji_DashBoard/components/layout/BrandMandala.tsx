// apps/panditji_DashBoard/components/layout/BrandMandala.tsx
//
// Faint gold mandala behind the navy brand panel of the sign-in and
// registration pages. Decorative only (hidden from screen readers).

export default function BrandMandala({ className = "" }: { className?: string }) {
  const petals = Array.from({ length: 12 }, (_, i) => i * 30);
  return (
    <svg
      viewBox="0 0 200 200"
      aria-hidden
      fill="none"
      stroke="#D6AF43"
      strokeWidth={1}
      className={`pointer-events-none absolute -bottom-48 -right-44 h-[560px] w-[560px] opacity-[0.16] ${className}`}
    >
      <circle cx="100" cy="100" r="14" />
      <circle cx="100" cy="100" r="24" />
      <circle cx="100" cy="100" r="80" />
      <circle cx="100" cy="100" r="96" />
      {petals.map((deg) => (
        <ellipse key={`a${deg}`} cx="100" cy="52" rx="11" ry="26" transform={`rotate(${deg} 100 100)`} />
      ))}
      {petals.map((deg) => (
        <ellipse key={`b${deg}`} cx="100" cy="20" rx="7" ry="14" transform={`rotate(${deg + 15} 100 100)`} />
      ))}
    </svg>
  );
}
