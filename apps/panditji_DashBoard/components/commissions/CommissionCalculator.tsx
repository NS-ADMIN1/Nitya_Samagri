"use client";

// apps/panditji_DashBoard/components/commissions/CommissionCalculator.tsx
//
// "How it is calculated": type an order amount, see amount × rate = commission.
// An example only — the real commission on each order comes from the backend.

import { useState } from "react";
import Card, { CardHeader } from "../ui/Card";
import { Field, Input } from "../ui/Field";
import { exampleCommission } from "../../lib/commissions";
import { formatINR, formatPercent } from "../../lib/format";

interface CommissionCalculatorProps {
  rate?: number;
}

export default function CommissionCalculator({ rate }: CommissionCalculatorProps) {
  const [amount, setAmount] = useState("2000");
  const n = parseInt(amount || "0", 10) || 0;
  const commission = rate !== undefined ? exampleCommission(n, rate) : 0;

  return (
    <Card as="section" aria-labelledby="calc-title" className="flex flex-col gap-3">
      <CardHeader id="calc-title" title="How it is calculated" />
      <Field id="calc-amount" label="Try an order amount">
        <Input
          id="calc-amount"
          prefix="₹"
          inputMode="numeric"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 7))}
        />
      </Field>
      <p className="num flex flex-wrap items-center gap-2 text-base" aria-live="polite">
        <span className="rounded-lg bg-mist px-2.5 py-1.5 font-semibold">{formatINR(n)}</span>
        <span aria-hidden>×</span>
        <span className="sr-only">times</span>
        <span className="rounded-lg bg-gold-soft px-2.5 py-1.5 font-semibold">{rate !== undefined ? formatPercent(rate) : "—"}</span>
        <span aria-hidden>=</span>
        <span className="sr-only">equals</span>
        <span className="rounded-lg bg-saffron-soft px-2.5 py-1.5 font-bold text-saffron-ink">{formatINR(commission)}</span>
      </p>
      <p className="text-[12.5px] text-slate">
        Example only. Your real commission is worked out by Nitya Samagri for each order and shown in the table below.
      </p>
    </Card>
  );
}
