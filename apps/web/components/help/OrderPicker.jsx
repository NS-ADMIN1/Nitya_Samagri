"use client";

// components/help/OrderPicker.jsx — "Which order is this about?"
// Logged-in customers pick from their recent orders. Visitors who are not
// logged in can log in (and come back to the chat) or carry on without an
// order; the team then asks for the details in the chat.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isLoggedIn } from "../../lib/auth";
import { useChatStore } from "../../lib/chatStore";
import { formatPrice } from "../../lib/format";
import Icon from "../ui/Icon";
import StatusBadge from "../ui/StatusBadge";

function Prompt({ children }) {
  return (
    <p className="max-w-[85%] self-start rounded-[4px_16px_16px_16px] border border-line bg-white px-3.5 py-3 text-[15px] leading-snug">
      {children}
    </p>
  );
}

export default function OrderPicker() {
  const pathname = usePathname();
  const orders = useChatStore((s) => s.orders);
  const ordersLoading = useChatStore((s) => s.ordersLoading);
  const ordersError = useChatStore((s) => s.ordersError);
  const pickOrder = useChatStore((s) => s.pickOrder);
  const closeChat = useChatStore((s) => s.closeChat);
  const busy = useChatStore((s) => s.busy);
  const error = useChatStore((s) => s.error);

  const notAboutAnOrder = (
    <button
      type="button"
      disabled={busy}
      onClick={() => pickOrder(null)}
      className="min-h-[44px] self-center px-3 text-sm font-semibold text-navy underline-offset-4 hover:underline disabled:opacity-60"
    >
      {busy ? "Starting your chat…" : "My question is not about an order"}
    </button>
  );

  if (!isLoggedIn()) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-5">
        <Prompt>Log in so we can see your orders and help you faster.</Prompt>
        <Link
          href={`/login?next=${encodeURIComponent(pathname || "/")}`}
          onClick={closeChat}
          className="btn btn-navy self-stretch"
        >
          Log in
        </Link>
        <button
          type="button"
          disabled={busy}
          onClick={() => pickOrder(null)}
          className="btn btn-outline self-stretch"
        >
          {busy ? "Starting your chat…" : "Continue without logging in"}
        </button>
        <p className="text-xs leading-relaxed text-slate">
          Without logging in, please share your order ID and the phone number you ordered with in the chat.
        </p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-5">
      <Prompt>Which order is this about? Tap one below.</Prompt>

      {ordersLoading && <p className="text-sm text-slate">Loading your orders…</p>}
      {ordersError && (
        <p role="alert" className="text-sm text-danger">
          {ordersError}
        </p>
      )}
      {!ordersLoading && !ordersError && orders.length === 0 && (
        <p className="text-sm text-slate">You have not placed an order yet.</p>
      )}

      {orders.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {orders.map((o) => (
            <li key={o.orderId}>
              <button
                type="button"
                disabled={busy}
                onClick={() => pickOrder(o.orderId)}
                className="flex w-full flex-col gap-1.5 rounded-xl border border-line bg-white p-3.5 text-left hover:border-gold disabled:opacity-60"
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="text-[15px] font-semibold">{o.orderId}</span>
                  <StatusBadge status={o.status} />
                </span>
                <span className="line-clamp-1 text-[13px] text-slate">
                  {o.itemNames || "Order"} · {o.itemCount} item{o.itemCount === 1 ? "" : "s"} · {formatPrice(o.total)}
                </span>
                <span className="flex w-full items-center justify-between text-xs text-slate">
                  Placed {o.date}
                  <Icon name="chevronRight" size={16} className="text-gold-ink" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {notAboutAnOrder}
    </div>
  );
}
