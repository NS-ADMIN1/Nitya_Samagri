"use client";

// components/scanner/TypeListForm.jsx — "Type your list instead". Works even
// when photo scanning is busy or today's scans are used up: the list is then
// read line by line, and still matched to real products.

import { useState } from "react";
import Icon from "../ui/Icon";

const MAX_CHARS = 2000;

export default function TypeListForm({ notice, onSubmit, onBack }) {
  const [text, setText] = useState("");
  const empty = text.trim().length === 0;

  const submit = (e) => {
    e.preventDefault();
    if (!empty) onSubmit(text.trim());
  };

  return (
    <div className="site-container flex max-w-[640px] flex-col gap-5 py-6 md:py-10">
      <button type="button" onClick={onBack} className="inline-flex min-h-[44px] items-center gap-1 self-start text-sm font-semibold">
        <Icon name="chevronLeft" size={18} />
        Back
      </button>
      <div className="flex flex-col gap-1.5">
        <h1 className="heading-display text-[26px] md:text-[32px]">Type your list</h1>
        <p className="text-sm text-slate">One item per line. Sizes and quantities are fine too, like “Desi ghee 1 kg” or “Kapoor x2”.</p>
      </div>
      {notice}
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label htmlFor="typed-list" className="text-sm font-semibold">
          Your list
        </label>
        <textarea
          id="typed-list"
          rows={8}
          maxLength={MAX_CHARS}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Desi ghee 1 kg\nKapoor\nAgarbatti\nRoli"}
          className="input min-h-[200px] py-3 leading-relaxed"
        />
        <p className="text-right text-xs text-slate">
          {text.length} / {MAX_CHARS}
        </p>
        <button type="submit" disabled={empty} className="btn btn-gold min-h-[52px]">
          Find my items
        </button>
      </form>
    </div>
  );
}
