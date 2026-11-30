"use client";

// apps/panditji_DashBoard/components/ui/SearchInput.tsx
//
// The search box above every list. Waits until typing pauses (300 ms)
// before calling onSearch, so the server is not asked on every key press.

import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";

interface SearchInputProps {
  value: string;
  onSearch: (value: string) => void;
  /** Also used as the accessible name, e.g. "Search order ID". */
  placeholder: string;
  className?: string;
}

export default function SearchInput({ value, onSearch, placeholder, className = "" }: SearchInputProps) {
  const [text, setText] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Follow outside changes (e.g. "Clear filters").
  useEffect(() => setText(value), [value]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  function change(next: string) {
    setText(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onSearch(next), 300);
  }

  return (
    <label
      className={`flex h-11 min-w-0 max-w-[360px] flex-1 basis-60 items-center gap-2.5 rounded-[10px] border border-field bg-white px-3.5 text-muted focus-within:border-navy ${className}`}
    >
      <Icon name="search" />
      <input
        type="search"
        value={text}
        onChange={(e) => change(e.target.value)}
        aria-label={placeholder}
        placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent font-sans text-sm text-navy outline-none placeholder:text-muted"
      />
    </label>
  );
}
