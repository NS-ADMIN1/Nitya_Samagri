"use client";

// apps/panditji_DashBoard/components/ui/ChipPicker.tsx
//
// Pick several choices by tapping chips (languages, poojas). Used by the
// registration form and My Profile, so both offer the same choices.
//
// A choice that isn't in `options` (typed with "+ Other", or saved earlier)
// still shows, selected, so it is never lost when the form is saved.

import { useState, type ReactNode } from "react";
import Icon from "./Icon";

interface ChipPickerProps {
  id: string;
  label: ReactNode;
  options: string[];
  value: string[];
  onChange: (value: string[]) => void;
  /** 44px chips (registration form, easy to tap on a phone). Default 36px. */
  large?: boolean;
  /** Shows "+ Other" to add a choice that isn't in the list. */
  other?: { button: string; placeholder: string; add: string; cancel: string; maxLength?: number };
  /** Right side of the label row, e.g. "3 selected". */
  aside?: ReactNode;
  error?: string;
}

export default function ChipPicker({ id, label, options, value, onChange, large = false, other, aside, error }: ChipPickerProps) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");

  const has = (v: string) => value.some((x) => x.toLowerCase() === v.toLowerCase());
  const extras = value.filter((v) => !options.some((o) => o.toLowerCase() === v.toLowerCase()));
  const chips = [...options, ...extras];

  const toggle = (opt: string) =>
    onChange(has(opt) ? value.filter((v) => v.toLowerCase() !== opt.toLowerCase()) : [...value, opt]);

  function addOther() {
    const v = text.trim().replace(/\s+/g, " ");
    if (v && !has(v)) onChange([...value, v]);
    setText("");
    setAdding(false);
  }

  const size = large ? "h-11 px-4 text-sm" : "h-9 px-3.5 text-[13px]";
  const errorId = error ? `${id}-error` : undefined;

  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={errorId} aria-invalid={error ? true : undefined}>
      <legend className="mb-2 flex w-full flex-wrap items-baseline justify-between gap-2 text-[13px] font-semibold text-navy">
        <span>{label}</span>
        {aside && <span className="font-medium text-muted">{aside}</span>}
      </legend>
      <div className="flex flex-wrap gap-2">
        {chips.map((opt) => {
          const on = has(opt);
          return (
            <button
              key={opt}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(opt)}
              className={`inline-flex items-center gap-1.5 rounded-full border font-medium ${size} ${on ? "border-navy bg-navy text-white" : "border-field bg-white text-navy hover:border-navy"}`}
            >
              {on && large && <Icon name="check" size={15} strokeWidth={2.6} className="text-gold" />}
              {opt}
            </button>
          );
        })}

        {other && !adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className={`rounded-full border border-dashed border-saffron-ink bg-white font-semibold text-saffron-ink hover:bg-saffron-soft ${size}`}
          >
            {other.button}
          </button>
        )}
      </div>

      {other && adding && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            id={`${id}-other`}
            aria-label={other.placeholder}
            placeholder={other.placeholder}
            value={text}
            maxLength={other.maxLength ?? 40}
            autoFocus
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addOther();
              }
              if (e.key === "Escape") setAdding(false);
            }}
            className="h-11 min-w-0 flex-1 rounded-[10px] border border-field bg-white px-3.5 text-sm text-navy outline-none placeholder:text-muted focus:border-navy focus:ring-2 focus:ring-gold/60"
          />
          <button type="button" onClick={addOther} className="h-11 rounded-[10px] border border-navy bg-navy px-4 text-sm font-semibold text-white">
            {other.add}
          </button>
          <button type="button" onClick={() => { setText(""); setAdding(false); }} className="h-11 rounded-[10px] px-3 text-sm font-semibold text-navy hover:bg-mist">
            {other.cancel}
          </button>
        </div>
      )}

      {error && (
        <span id={errorId} role="alert" className="text-[12.5px] font-medium text-danger">
          {error}
        </span>
      )}
    </fieldset>
  );
}
