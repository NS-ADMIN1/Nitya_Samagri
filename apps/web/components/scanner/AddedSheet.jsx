"use client";

// components/scanner/AddedSheet.jsx — after "Add selected" / "Add all": what
// the cart actually took (it checks each price and stock itself), what it
// didn't and why, and the cart's new total. The scanned list stays as it is.

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useCartStore } from "../../lib/cartStore";
import { formatPrice } from "../../lib/format";
import { chosenChoice, optionKey, sizeLabel } from "../../lib/scannerFlow";
import Icon from "../ui/Icon";

export default function AddedSheet({ outcome, sent, remaining, onClose }) {
  const summary = useCartStore((s) => s.summary);
  const headingRef = useRef(null);

  useEffect(() => {
    headingRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const byKey = new Map(outcome.results.map((r) => [optionKey(r.productId, r.variantId), r]));
  const rows = sent
    .map((item) => {
      const chosen = chosenChoice(item);
      return chosen ? { item, chosen, result: byKey.get(chosen.key) } : null;
    })
    .filter(Boolean);
  const added = rows.filter((r) => r.result?.status === "added");
  const notAdded = rows.filter((r) => r.result?.status !== "added");

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-navy-deep/60" />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="added-title"
        className="relative flex max-h-[88vh] w-full max-w-[520px] flex-col gap-4 overflow-y-auto bg-white px-5 pb-5 pt-3 shadow-elevated md:rounded-md md:pt-5"
      >
        <span aria-hidden="true" className="mx-auto h-1 w-10 bg-line md:hidden" />
        <div className="flex items-center gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center text-white ${added.length ? "bg-success" : "bg-gold-ink"}`}>
            <Icon name={added.length ? "check" : "alert"} size={22} strokeWidth={2.5} />
          </span>
          <div>
            <h2 id="added-title" ref={headingRef} tabIndex={-1} className="heading-display text-[22px] outline-none">
              {added.length ? `${added.length} product${added.length === 1 ? "" : "s"} added` : "Nothing was added"}
            </h2>
            <p className="text-[13px] text-slate">Checked with our store just now</p>
          </div>
        </div>

        {added.length > 0 && (
          <ul className="flex flex-col border-t border-line">
            {added.map(({ item, chosen, result }) => (
              <li key={item.id} className="flex items-center gap-3 border-b border-line py-3">
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="text-[15px] font-semibold">{item.name}</p>
                  <p className="text-[13px] text-slate">
                    {[chosen.product.brand, sizeLabel(item, item.sizeKey), `Qty ${item.qty}`].filter(Boolean).join(" · ")}
                  </p>
                  {result.priceChanged && (
                    <p className="text-xs text-gold-ink">
                      Price changed since your scan: now {formatPrice(result.priceChanged.to)}. Your cart has today’s price.
                    </p>
                  )}
                </div>
                <b className="text-[15px]">{formatPrice((result.priceChanged?.to ?? chosen.option.price) * item.qty)}</b>
              </li>
            ))}
          </ul>
        )}

        {notAdded.length > 0 && (
          <div className="flex flex-col gap-2 border border-danger p-3">
            <p className="text-[13px] font-semibold text-danger">Not added</p>
            {notAdded.map(({ item, result }) => (
              <p key={item.id} className="text-[13px]">
                <b>{item.name}:</b> {result?.message || "Please try again."}
              </p>
            ))}
          </div>
        )}

        {summary && (
          <div className="flex items-baseline justify-between bg-mist px-4 py-3">
            <span className="text-sm">
              Your cart · {summary.itemCount} item{summary.itemCount === 1 ? "" : "s"}
            </span>
            <b className="text-lg">{formatPrice(summary.total)}</b>
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <Link href="/cart" className="btn btn-gold">
            View cart
          </Link>
          <Link href="/shop" className="btn btn-outline">
            Continue shopping
          </Link>
          <button type="button" onClick={onClose} className="min-h-[44px] text-sm font-semibold underline">
            Back to my list{remaining > 0 ? ` · ${remaining} not added yet` : ""}
          </button>
        </div>
      </section>
    </div>
  );
}
