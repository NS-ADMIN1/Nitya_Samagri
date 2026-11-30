"use client";

// apps/panditji_DashBoard/components/orders/OrderDrawer.tsx
//
// Side panel for one order: amount, the commission sum, and a timeline from
// "Order placed" to "Paid to your bank". Customer details and items are
// never shown, to protect the customer's privacy.

import Drawer from "../ui/Drawer";
import Notice from "../ui/Notice";
import Skeleton from "../ui/Skeleton";
import StatusBadge from "../ui/StatusBadge";
import { useOrder, type PanditOrderDetail } from "../../lib/orders";
import { commissionStatusMeta, orderStatusMeta } from "../../lib/status";
import { formatDate, formatINR, formatPercent } from "../../lib/format";

interface Step {
  label: string;
  when: string;
  done: boolean;
}

function steps(o: PanditOrderDetail): Step[] {
  const group = orderStatusMeta(o.orderStatus).group;
  const out: Step[] = [{ label: "Order placed", when: formatDate(o.orderDate), done: true }];
  if (group === "cancelled") {
    out.push({ label: `Order ${orderStatusMeta(o.orderStatus).label.toLowerCase()}`, when: o.cancelledAt ? `${formatDate(o.cancelledAt)} · no commission` : "No commission on this order", done: true });
    return out;
  }
  const delivered = group === "delivered";
  const approved = o.commissionStatus === "approved" || o.commissionStatus === "paid";
  out.push({ label: "Shipped", when: o.shippedAt ? formatDate(o.shippedAt) : "Waiting to ship", done: !!o.shippedAt || delivered });
  out.push({ label: "Delivered", when: o.deliveredAt ? formatDate(o.deliveredAt) : "Not delivered yet", done: delivered });
  out.push({
    label: "Return window closes · commission approved",
    when: o.approvedAt ? formatDate(o.approvedAt) : o.expectedApprovalAt ? `Expected ${formatDate(o.expectedApprovalAt)}` : "7 days after delivery",
    done: approved,
  });
  out.push({
    label: "Paid to your bank",
    when: o.paidAt ? `${formatDate(o.paidAt)}${o.payoutCode ? ` · ${o.payoutCode}` : ""}` : "In the next payout after approval",
    done: o.commissionStatus === "paid",
  });
  return out;
}

interface OrderDrawerProps {
  orderId: string | null;
  onClose: () => void;
}

export default function OrderDrawer({ orderId, onClose }: OrderDrawerProps) {
  const { data, error, isLoading } = useOrder(orderId);
  const order = data?.order;
  const cMeta = order ? commissionStatusMeta(order.commissionStatus) : null;
  const oMeta = order ? orderStatusMeta(order.orderStatus) : null;

  return (
    <Drawer open={!!orderId} onClose={onClose} eyebrow="Order details" title={orderId || ""}>
      {isLoading && !order ? (
        <div className="flex flex-col gap-3"><Skeleton className="h-32 w-full rounded-2xl" /><Skeleton className="h-48 w-full" /></div>
      ) : error && !order ? (
        <Notice tone="error">We could not load this order. Close the panel and try again.</Notice>
      ) : order && cMeta && oMeta ? (
        <>
          <dl className="rounded-2xl bg-offwhite px-4 py-1 text-[13.5px]">
            <div className="flex justify-between gap-3 border-b border-[#EEEFF2] py-2.5"><dt className="text-slate">Order date</dt><dd className="font-semibold">{formatDate(order.orderDate)}</dd></div>
            <div className="flex justify-between gap-3 border-b border-[#EEEFF2] py-2.5"><dt className="text-slate">Order status</dt><dd><StatusBadge tone={oMeta.tone}>{oMeta.label}</StatusBadge></dd></div>
            <div className="flex justify-between gap-3 border-b border-[#EEEFF2] py-2.5"><dt className="text-slate">Order amount</dt><dd className="num font-semibold">{formatINR(order.amount)}</dd></div>
            <div className="flex justify-between gap-3 border-b border-[#EEEFF2] py-2.5">
              <dt className="text-slate">Your commission</dt>
              <dd className="num font-semibold">
                {oMeta.group === "cancelled" ? "₹0 (order cancelled)" : `${formatINR(order.amount)} × ${formatPercent(order.rate)} = ${formatINR(order.commission)}`}
              </dd>
            </div>
            <div className="flex justify-between gap-3 py-2.5"><dt className="text-slate">Commission status</dt><dd><StatusBadge tone={cMeta.tone}>{cMeta.label}</StatusBadge></dd></div>
          </dl>

          <div>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.05em] text-muted">Timeline</h3>
            <ol>
              {steps(order).map((s, i, all) => (
                <li key={s.label} className="flex gap-3.5">
                  <span className="flex flex-col items-center" aria-hidden>
                    <span className={`mt-1 h-3.5 w-3.5 shrink-0 rounded-full border-2 ${s.done ? "border-gold bg-gold" : "border-field bg-white"}`} />
                    {i < all.length - 1 && <span className="w-0.5 flex-1 bg-line" />}
                  </span>
                  <span className="pb-4">
                    <b className={`font-semibold ${s.done ? "text-navy" : "text-muted"}`}>{s.label}</b>
                    <span className="sr-only">{s.done ? " (done)" : " (not yet)"}</span>
                    <span className="block text-[13px] text-slate">{s.when}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>

          <Notice tone="info" icon="shield">Customer name, address and items are hidden to protect the customer’s privacy.</Notice>
        </>
      ) : null}
    </Drawer>
  );
}
