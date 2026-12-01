"use client";

// components/scanner/ListReview.jsx — "We found N items". Every item read off
// the list, with what was written, whether it is in our store, and what the
// scanner fixed (spelling, repeats). Items can be renamed (searched again,
// without AI), removed, put back, or added by hand. An item the store
// doesn't have is never dropped quietly: the customer corrects it, keeps it
// as a reminder, or removes it.

import { useState } from "react";
import { matchNames } from "../../lib/scannerApi";
import { isMatched, notFoundOpen, sizeQueue, toListItem } from "../../lib/scannerFlow";
import { manualItemId } from "../../lib/scannerStore";
import Icon from "../ui/Icon";

function Tag({ tone = "plain", children }) {
  const tones = {
    good: "bg-[#E6F0E9] text-success",
    warn: "bg-[#FFF3D6] text-gold-ink",
    plain: "bg-mist text-navy",
  };
  return <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>;
}

function NameSearch({ initial, label, buttonLabel = "Search", onFound, onCancel }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const search = async (e) => {
    e.preventDefault();
    const value = name.trim();
    if (!value) return;
    setBusy(true);
    setError("");
    const res = await matchNames([{ name: value }]);
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onFound(value, res.data[0]);
  };

  return (
    <form onSubmit={search} className="flex flex-col gap-2">
      <label className="text-xs font-semibold">
        {label}
        <span className="mt-1 flex gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="input min-w-0 flex-1" />
          <button type="submit" disabled={busy || !name.trim()} className="btn btn-gold px-4">
            {busy ? "…" : buttonLabel}
          </button>
        </span>
      </label>
      {error && (
        <p role="alert" className="text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}
      {onCancel && (
        <button type="button" onClick={onCancel} className="self-start py-1 text-[13px] font-semibold underline">
          Cancel
        </button>
      )}
    </form>
  );
}

/** A new name was searched: the item starts again with what the store has for it. */
function renamed(item, name, match) {
  return toListItem({ ...item, name, match, nameChanged: true }, { id: item.id, manual: item.manual });
}

function ItemRow({ item, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const matched = isMatched(item);
  const written = item.written?.[0];

  if (item.removed) {
    return (
      <li className="flex items-center justify-between gap-3 border border-dashed border-field px-4 py-3 text-slate">
        <span className="text-sm line-through">{item.name}</span>
        <button type="button" onClick={() => onUpdate(item.id, (i) => ({ ...i, removed: false }))} className="min-h-[40px] text-[13px] font-semibold text-navy underline">
          Put back
        </button>
      </li>
    );
  }

  const notFound = !matched && !item.keptAsReminder;

  return (
    <li className={`flex flex-col gap-2 border px-4 py-3 ${notFound ? "border-2 border-gold-ink bg-[#FFFBEF]" : "border-line bg-white"}`}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="pt-2 text-base font-semibold">
          {item.name}
          {item.qty > 1 && <span className="font-medium text-slate"> · Qty {item.qty}</span>}
        </h2>
        <div className="flex shrink-0">
          {matched && (
            <button type="button" onClick={() => setEditing((v) => !v)} aria-label={`Edit ${item.name}`} className="flex h-11 w-11 items-center justify-center text-slate hover:text-navy">
              <Icon name="edit" size={18} />
            </button>
          )}
          <button
            type="button"
            onClick={() => onUpdate(item.id, (i) => ({ ...i, removed: true }))}
            aria-label={`Remove ${item.name}`}
            className="flex h-11 w-11 items-center justify-center text-slate hover:text-danger"
          >
            <Icon name="close" size={18} />
          </button>
        </div>
      </div>

      {written && !item.manual && (
        <p className="-mt-2 text-[13px] text-slate">
          You wrote: <span className="font-medium text-navy">{written}</span>
          {item.repeats > 1 && ` (${item.repeats} times)`}
        </p>
      )}

      <div className="flex flex-wrap gap-1.5">
        {matched ? (
          <Tag tone="good">
            <Icon name="check" size={12} strokeWidth={3} /> In our store
          </Tag>
        ) : item.keptAsReminder ? (
          <Tag tone="plain">Kept as a reminder</Tag>
        ) : (
          <Tag tone="warn">
            <Icon name="alert" size={12} strokeWidth={2.5} /> Not found in our store
          </Tag>
        )}
        {matched && item.match.match === "close" && <Tag tone="warn">Close match — please check</Tag>}
        {item.nameChanged && !item.manual && <Tag>{item.language === "hi" ? "Read from Hindi" : "Spelling fixed"}</Tag>}
        {item.repeats > 1 && <Tag>Repeat merged</Tag>}
        {item.sizeWritten && <Tag>Size on list: {item.sizeWritten}</Tag>}
        {item.confidence === "low" && <Tag tone="warn">Hard to read — please check</Tag>}
      </div>

      {(editing || notFound) && (
        <NameSearch
          initial={item.name}
          label={notFound ? "Try another name" : "Change the item"}
          onFound={(name, match) => {
            onUpdate(item.id, (i) => renamed(i, name, match));
            setEditing(false);
          }}
          onCancel={editing ? () => setEditing(false) : undefined}
        />
      )}

      {notFound && (
        <div className="flex flex-wrap gap-4">
          <button type="button" onClick={() => onUpdate(item.id, (i) => ({ ...i, keptAsReminder: true }))} className="min-h-[40px] text-[13px] font-semibold underline">
            Keep as reminder
          </button>
        </div>
      )}
      {item.keptAsReminder && !matched && (
        <button type="button" onClick={() => onUpdate(item.id, (i) => ({ ...i, keptAsReminder: false }))} className="min-h-[40px] self-start text-[13px] font-semibold underline">
          Search again
        </button>
      )}
    </li>
  );
}

export default function ListReview({ list, onUpdate, onAddItem, onNext, onRescan }) {
  const [adding, setAdding] = useState(false);
  const items = list.items;
  const active = items.filter((i) => !i.removed);
  const toAsk = sizeQueue(items).length;
  const open = notFoundOpen(items).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="heading-display text-[26px] md:text-[32px]">
            We found {active.length} item{active.length === 1 ? "" : "s"}
          </h1>
          <p className="text-sm leading-relaxed text-slate">
            {list.linesRead} line{list.linesRead === 1 ? "" : "s"} read
            {list.repeatsMerged > 0 && `, ${list.repeatsMerged} repeat${list.repeatsMerged === 1 ? "" : "s"} merged`}. Fix anything
            that looks wrong, then choose sizes.
          </p>
        </div>
        <button type="button" onClick={onRescan} className="min-h-[44px] shrink-0 text-sm font-semibold underline">
          Rescan
        </button>
      </div>

      {list.readWith === "basic" && (
        <p className="rounded bg-mist p-3 text-[13px] text-slate">
          Your list was read without AI, so spellings weren't checked. Edit any item that looks wrong.
        </p>
      )}
      {list.truncated && (
        <p className="rounded bg-mist p-3 text-[13px] text-slate">
          Only the first {list.maxItems} items were read. Add the rest by hand below, or scan them separately.
        </p>
      )}

      <ul className="flex flex-col gap-2.5">
        {items.map((item) => (
          <ItemRow key={item.id} item={item} onUpdate={onUpdate} />
        ))}
      </ul>

      {adding ? (
        <div className="border border-line bg-white p-4">
          <NameSearch
            initial=""
            label="Item name"
            buttonLabel="Add"
            onFound={(name, match) => {
              onAddItem(
                toListItem(
                  { id: manualItemId(items), name, written: [name], qty: 1, sizeWritten: null, nameChanged: false, repeats: 1, language: "en", confidence: "high", match },
                  { manual: true }
                )
              );
              setAdding(false);
            }}
            onCancel={() => setAdding(false)}
          />
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="flex min-h-[48px] items-center justify-center gap-2 border border-dashed border-field bg-white text-sm font-semibold">
          <Icon name="plus" size={18} />
          Add an item
        </button>
      )}

      {open > 0 && (
        <p className="text-[13px] font-semibold text-gold-ink">
          {open} item{open === 1 ? " needs" : "s need"} a look — you can fix {open === 1 ? "it" : "them"} later too.
        </p>
      )}
      <div className="sticky bottom-0 z-30 -mx-4 flex flex-col border-t border-line bg-white px-4 py-3 shadow-[0_-8px_24px_rgba(7,28,66,0.06)] md:static md:mx-0 md:border-0 md:p-0 md:shadow-none">
        <button type="button" disabled={toAsk === 0} onClick={onNext} className="btn btn-gold min-h-[52px]">
          {toAsk === 0 ? "No items from our store yet" : `Choose sizes · ${toAsk} item${toAsk === 1 ? "" : "s"}`}
        </button>
      </div>
    </div>
  );
}
