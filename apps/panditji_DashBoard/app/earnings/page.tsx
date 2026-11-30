"use client";

// apps/panditji_DashBoard/app/earnings/page.tsx
//
// My Earnings: balances, the Withdraw button (when the Super Admin has
// turned withdrawals on), the next payout, payout rules, payout accounts
// and the latest payouts.
// Data: GET /pandit/earnings, GET /pandit/payout-methods, GET /pandit/payouts.

import { useState } from "react";
import PanditShell from "../../components/layout/PanditShell";
import BalanceCards from "../../components/earnings/BalanceCards";
import NextPayoutCard from "../../components/earnings/NextPayoutCard";
import PayoutMethods from "../../components/earnings/PayoutMethods";
import PayoutTable from "../../components/earnings/PayoutTable";
import WithdrawModal from "../../components/earnings/WithdrawModal";
import Button from "../../components/ui/Button";
import Card, { CardHeader } from "../../components/ui/Card";
import Icon, { type IconName } from "../../components/ui/Icon";
import Notice from "../../components/ui/Notice";
import { useEarnings, type PayoutRules } from "../../lib/earnings";
import { formatINR, plural } from "../../lib/format";
import { useMe, usePayoutMethods } from "../../lib/profile";

export default function EarningsPage() {
  return (
    <PanditShell title="My Earnings" subtitle="Your balance, upcoming payout and every payment made to you.">
      <EarningsContent />
    </PanditShell>
  );
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

function RulesCard({ rules }: { rules: PayoutRules }) {
  const items: { icon: IconName; text: string }[] = [
    { icon: "calendar", text: `Automatic payout on the ${ordinal(rules.payoutDayOfMonth)} of every month` },
    { icon: "rupee", text: `Minimum withdrawal ${formatINR(rules.minWithdrawal)}; smaller balances carry forward` },
    { icon: "clock", text: `Withdrawal requests are processed in ${plural(rules.processingDays, "working day")}` },
    { icon: "shield", text: "Paid only to a verified bank account or UPI ID" },
  ];
  return (
    <Card as="section" aria-labelledby="rules-title" className="flex flex-col gap-3">
      <CardHeader id="rules-title" title="Payout rules" subtitle="Set by Nitya Samagri" />
      <ul className="grid gap-3 text-[13.5px] sm:grid-cols-2">
        {items.map((i) => (
          <li key={i.icon} className="flex items-start gap-2.5"><Icon name={i.icon} size={18} className="mt-0.5 text-muted" />{i.text}</li>
        ))}
      </ul>
    </Card>
  );
}

function EarningsContent() {
  const { data, error, isLoading, mutate } = useEarnings();
  const { data: methodsData } = usePayoutMethods();
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);

  const methods = methodsData?.methods || [];
  const hasVerified = methods.some((m) => m.status === "verified");
  const rules = data?.rules;
  const available = data?.balances.available ?? 0;

  // Why the Withdraw button is off, in plain words (null when it is on).
  const blocked = !rules
    ? null
    : !rules.withdrawalsEnabled
      ? "Withdrawal requests are turned off by Nitya Samagri right now. Your available balance is paid automatically on the next payout date."
      : available < rules.minWithdrawal
        ? `You can withdraw once your available balance reaches ${formatINR(rules.minWithdrawal)}.`
        : methodsData && !hasVerified
          ? "Add a bank account or UPI ID on My Profile and wait for it to be verified before withdrawing."
          : null;

  return (
    <>
      {error && !data && (
        <Notice tone="error" action={<Button variant="ghost" size="sm" icon="refresh" onClick={() => mutate()}>Try again</Button>}>
          We could not load your earnings. Check your internet connection and try again. Your money is safe.
        </Notice>
      )}

      <BalanceCards
        balances={data?.balances}
        joinedAt={me?.joinedAt}
        loading={isLoading && !data}
        withdrawAction={
          rules && rules.withdrawalsEnabled ? (
            <Button variant="saffron" size="sm" icon="arrowRight" onClick={() => setOpen(true)} disabled={!!blocked}>Withdraw</Button>
          ) : undefined
        }
      />

      {blocked && <Notice tone="warning">{blocked}</Notice>}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <NextPayoutCard payout={data?.nextPayout} minimum={rules?.minWithdrawal} loading={isLoading && !data} showLink={false} />
          {rules && <RulesCard rules={rules} />}
        </div>
        <PayoutMethods />
      </div>

      <PayoutTable compact panditCode={me?.panditCode} />

      {rules && (
        <WithdrawModal open={open} onClose={() => setOpen(false)} available={available} rules={rules} methods={methods} />
      )}
    </>
  );
}
