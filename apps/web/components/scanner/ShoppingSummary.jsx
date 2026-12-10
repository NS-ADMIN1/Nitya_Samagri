"use client";

// components/scanner/ShoppingSummary.jsx — "Your shopping list": every item
// with its chosen brand, size, quantity and price. Tick what to add now —
// one, a few, or everything — and the cart checks each price and stock again
// as it takes them. Nothing is cleared from the list; items not ready (not
// found, skipped, no stock) stay below as reminders.

import { formatPrice } from "../../lib/format";
import { MAX_QTY, chosenChoice, estimate, itemTotal, notReadyItems, readyItems, setQty, sizeLabel } from "../../lib/scannerFlow";
import Icon from "../ui/Icon";
import PhotoPlaceholder from "../ui/PhotoPlaceholder";
import QuantityStepper from "../ui/QuantityStepper";

function Row({ item, onUpdate, onEditBrand }) {
  const chosen = chosenChoice(item);
  const image = chosen.option.imageUrl || chosen.product.imageUrl;
  const meta = [chosen.product.brand, sizeLabel(item, item.sizeKey)].filter(Boolean).join(" · ");

  return (
    <li className={`flex flex-col gap-2 bg-white p-3 ${item.selected && !item.inCart ? "border-2 border-navy" : "border border-line"}`}>
      <div className="flex items-start gap-3">
        {item.inCart ? (
          <span className="mt-2 flex h-[22px] w-[22px] shrink-0 items-center justify-center bg-success text-white" aria-label="In your cart">
            <Icon name="check" size={14} strokeWidth={3} />
          </span>
        ) : (
          <input
            type="checkbox"
            checked={item.selected}
            onChange={() => onUpdate(item.id, (i) => ({ ...i, selected: !i.selected }))}
            aria-label={`Select ${item.name}`}
            className="mt-2 h-[22px] w-[22px] shrink-0 accent-navy"
          />
        )}
        <div className="h-14 w-14 shrink-0 overflow-hidden bg-mist">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <PhotoPlaceholder size={20} />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-[15px] font-semibold">{item.name}</p>
          <p className="text-[13px] text-slate">{meta}</p>
          <p className="text-[15px] font-bold">{formatPrice(itemTotal(item))}</p>
          {item.inCart && <p className="text-xs font-semibold text-success">In your cart</p>}
          {item.cartMessage && (
            <p role="alert" className="text-[13px] font-semibold text-danger">
              {item.cartMessage}
            </p>
          )}
          {item.priceChanged && (
            <p className="text-xs text-gold-ink">
              Price changed to {formatPrice(item.priceChanged.to)} (was {formatPrice(item.priceChanged.from)}). Your cart has today’s price.
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 pl-[34px]">
        <QuantityStepper value={item.qty} max={MAX_QTY} onChange={(q) => onUpdate(item.id, (i) => ({ ...setQty(i, q), inCart: false }))} label={`How many ${item.name}`} />
        <div className="flex gap-4">
          <button type="button" onClick={() => onEditBrand(item.id)} className="min-h-[40px] text-[13px] font-semibold underline">
            Edit
          </button>
          <button type="button" onClick={() => onUpdate(item.id, (i) => ({ ...i, removed: true }))} className="min-h-[40px] text-[13px] font-semibold text-danger underline">
            Remove
          </button>
        </div>
      </div>
    </li>
  );
}

export default function ShoppingSummary({ items, busy, onUpdate, onEditBrand, onEditSize, onReview, onAdd }) {
  const ready = readyItems(items);
  const notReady = notReadyItems(items);
  const addable = ready.filter((i) => !i.inCart);
  const selected = addable.filter((i) => i.selected);
  const allTicked = addable.length > 0 && selected.length === addable.length;

  const tickAll = () => {
    const ids = new Set(addable.map((i) => i.id));
    for (const item of items) if (ids.has(item.id)) onUpdate(item.id, (i) => ({ ...i, selected: !allTicked }));
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="heading-display text-[24px] md:text-[30px]">Your shopping list</h1>
        <p className="text-sm leading-relaxed text-slate">Tick what you want now. Add one, a few, or everything — your list stays saved.</p>
      </div>

      {ready.length > 0 && (
        <>
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold">
              {ready.length} item{ready.length === 1 ? "" : "s"} ready
            </span>
            {addable.length > 0 && (
              <button type="button" onClick={tickAll} className="min-h-[40px] text-[13px] font-semibold underline">
                {allTicked ? "Clear all" : "Select all"}
              </button>
            )}
          </div>
          <ul className="flex flex-col gap-2">
            {ready.map((item) => (
              <Row key={item.id} item={item} onUpdate={onUpdate} onEditBrand={onEditBrand} />
            ))}
          </ul>
        </>
      )}

      {notReady.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-[13px] font-semibold">Not added (still on your list)</p>
          {notReady.map(({ item, reason }) => (
            <div key={item.id} className="flex items-center gap-3 border border-line bg-mist px-4 py-3">
              <span className="flex flex-1 flex-col gap-0.5">
                <b className="text-[15px]">{item.name}</b>
                <span className="text-[13px] text-slate">{reason}</span>
              </span>
              {item.match?.status === "matched" && item.sizeKey ? (
                <button type="button" onClick={() => onEditBrand(item.id)} className="min-h-[40px] text-[13px] font-semibold underline">
                  Choose brand
                </button>
              ) : item.match?.status === "matched" && item.match.sizes.some((s) => s.inStock) ? (
                <button type="button" onClick={() => onEditSize(item.id)} className="min-h-[40px] text-[13px] font-semibold underline">
                  Choose size
                </button>
              ) : item.match?.status !== "matched" ? (
                <button type="button" onClick={onReview} className="min-h-[40px] text-[13px] font-semibold underline">
                  Search again
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {addable.length > 0 && (
        <div className="flex flex-col gap-2">
          <button type="button" disabled={busy} onClick={() => onAdd(addable)} className="btn btn-outline">
            Add all available ({addable.length})
          </button>
          <p className="text-center text-xs text-slate">Prices and stock are checked again when you add.</p>
        </div>
      )}

      {/* One row on phones, so it stays below the help button. */}
      <div className="sticky bottom-0 z-30 -mx-4 flex items-center gap-3 border-t border-line bg-white px-4 py-3 shadow-[0_-8px_24px_rgba(7,28,66,0.06)] md:static md:mx-0 md:border-0 md:p-0 md:shadow-none">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-slate">
            {selected.length} of {addable.length} selected
          </p>
          <p className="text-base font-bold">Est. {formatPrice(estimate(items))}</p>
        </div>
        <button type="button" disabled={busy || selected.length === 0} onClick={() => onAdd(selected)} className="btn btn-gold min-h-[52px] px-4">
          {busy ? "Adding…" : `Add selected (${selected.length})`}
        </button>
      </div>
    </div>
  );
}