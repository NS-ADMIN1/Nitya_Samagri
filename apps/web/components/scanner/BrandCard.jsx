"use client";

// components/scanner/BrandCard.jsx — one product in the chosen size: photo,
// brand, name, size, price, MRP and discount, and stock — all from the store.
// Tap the card to use it in the list, or add it to the cart straight away.

import { useState } from "react";
import { formatPrice } from "../../lib/format";
import Icon from "../ui/Icon";
import PhotoPlaceholder from "../ui/PhotoPlaceholder";

export default function BrandCard({ choice, name, sizeText, qty, selected, inCart, onSelect, onAdd }) {
  const { product, option } = choice;
  const [state, setState] = useState("idle"); // idle | adding | added
  const [error, setError] = useState("");
  const image = option.imageUrl || product.imageUrl;
  const out = !option.inStock;

  const add = async () => {
    setState("adding");
    setError("");
    const result = await onAdd(choice);
    if (result.ok) {
      setState("added");
    } else {
      setState("idle");
      setError(result.message);
    }
  };

  const added = state === "added" || (inCart && selected);

  return (
    <div
      className={`flex flex-col gap-3 bg-white p-3 ${out ? "border border-line bg-offwhite opacity-75" : selected ? "border-2 border-navy" : "border border-line"}`}
    >
      <label className={`flex gap-3 ${out ? "cursor-not-allowed" : "cursor-pointer"}`}>
        <div className="h-[76px] w-[76px] shrink-0 overflow-hidden bg-mist">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <PhotoPlaceholder size={24} />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {product.brand && <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-gold-ink">{product.brand}</p>}
          <p className="text-sm font-semibold leading-snug">
            {product.name}
            {sizeText && <span className="font-medium text-slate"> · {sizeText}</span>}
          </p>
          <p className="flex flex-wrap items-baseline gap-x-2">
            <b className="text-base">{formatPrice(option.price)}</b>
            {option.mrp > option.price && (
              <s className="text-xs text-slate">
                <span className="sr-only">MRP </span>
                {formatPrice(option.mrp)}
              </s>
            )}
            {option.discountPct > 0 && (
              <span className="bg-navy px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white">{option.discountPct}% OFF</span>
            )}
          </p>
          <p className={`text-xs font-semibold ${out ? "text-danger" : "text-success"}`}>
            {out ? "Out of stock" : option.lowStock ? `Only ${option.stock} left` : "In stock"}
          </p>
        </div>
        {!out && (
          <input
            type="radio"
            name={`brand-${name}`}
            checked={selected}
            onChange={onSelect}
            aria-label={`Use ${product.brand || product.name} in my list`}
            className="mt-1 h-[22px] w-[22px] shrink-0 accent-navy"
          />
        )}
      </label>

      {!out && (
        <div className="flex items-center justify-between gap-3">
          <span className={`text-xs ${selected ? "font-bold text-navy" : "text-slate"}`}>
            {selected ? (
              <span className="inline-flex items-center gap-1">
                <Icon name="check" size={14} strokeWidth={3} className="text-gold-ink" /> In your list
              </span>
            ) : (
              "Tap to use in your list"
            )}
          </span>
          <button
            type="button"
            onClick={add}
            disabled={state === "adding"}
            aria-live="polite"
            className={`btn min-h-[44px] px-3.5 text-xs ${added ? "btn-navy" : "btn-gold"}`}
          >
            {state === "adding" ? (
              "Adding…"
            ) : added ? (
              <>
                <Icon name="check" size={14} /> Added · {qty}
              </>
            ) : (
              `Add to cart${qty > 1 ? ` · ${qty}` : ""}`
            )}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
