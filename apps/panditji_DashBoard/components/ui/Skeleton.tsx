// apps/panditji_DashBoard/components/ui/Skeleton.tsx
//
// Grey shimmering placeholder shown while numbers or rows load (the
// animation is in app/globals.css and stops when the device asks for
// reduced motion). Size it with Tailwind classes, e.g. "h-7 w-28".

interface SkeletonProps {
  className?: string;
}

export default function Skeleton({ className = "h-3.5 w-full" }: SkeletonProps) {
  return <span aria-hidden className={`ns-skeleton block ${className}`} />;
}
