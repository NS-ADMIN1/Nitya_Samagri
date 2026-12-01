"use client";

// components/scanner/ListAside.jsx — on computers, the list stays in view
// on the left while each step is worked through on the right: what was read,
// where each item stands, and the steps to jump between.

import { formatPrice } from "../../lib/format";
import { brandState, estimate, isMatched, progress, sizeLabel } from "../../lib/scannerFlow";
import Icon from "../ui/Icon";

const STEPS = [
  ["review", "Check list"],
  ["sizes", "Sizes"],
  ["brands", "Brands"],
  ["summary", "Your list"],
];

function status(item) {
  if (!isMatched(item)) return { icon: "alert", tone: "text-gold-ink", text: item.keptAsReminder ? "Kept as a reminder" : "Not found · search again" };
  if (item.inCart) return { icon: "check", tone: "text-success", text: "In your cart" };
  if (!item.sizeKey) return { icon: null, tone: "text-slate", text: item.sizeSkipped ? "Skipped" : "Choose a size" };
  const state = brandState(item);
  if (state === "picked") return { icon: "check", tone: "text-success", text: sizeLabel(item, item.sizeKey) };
  if (state === "none") return { icon: null, tone: "text-slate", text: `${sizeLabel(item, item.sizeKey)} · out of stock` };
  return { icon: null, tone: "text-gold-ink", text: `${sizeLabel(item, item.sizeKey)} · choose a brand` };
}

export default function ListAside({ list, step, onStep }) {
  const items = list.items.filter((i) => !i.removed);
  const { sizesDone, sizesTotal, brandsDone, brandsTotal } = progress(list.items);
  const done = step === "brands" || step === "summary" ? brandsDone : sizesDone;
  const total = step === "brands" || step === "summary" ? brandsTotal : sizesTotal;

  return (
    <aside aria-label="Your list" className="hidden w-[320px] shrink-0 self-start border border-line bg-white md:block">
      <div className="flex items-center gap-3 border-b border-line p-4">
        <Icon name={list.source === "photo" ? "image" : "file"} size={22} className="text-navy" />
        <p className="text-sm font-semibold">{list.source === "photo" ? "From your photo" : "From your typed list"}</p>
      </div>

      <nav aria-label="Steps" className="flex border-b border-line">
        {STEPS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-current={step === key ? "step" : undefined}
            onClick={() => onStep(key)}
            className={`min-h-[44px] flex-1 border-b-2 px-1 text-xs font-semibold ${step === key ? "border-gold text-navy" : "border-transparent text-slate"}`}
          >
            {label}
          </button>
        ))}
      </nav>

      {total > 0 && (
        <div className="flex flex-col gap-2 border-b border-line p-4">
          <div className="flex justify-between text-[13px]">
            <b>
              {done} of {total} {step === "brands" || step === "summary" ? "brands picked" : "sizes chosen"}
            </b>
            <span className="text-slate">Est. {formatPrice(estimate(list.items, { onlySelected: false }))}</span>
          </div>
          <div className="h-1.5 bg-line">
            <div className="h-1.5 bg-navy" style={{ width: `${Math.round((done / total) * 100)}%` }} />
          </div>
        </div>
      )}

      <ol>
        {items.map((item) => {
          const s = status(item);
          return (
            <li key={item.id} className="flex items-start gap-3 border-b border-line px-4 py-3 last:border-b-0">
              <span className={`mt-0.5 w-5 shrink-0 ${s.tone}`}>{s.icon ? <Icon name={s.icon} size={18} strokeWidth={2.5} /> : "–"}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold">
                  {item.name}
                  {item.qty > 1 && <span className="font-medium text-slate"> · {item.qty}</span>}
                </p>
                <p className={`text-[13px] ${s.tone}`}>{s.text}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
