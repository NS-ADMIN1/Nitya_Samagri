"use client";

// components/checkout/CartLineItem.jsx — one row in the cart.
// Pass editable={false} for the read-only list on the payment step.
//
// A signed-in cart line can carry a status from the server — out of stock,
// fewer left than wanted, no longer sold — shown here with its message.
// Quantity changes are checked by the server; a refusal is shown on the row.

import { useState } from "react";
import { MAX_QTY_PER_ITEM, QTY_LIMIT_MESSAGE, useCartStore } from "../../lib/cartStore";
import { formatPrice } from "../../lib/format";
import Icon from "../ui/Icon";
import PhotoPlaceholder from "../ui/PhotoPlaceholder";
import QuantityStepper from "../ui/QuantityStepper";

export default function CartLineItem({ item, editable = true }) {
  const setQty = useCartStore((s) => s.setQty);
  const removeItem = useCartStore((s) => s.removeItem);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const hasIssue = item.status && item.status !== "ok";
  const gone = item.status === "not_found" || item.status === "not_for_sale";
  // Up to 10 of one item per order (lib/cartStore.ts), and never more than is in stock.
  const maxQty = item.stock > 0 ? Math.min(item.stock, MAX_QTY_PER_ITEM) : MAX_QTY_PER_ITEM;
  const atLimit = editable && !gone && !hasIssue && item.qty >= MAX_QTY_PER_ITEM;

  const run = async (change) => {
    setBusy(true);
    setError("");
    const result = await change();
    setBusy(false);
    if (!result.ok) setError(result.message);
  };

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line py-4 first:border-t-0 first:pt-0 md:gap-x-5">
      <div className={`h-20 w-20 shrink-0 overflow-hidden rounded bg-mist md:h-24 md:w-24 ${gone ? "opacity-60" : ""}`}>
        {item.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.image} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <PhotoPlaceholder size={26} />
        )}
      </div>

      <div className="flex min-w-[150px] flex-1 flex-col gap-1">
        {item.brand && <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-gold-ink">{item.brand}</p>}
        <p className="text-[15px] font-semibold leading-snug">{item.name}</p>
        <p className="text-[13px] text-slate">
          {item.variantLabel ? `${item.variantLabel} · ` : ""}
          {!gone && `${formatPrice(item.price)} each`}
          {!editable && ` · Qty ${item.qty}`}
        </p>
        {hasIssue && item.message && (
          <p className="flex items-start gap-1.5 text-[13px] font-semibold text-danger">
            <Icon name="alert" size={16} className="mt-px" />
            {item.message}
          </p>
        )}
        {!hasIssue && item.priceChanged && (
          <p className="text-[13px] text-gold-ink">
            Price changed from {formatPrice(item.priceChanged.from)} to {formatPrice(item.priceChanged.to)} since you added it.
          </p>
        )}
        {atLimit && !error && <p className="text-[13px] text-slate">{QTY_LIMIT_MESSAGE}</p>}
        {error && (
          <p role="alert" className="text-[13px] font-semibold text-danger">
            {error}
          </p>
        )}
        {editable && (
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => removeItem(item.productId, item.variantId))}
            className="inline-flex min-h-[36px] items-center gap-1.5 self-start text-[13px] text-slate hover:text-danger"
          >
            <Icon name="trash" size={16} />
            Remove<span className="sr-only"> {item.name}</span>
          </button>
        )}
      </div>

      {editable && !gone && (
        <QuantityStepper
          value={item.qty}
          max={maxQty}
          onChange={(next) => run(() => setQty(item.productId, item.variantId, next))}
          label={`Quantity of ${item.name}`}
          className={busy ? "pointer-events-none opacity-60" : ""}
        />
      )}

      <p className="min-w-[84px] text-right text-base font-bold">{gone ? "—" : formatPrice(item.price * item.qty)}</p>
    </li>
  );
}