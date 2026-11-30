// src/modules/pandit/ledger.service.ts
//
// A Pandit's money at a glance, read only. The arithmetic is in
// pandit.rules.ts (balances): available = approved + paid commissions −
// payouts that are processing or processed. Used by the dashboard, My
// Earnings and the payout and withdrawal checks.
import { Types } from "mongoose";
import { Commission } from "../../database/models/Commission";
import { Counter } from "../../database/models/Counter";
import { Payout } from "../../database/models/Payout";
import { PayoutMethod } from "../../database/models/PayoutMethod";
import { Balances, balances, LedgerTotals, nextPayoutDate, payoutMethodLabel, payoutPeriod, round2 } from "./pandit.rules";
import { getProgram, ProgramRules } from "./program.service";

/** Counter key that marks a month's scheduled payout run as done (see jobs/panditPayouts.job.ts). */
export const payoutRunKey = (period: string) => `pandit-payout-run:${period}`;

export async function ledgerTotals(panditId: Types.ObjectId): Promise<LedgerTotals & { payoutCount: number }> {
  const [byStatus, payouts] = await Promise.all([
    Commission.aggregate([{ $match: { panditId } }, { $group: { _id: "$status", sum: { $sum: "$amount" } } }]),
    Payout.aggregate([
      { $match: { panditId, status: { $in: ["processing", "processed"] } } },
      { $group: { _id: "$status", sum: { $sum: "$amount" }, n: { $sum: 1 } } },
    ]),
  ]);

  const commission: Record<string, number> = {};
  for (const row of byStatus as { _id: string; sum: number }[]) commission[row._id] = row.sum;
  const paid: Record<string, { sum: number; n: number }> = {};
  for (const row of payouts as { _id: string; sum: number; n: number }[]) paid[row._id] = row;

  return {
    pending: round2(commission.pending ?? 0),
    earned: round2((commission.approved ?? 0) + (commission.paid ?? 0)),
    paidOut: round2(paid.processed?.sum ?? 0),
    inPayout: round2(paid.processing?.sum ?? 0),
    payoutCount: paid.processed?.n ?? 0,
  };
}

export async function balancesFor(panditId: Types.ObjectId): Promise<Balances & { payoutCount: number }> {
  const totals = await ledgerTotals(panditId);
  return { ...balances(totals), payoutCount: totals.payoutCount };
}

/** The verified account payouts go to, or null. */
export function defaultMethod(panditId: Types.ObjectId) {
  return PayoutMethod.findOne({ panditId, isDefault: true, status: "verified", retiredAt: { $exists: false } }).lean();
}

/** Has this month's scheduled payout already run? */
export async function monthlyRunDone(date = new Date()): Promise<boolean> {
  return Boolean(await Counter.exists({ key: payoutRunKey(payoutPeriod(date)) }));
}

/**
 * The next scheduled payout, or null while the balance is under the minimum
 * or there is no verified bank account / UPI ID. The amount is an estimate:
 * commission approved before payout day is added to it.
 */
export async function nextPayoutFor(panditId: Types.ObjectId, available: number, program?: ProgramRules) {
  const rules = program ?? (await getProgram());
  if (available <= 0 || available < rules.minPayout) return null;

  const method = await defaultMethod(panditId);
  if (!method) return null;

  const now = new Date();
  return {
    date: nextPayoutDate(now, rules.payoutDayOfMonth, await monthlyRunDone(now)),
    amount: available,
    methodLabel: payoutMethodLabel(method),
    minimum: rules.minPayout,
  };
}
