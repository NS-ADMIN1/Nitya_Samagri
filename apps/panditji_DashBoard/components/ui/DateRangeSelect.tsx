"use client";

// apps/panditji_DashBoard/components/ui/DateRangeSelect.tsx
//
// "All time / Last 7 days / Last 30 days / …" picker for lists. When the
// screen allows "Custom dates…", two date boxes appear next to it. Dates
// can only be chosen between the day the Pandit joined and today.

import { DATE_RANGE_LABEL, type DateRange } from "../../lib/types";
import { toISODate } from "../../lib/format";
import Icon from "./Icon";
import { Select } from "./Field";

interface DateRangeSelectProps<R extends DateRange> {
  value: R;
  onChange: (value: R) => void;
  /** Which ranges this list offers, in order. */
  options: R[];
  /** yyyy-mm-dd; used only with "custom". */
  from?: string;
  to?: string;
  onCustomChange?: (from: string, to: string) => void;
  /** Earliest date allowed (yyyy-mm-dd), e.g. the joining date. */
  min?: string;
  label?: string;
}

export default function DateRangeSelect<R extends DateRange>({
  value,
  onChange,
  options,
  from = "",
  to = "",
  onCustomChange,
  min,
  label = "Date range",
}: DateRangeSelectProps<R>) {
  const today = toISODate(new Date());

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="flex items-center gap-2 text-muted">
        <Icon name="calendar" size={18} />
        <Select value={value} onChange={(e) => onChange(e.target.value as R)} aria-label={label} className="w-auto min-w-[160px]">
          {options.map((opt) => (
            <option key={opt} value={opt}>
              {DATE_RANGE_LABEL[opt]}
            </option>
          ))}
        </Select>
      </span>
      {value === "custom" && onCustomChange && (
        <span className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="From date"
            value={from}
            min={min}
            max={to || today}
            onChange={(e) => onCustomChange(e.target.value, to)}
            className="h-11 rounded-[10px] border border-field bg-white px-3 text-sm text-navy"
          />
          <span className="text-sm text-slate">to</span>
          <input
            type="date"
            aria-label="To date"
            value={to}
            min={from || min}
            max={today}
            onChange={(e) => onCustomChange(from, e.target.value)}
            className="h-11 rounded-[10px] border border-field bg-white px-3 text-sm text-navy"
          />
        </span>
      )}
    </div>
  );
}
