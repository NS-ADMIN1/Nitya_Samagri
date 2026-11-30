"use client";

// apps/panditji_DashBoard/app/orders/page.tsx
//
// My Orders: orders placed by customers the Pandit referred, the
// commission each one earns, and a side panel with the order's timeline.
// Data: GET /pandit/orders and GET /pandit/orders/:orderId (lib/orders.ts).

import { useState } from "react";
import PanditShell from "../../components/layout/PanditShell";
import OrderDrawer from "../../components/orders/OrderDrawer";
import OrderStats from "../../components/orders/OrderStats";
import OrderTable from "../../components/orders/OrderTable";
import { DEFAULT_ORDER_FILTERS, useOrders, type OrderFilters } from "../../lib/orders";
import { useMe } from "../../lib/profile";

export default function OrdersPage() {
  return (
    <PanditShell title="My Orders" subtitle="Orders placed by customers you referred, and the commission each one earns.">
      <OrdersContent />
    </PanditShell>
  );
}

function OrdersContent() {
  const [filters, setFilters] = useState<OrderFilters>(DEFAULT_ORDER_FILTERS);
  const [selected, setSelected] = useState<string | null>(null);
  const { data, error, isLoading, isValidating, mutate } = useOrders(filters);
  const { data: me } = useMe();

  return (
    <>
      <OrderStats
        overall={data?.overall}
        active={filters.commission === "all" ? filters.group : "all"}
        onPick={(group) => setFilters((f) => ({ ...f, group, commission: "all", page: 1 }))}
        loading={isLoading && !data}
      />
      <OrderTable
        filters={filters}
        setFilters={setFilters}
        data={data}
        error={error}
        isLoading={isLoading}
        isValidating={isValidating}
        retry={() => mutate()}
        onView={setSelected}
        panditCode={me?.panditCode}
      />
      <OrderDrawer orderId={selected} onClose={() => setSelected(null)} />
    </>
  );
}