"use client";

// components/scanner/SizeStep.jsx — "What size of Desi Ghee would you like?",
// one item at a time, as a short conversation. Only sizes the store has are
// shown; sold-out sizes stay visible but can't be picked. An item with one
// size in stock gets it picked automatically; an item sold out in every size
// is skipped or removed by the customer. The next item is only asked once
// the current one is answered (picked or skipped), and any earlier answer
// can be changed.

import { useState } from "react";
import {
  chooseSize,
  firstOpenSize,
  sizeAnswered,
  sizeLabel,
  sizeQuestion,
  sizeQueue,
  sizesInStock,
  skipSize,
  suggestedSize,
} from "../../lib/scannerFlow";
import Icon from "../ui/Icon";

const DONE = "__done__";

function Assistant({ children, avatar = false }) {
  return (
    <div className={`flex max-w-[460px] items-end gap-2.5 ${avatar ? "" : "pl-[42px]"}`}>
      {avatar && (
        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center bg-navy text-gold">
          <Icon name="scan" size={16} strokeWidth={2} />
        </span>
      )}
      <p className="border border-line bg-white px-3.5 py-2.5 text-[15px] leading-snug">{children}</p>
    </div>
  );
}

function Answer({ text, onChange }) {
  return (
    <div className="flex flex-col items-end gap-1 self-end">
      <p className="bg-navy px-3.5 py-2.5 text-[15px] font-medium text-white">{text}</p>
      {onChange && (
        <button type="button" onClick={onChange} className="py-0.5 text-xs font-semibold underline">
          Change
        </button>
      )}
    </div>
  );
}

function answerText(item) {
  if (item.sizeSkipped) return "Skipped";
  return `${sizeLabel(item, item.sizeKey)}${item.sizeAuto ? " · picked for you" : ""}`;
}

