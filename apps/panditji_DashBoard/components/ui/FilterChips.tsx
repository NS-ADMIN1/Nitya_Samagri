"use client";

// apps/panditji_DashBoard/components/ui/FilterChips.tsx
//
// A row of pill buttons for picking one filter (status, period, type), each
// with an optional count. The selected chip is navy.

interface ChipOption<T extends string> {
  id: T;
  label: string;
  /** Shown after the label, e.g. "Pending 16". */
  count?: number;
}

interface FilterChipsProps<T extends string> {
  options: ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** What the chips choose, for screen readers, e.g. "Commission status". */
  label: string;
  size?: "md" | "sm";
  className?: string;
}

export default function FilterChips<T extends string>({ options, value, onChange, label, size = "md", className = "" }: FilterChipsProps<T>) {
  return (
    <div role="group" aria-label={label} className={`flex flex-wrap gap-2 ${className}`}>
      {options.map((opt) => {
        const on = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(opt.id)}
            className={[
              "inline-flex items-center gap-1.5 rounded-full border font-medium transition-colors",
              size === "sm" ? "h-8 px-3 text-[12.5px]" : "h-9 px-3.5 text-[13px]",
              on ? "border-navy bg-navy text-white" : "border-field bg-white text-navy hover:border-navy",
            ].join(" ")}
          >
            {opt.label}
            {opt.count !== undefined && <span className="num text-[11px] font-bold opacity-85">{opt.count.toLocaleString("en-IN")}</span>}
          </button>
        );
      })}
    </div>
  );
}
