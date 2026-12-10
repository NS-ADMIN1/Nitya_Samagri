"use client";

// components/scanner/BrandStep.jsx — "Choose a brand for each item". For
// each item's chosen size, every product the store has in that size, with
// live price and stock. One item is open at a time. A brand can be used in
// the list, or added to the cart on its own right here.

import { useState } from "react";
import { useCartStore } from "../../lib/cartStore";
import { formatPrice } from "../../lib/format";
import {
  MAX_QTY,
  brandState,
  chooseOption,
  choicesForSize,
  estimate,
  itemTotal,
  progress,
  setQty,
  sizeLabel,
  sizeQueue,
} from "../../lib/scannerFlow";
import Icon from "../ui/Icon";
import QuantityStepper from "../ui/QuantityStepper";
import BrandCard from "./BrandCard";

function ItemSection({ item, index, open, onToggle, onUpdate, onEditSize }) {
  const addItem = useCartStore((s) => s.addItem);
  const state = brandState(item);
  const choices = choicesForSize(item, item.sizeKey);
  const size = sizeLabel(item, item.sizeKey);

  const addToCart = async ({ product, option, key }) => {
    const result = await addItem(
      {
        productId: product.productId,
        variantId: option.variantId || undefined,
        name: product.name,
        variantLabel: option.label || undefined,
        price: option.price,
        mrp: option.mrp,
        image: option.imageUrl || product.imageUrl || undefined,
      },
      item.qty
    );
    if (result.ok) onUpdate(item.id, (i) => ({ ...chooseOption(i, key), inCart: true }));
    return result;
  };

  const tag = {
    picked: <span className="text-xs font-bold text-success">PICKED</span>,
    todo: <span className="text-xs font-bold text-gold-ink">TO DO</span>,
    none: <span className="text-xs font-bold text-danger">OUT OF STOCK</span>,
    skipped: null,
  }[state];

  return (
    <section aria-labelledby={`brand-${item.id}`} className={`border bg-white ${state === "todo" && !open ? "border-gold-ink" : "border-line"}`}>
      <button
        type="button"
        id={`brand-${item.id}`}
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left"
      >
        <span className="flex flex-1 flex-col gap-0.5">
          <b className="text-[15px]">
            {index + 1} · {item.name} · {size}
            {item.qty > 1 && ` · Qty ${item.qty}`}
          </b>
          <span className="text-[13px] text-slate">
            {state === "picked"
              ? `${(choices.find((c) => c.key === item.optionKey)?.product.brand) || "Chosen"} · ${formatPrice(itemTotal(item))}${item.brandAuto ? " · the only one in stock" : ""}`
              : state === "none"
                ? `No brand has ${size} in stock right now`
                : `${choices.filter((c) => c.option.inStock).length} brands in stock · choose one`}
          </span>
        </span>
        {tag}
        <Icon name="chevronRight" size={18} className={open ? "-rotate-90" : "rotate-90"} />
      </button>

      {open && (
        <div className="flex flex-col gap-2.5 border-t border-line p-3">
          {choices.map((choice) => (
            <BrandCard
              key={choice.key}
              choice={choice}
              name={item.id}
              sizeText={choice.option.label || null}
              qty={item.qty}
              selected={item.optionKey === choice.key}
              inCart={item.inCart}
              onSelect={() => onUpdate(item.id, (i) => chooseOption(i, choice.key))}
              onAdd={addToCart}
            />
          ))}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <QuantityStepper value={item.qty} max={MAX_QTY} onChange={(q) => onUpdate(item.id, (i) => setQty(i, q))} label={`How many ${item.name}`} />
            <button type="button" onClick={() => onEditSize(item.id)} className="min-h-[44px] text-[13px] font-semibold underline">
              Change size
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export default function BrandStep({ items, startAt = null, onUpdate, onBack, onDone, onEditSize }) {
  const queue = sizeQueue(items);
  const withSize = queue.filter((i) => i.sizeKey);
  const skipped = queue.filter((i) => !i.sizeKey);
  const [openId, setOpenId] = useState(
    () => (startAt && withSize.some((i) => i.id === startAt) ? startAt : (withSize.find((i) => brandState(i) === "todo") || withSize[0])?.id) || null
  );
  const { brandsDone, brandsTotal } = progress(items);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="heading-display text-[24px] md:text-[30px]">Choose a brand for each item</h1>
        <p className="text-sm leading-relaxed text-slate">
          Live prices and stock from our store. Tap a card to use it in your list, or add it to your cart now.
        </p>
      </div>

      <div className="flex flex-col gap-2.5">
        {withSize.map((item, i) => (
          <ItemSection
            key={item.id}
            item={item}
            index={i}
            open={openId === item.id}
            onToggle={() => setOpenId(openId === item.id ? null : item.id)}
            onUpdate={onUpdate}
            onEditSize={onEditSize}
          />
        ))}
        {skipped.map((item) => (
          <div key={item.id} className="flex items-center gap-3 border border-line bg-mist px-4 py-3">
            <span className="flex flex-1 flex-col gap-0.5">
              <b className="text-[15px] text-slate">{item.name}</b>
              <span className="text-[13px] text-slate">{item.match.sizes.some((s) => s.inStock) ? "Skipped — no size chosen" : "No size in stock right now"}</span>
            </span>
            {item.match.sizes.some((s) => s.inStock) && (
              <button type="button" onClick={() => onEditSize(item.id)} className="min-h-[44px] text-[13px] font-semibold underline">
                Choose size
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="sticky bottom-0 z-30 -mx-4 flex items-center gap-3 border-t border-line bg-white px-4 py-3 shadow-[0_-8px_24px_rgba(7,28,66,0.06)] md:static md:mx-0 md:border-0 md:p-0 md:shadow-none">
        <button type="button" onClick={onBack} className="btn btn-outline hidden md:inline-flex">
          Back to sizes
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-slate">
            {brandsDone} of {brandsTotal} picked
          </p>
          <p className="text-base font-bold">Est. {formatPrice(estimate(items, { onlySelected: false }))}</p>
        </div>
        <button type="button" onClick={onDone} className="btn btn-gold">
          Review list
        </button>
      </div>
    </div>
  );
}