function Question({ item, onPick, onSkip, onRemove }) {
  const kind = sizeQuestion(item);
  const hint = suggestedSize(item);
  const [picked, setPicked] = useState(item.sizeKey || hint);

  if (kind === "none") {
    return (
      <>
        <Assistant avatar>
          <b>{item.name}</b> is sold out in every size right now. It stays on your list so you can add it later.
        </Assistant>
        <div className="flex flex-wrap gap-2.5 pl-[42px]">
          <button type="button" onClick={onSkip} className="btn btn-gold">
            Skip for now
          </button>
          <button type="button" onClick={onRemove} className="btn btn-outline">
            Remove from list
          </button>
        </div>
      </>
    );
  }

  if (kind === "auto") {
    const only = sizesInStock(item)[0];
    return (
      <>
        <Assistant avatar>
          <b>{item.name}</b> comes in one size we have in stock, so I picked it: <b>{sizeLabel(item, only.key)}</b>.
        </Assistant>
        <div className="flex flex-wrap gap-2.5 pl-[42px]">
          <button type="button" onClick={() => onPick(only.key)} className="btn btn-gold">
            Continue
          </button>
          <button type="button" onClick={onSkip} className="btn btn-outline">
            Skip item
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <Assistant avatar>
        What size of <b>{item.name}</b> would you like?
        {item.qty > 1 && ` (you need ${item.qty})`}
      </Assistant>
      <fieldset className="ml-[42px] flex flex-col gap-3 border border-line bg-white p-4">
        <legend className="sr-only">{item.name} size</legend>
        <p className="text-xs font-semibold uppercase tracking-[0.1em] text-slate">Sizes we stock</p>
        <div className="flex flex-wrap gap-2.5">
          {item.match.sizes.map((size) => {
            const on = picked === size.key;
            return size.inStock ? (
              <button
                key={size.key}
                type="button"
                aria-pressed={on}
                onClick={() => setPicked(size.key)}
                className={`flex min-h-[48px] min-w-[88px] flex-col items-center justify-center px-3.5 text-[15px] ${
                  on ? "border-2 border-navy bg-[#FFF6DC] font-bold" : "border border-field bg-white font-medium hover:border-navy"
                }`}
              >
                {sizeLabel(item, size.key)}
                {size.key === hint && <span className="text-[11px] font-semibold text-gold-ink">On your list</span>}
              </button>
            ) : (
              <button
                key={size.key}
                type="button"
                disabled
                className="flex min-h-[48px] min-w-[88px] flex-col items-center justify-center border border-line bg-mist px-3.5 text-[15px] text-slate"
              >
                <s>{sizeLabel(item, size.key)}</s>
                <span className="text-[11px]">Sold out</span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={!picked} onClick={() => onPick(picked)} className="btn btn-gold">
            {picked ? `Choose ${sizeLabel(item, picked)}` : "Pick a size"}
          </button>
          <button type="button" onClick={onSkip} className="min-h-[44px] text-sm font-semibold underline">
            Skip this item
          </button>
        </div>
      </fieldset>
    </>
  );
}

export default function SizeStep({ items, startAt = null, onUpdate, onBack, onDone }) {
  const queue = sizeQueue(items);
  // Followed by id, not position: removing an item shifts the positions.
  const [currentId, setCurrentId] = useState(() => {
    if (startAt && queue.some((q) => q.id === startAt)) return startAt; // "Change size" from a later step
    const open = firstOpenSize(items);
    return open === -1 ? DONE : queue[open].id;
  });
  let current = queue.findIndex((q) => q.id === currentId);
  if (current === -1) {
    const open = queue.findIndex((q) => !sizeAnswered(q));
    current = open === -1 ? queue.length : open;
  }
  const done = queue.filter(sizeAnswered).length;
  const item = queue[current];
  const setCurrent = (index) => setCurrentId(queue[index]?.id ?? DONE);

  /** The next item still to answer after `index` (the one just answered counts as answered). */
  const advance = (index) => {
    const after = queue.findIndex((q, i) => i > index && !sizeAnswered(q));
    const before = queue.findIndex((q, i) => i < index && !sizeAnswered(q));
    setCurrent(after !== -1 ? after : before !== -1 ? before : queue.length);
  };

  const pick = (key) => {
    onUpdate(item.id, (i) => chooseSize(i, key));
    advance(current);
  };
  const skip = () => {
    onUpdate(item.id, skipSize);
    advance(current);
  };
  const remove = () => {
    onUpdate(item.id, (i) => ({ ...i, removed: true }));
    advance(current);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="heading-display text-[24px] md:text-[30px]">Choose sizes</h1>
          <p className="text-[13px] font-semibold">
            {done} of {queue.length} chosen
          </p>
        </div>
        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${Math.max(queue.length, 1)}, minmax(0, 1fr))` }}>
          {queue.map((q, i) => (
            <span key={q.id} className={`h-1.5 ${sizeAnswered(q) ? "bg-navy" : i === current ? "bg-gold" : "bg-line"}`} />
          ))}
        </div>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {queue.map((q, i) => (
            <button
              key={q.id}
              type="button"
              aria-current={i === current ? "step" : undefined}
              onClick={() => setCurrent(i)}
              className={`flex min-h-[38px] shrink-0 items-center gap-1.5 bg-white px-3 text-[13px] ${
                i === current ? "border-2 border-navy font-semibold" : "border border-line"
              }`}
            >
              {sizeAnswered(q) && <Icon name="check" size={12} strokeWidth={3} className="text-success" />}
              {q.name}
              {q.sizeKey && <span className="text-slate">· {sizeLabel(q, q.sizeKey)}</span>}
            </button>
          ))}
        </div>
      </div>

      <section aria-label="Size questions" className="flex flex-col gap-3 bg-offwhite p-3 md:p-5">
        <Assistant avatar>Let’s pick sizes for your list. I’ll only show sizes we have.</Assistant>
        {queue.slice(0, Math.min(current, queue.length)).map((q, i) => (
          <div key={q.id} className="flex flex-col gap-3">
            <Assistant>
              {sizeQuestion(q) === "auto" ? (
                <>
                  <b>{q.name}</b> comes in one size, so I picked it for you.
                </>
              ) : (
                <>
                  What size of <b>{q.name}</b> would you like?
                </>
              )}
            </Assistant>
            <Answer text={sizeAnswered(q) ? answerText(q) : "Not answered yet"} onChange={() => setCurrent(i)} />
          </div>
        ))}

        {item ? (
          <Question key={item.id} item={item} onPick={pick} onSkip={skip} onRemove={remove} />
        ) : (
          <Assistant avatar>All set. Next, choose a brand for each item — with live prices and stock.</Assistant>
        )}
      </section>

      <div className="sticky bottom-0 z-30 -mx-4 grid grid-cols-[120px_minmax(0,1fr)] gap-2.5 border-t border-line bg-white px-4 py-3 md:static md:mx-0 md:border-0 md:p-0">
        <button type="button" onClick={() => (current > 0 && current <= queue.length ? setCurrent(current - 1) : onBack())} className="btn btn-outline">
          Back
        </button>
        <button type="button" disabled={done < queue.length} onClick={onDone} className="btn btn-gold">
          {done < queue.length ? `${queue.length - done} to go` : "See brands & prices"}
        </button>
      </div>
    </div>
  );
}
