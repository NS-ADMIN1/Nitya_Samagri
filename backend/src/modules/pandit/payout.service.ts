// src/modules/pandit/payout.service.ts
//
// Money going out to Pandits:
//   • My Earnings (balances, next payout, rules) and Payout History.
//   • Withdrawals: a Pandit asks for part of their available balance early.
//   • The monthly run on payout day (jobs/panditPayouts.job.ts).
//   • The team marking a payout sent (with the bank reference) or rejected
//     (used by the Super Admin API).
//
// Every payout is created inside a transaction that first updates a
// per-Pandit lock record, so two requests at the same moment can never
// spend the same balance twice: the second waits for the first, then sees
// the smaller balance.
//
// Payouts are sent by the team for now (bank transfer or UPI), who then
// enter the bank reference here. Razorpay X payouts can be added later
// (razorpay.service.ts already has initiatePayout) without changing this flow.
import mongoose, { ClientSession, Types } from "mongoose";
import { Commission } from "../../database/models/Commission";
import { Counter } from "../../database/models/Counter";
import { IPayout, Payout } from "../../database/models/Payout";
import { PayoutMethod } from "../../database/models/PayoutMethod";
import { AppError } from "../../utils/AppError";
import { escapeRegex } from "../../utils/escapeRegex";
import { logger } from "../../utils/logger";
import { istDateLabel } from "./commission.service";
import { balancesFor, defaultMethod, ledgerTotals, nextPayoutFor, payoutRunKey } from "./ledger.service";
import { notifyPandit } from "./notification.service";
import {
  addWorkingDays,
  formatRupees,
  monthlyRunDue,
  payoutCode,
  payoutCounterKey,
  payoutMethodLabel,
  payoutPeriod,
  round2,
  rowsToMarkPaid,
  withdrawalProblem,
} from "./pandit.rules";
import { getProgram, ProgramRules } from "./program.service";

type PayoutStatus = "processing" | "processed" | "rejected";

const isDuplicateKey = (err: unknown) => (err as { code?: number })?.code === 11000;
const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));

// ── Helpers ───────────────────────────────────────────────────────────

/** The next number in a series (payout codes). Numbers may skip if a payout fails; they never repeat. */
async function nextSeq(key: string): Promise<number> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const counter = await Counter.findOneAndUpdate({ key }, { $inc: { seq: 1 } }, { upsert: true, new: true }).lean();
      if (counter) return counter.seq;
    } catch (err) {
      if (!isDuplicateKey(err)) throw err; // two first-ever numbers at once: try again
    }
  }
  throw new AppError("Could not number the payout. Please try again.", 500);
}

/** Run `work` in a transaction that holds this Pandit's money lock. */
async function withLedgerLock<T>(panditId: Types.ObjectId, work: (session: ClientSession) => Promise<T>): Promise<T> {
  const key = `pandit-ledger:${panditId}`;
  await Counter.updateOne({ key }, { $setOnInsert: { seq: 0 } }, { upsert: true }).catch((err: unknown) => {
    if (!isDuplicateKey(err)) throw err;
  });

  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      await Counter.updateOne({ key }, { $inc: { seq: 1 } }, { session });
      result = await work(session);
    });
    return result as T;
  } finally {
    await session.endSession();
  }
}

export function toPayoutView(p: Pick<IPayout, "code" | "kind" | "amount" | "methodLabel" | "utr" | "status" | "note" | "expectedBy" | "createdAt"> & { _id: unknown }) {
  return {
    id: String(p._id),
    code: p.code,
    kind: p.kind,
    date: p.createdAt,
    amount: p.amount,
    methodLabel: p.methodLabel,
    utr: p.utr,
    status: p.status,
    note: p.note,
    expectedBy: p.status === "processing" ? p.expectedBy : undefined,
  };
}

// ── My Earnings and Payout History ────────────────────────────────────

export async function getEarnings(userId: string) {
  const panditId = oid(userId);
  const [program, money] = await Promise.all([getProgram(), balancesFor(panditId)]);
  const next = await nextPayoutFor(panditId, money.available, program);

  return {
    balances: {
      total: money.total,
      available: money.available,
      pending: money.pending,
      withdrawn: money.withdrawn,
      payoutCount: money.payoutCount,
      owed: money.owed,
    },
    nextPayout: next ? { date: next.date, amount: next.amount, methodLabel: next.methodLabel } : null,
    rules: {
      minWithdrawal: program.minPayout,
      withdrawalsEnabled: program.withdrawalsEnabled,
      payoutDayOfMonth: program.payoutDayOfMonth,
      processingDays: program.processingDays,
    },
  };
}

export interface PayoutListQuery {
  status?: PayoutStatus;
  q?: string;
  page: number;
  limit: number;
}

export async function listPayouts(userId: string, q: PayoutListQuery) {
  const panditId = oid(userId);
  const base: Record<string, unknown> = { panditId };
  if (q.q?.trim()) {
    const re = { $regex: escapeRegex(q.q.trim()), $options: "i" };
    base.$or = [{ code: re }, { utr: re }];
  }
  const filter = q.status ? { ...base, status: q.status } : base;

  const [rows, total, byStatus] = await Promise.all([
    Payout.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    Payout.countDocuments(filter),
    Payout.aggregate([{ $match: base }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);

  const counts: Record<"all" | PayoutStatus, number> = { all: 0, processing: 0, processed: 0, rejected: 0 };
  for (const row of byStatus as { _id: PayoutStatus; n: number }[]) {
    counts[row._id] = row.n;
    counts.all += row.n;
  }

  return {
    payouts: rows.map(toPayoutView),
    pagination: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) },
    counts,
  };
}

// ── Withdrawals ───────────────────────────────────────────────────────

/** POST /pandit/payouts/withdraw — part or all of the available balance, to a verified account. */
export async function requestWithdrawal(userId: string, input: { amount: number; methodId: string }) {
  const panditId = oid(userId);
  const program = await getProgram();
  const amount = Number(input.amount);

  const method = Types.ObjectId.isValid(input.methodId)
    ? await PayoutMethod.findOne({ _id: input.methodId, panditId, status: "verified", retiredAt: { $exists: false } }).lean()
    : null;

  const check = (available: number) =>
    withdrawalProblem({
      amount,
      available,
      minimum: program.minPayout,
      enabled: program.withdrawalsEnabled,
      methodVerified: Boolean(method),
    });

  // A quick answer first; the real check happens again under the lock.
  const early = check((await balancesFor(panditId)).available);
  if (early || !method) throw new AppError(early ?? "Choose a verified bank account or UPI ID.", 400);

  const now = new Date();
  const seq = await nextSeq(payoutCounterKey("withdrawal", now));

  const payout = await withLedgerLock(panditId, async (session) => {
    const problem = check((await balancesFor(panditId)).available);
    if (problem) throw new AppError(problem, 400);

    const [created] = await Payout.create(
      [
        {
          code: payoutCode("withdrawal", now, seq),
          panditId,
          kind: "withdrawal",
          amount,
          methodId: method._id,
          methodLabel: payoutMethodLabel(method),
          status: "processing",
          note: "Withdrawal request",
          expectedBy: addWorkingDays(now, program.processingDays),
        },
      ],
      { session }
    );
    return created;
  });

  logger.info(`Pandit withdrawal ${payout.code}: ${formatRupees(amount)} requested`);
  notifyPandit(panditId, {
    type: "payout",
    title: "Withdrawal requested",
    body: `We've received your request for ${formatRupees(amount)} to ${payout.methodLabel} (${payout.code}). It should reach you by ${istDateLabel(payout.expectedBy)}.`,
    action: { label: "View payouts", href: "/payouts" },
  });

  return { payout: toPayoutView(payout) };
}

// ── The monthly run ───────────────────────────────────────────────────

type RunResult = "paid" | "carried" | "no_account" | "already_paid";

/** One Pandit's scheduled payout for `period`. */
async function payOne(panditId: Types.ObjectId, now: Date, period: string, program: ProgramRules): Promise<{ result: RunResult; amount?: number }> {
  const { available } = await balancesFor(panditId);
  if (available <= 0 || available < program.minPayout) return { result: "carried" };

  if (await Payout.exists({ panditId, kind: "scheduled", period })) return { result: "already_paid" };

  const method = await defaultMethod(panditId);
  if (!method) {
    notifyPandit(panditId, {
      type: "payout",
      title: "Add a payout account",
      body: `You have ${formatRupees(available)} ready to be paid, but no verified bank account or UPI ID. Add one so we can send it on the next payout day.`,
      action: { label: "Add bank or UPI", href: "/profile?tab=bank" },
    });
    return { result: "no_account" };
  }

  const seq = await nextSeq(payoutCounterKey("scheduled", now));
  const payout = await withLedgerLock(panditId, async (session) => {
    const { available: amount } = await balancesFor(panditId); // again, under the lock
    if (amount <= 0 || amount < program.minPayout) return null;

    const [created] = await Payout.create(
      [
        {
          code: payoutCode("scheduled", now, seq),
          panditId,
          kind: "scheduled",
          period,
          amount,
          methodId: method._id,
          methodLabel: payoutMethodLabel(method),
          status: "processing",
          note: `Monthly payout — commission approved up to ${istDateLabel(now)}`,
          expectedBy: addWorkingDays(now, program.processingDays),
        },
      ],
      { session }
    );
    return created;
  }).catch((err: unknown) => {
    if (isDuplicateKey(err)) return null; // this month's payout already exists
    throw err;
  });

  if (!payout) return { result: "already_paid" };

  notifyPandit(panditId, {
    type: "payout",
    title: "Your payout is on its way",
    body: `${formatRupees(payout.amount)} is being sent to ${payout.methodLabel} (${payout.code}). It should reach you by ${istDateLabel(payout.expectedBy)}.`,
    action: { label: "View payouts", href: "/payouts" },
  });
  return { result: "paid", amount: payout.amount };
}

/**
 * The scheduled payouts for this month. Runs once per month from payout day
 * on (the job calls it every hour; the first call of the month claims the
 * run). `force` runs it again — safe, because each Pandit can have only one
 * scheduled payout per month.
 */
export async function runMonthlyPayouts(now = new Date(), options: { force?: boolean } = {}) {
  const program = await getProgram();
  const period = payoutPeriod(now);

  if (!options.force) {
    if (!monthlyRunDue(now, program.payoutDayOfMonth)) return null;
    try {
      const claim = await Counter.findOneAndUpdate({ key: payoutRunKey(period) }, { $inc: { seq: 1 } }, { upsert: true, new: true }).lean();
      if (!claim || claim.seq !== 1) return null; // already run this month
    } catch (err) {
      if (isDuplicateKey(err)) return null; // another server claimed it at the same moment
      throw err;
    }
  }

  const panditIds = (await Commission.distinct("panditId", { status: { $in: ["approved", "paid"] } })) as Types.ObjectId[];
  const summary = { period, paid: 0, total: 0, carried: 0, noAccount: 0, failed: 0 };

  for (const id of panditIds) {
    try {
      const { result, amount } = await payOne(oid(id), now, period, program);
      if (result === "paid") {
        summary.paid++;
        summary.total = round2(summary.total + (amount ?? 0));
      } else if (result === "carried") summary.carried++;
      else if (result === "no_account") summary.noAccount++;
    } catch (err) {
      summary.failed++;
      logger.error(`Pandit payout for ${period} failed`, { err, panditId: String(id) });
    }
  }

  logger.info(
    `Pandit payouts ${period}: ${summary.paid} created (${formatRupees(summary.total)}), ${summary.carried} carried forward, ${summary.noAccount} without a verified account, ${summary.failed} failed`
  );
  return summary;
}

// ── The team's actions (Super Admin API) ──────────────────────────────

/** After money is sent, mark the oldest approved commissions it covers as paid. */
async function markCommissionsPaid(panditId: Types.ObjectId, payoutId: Types.ObjectId): Promise<void> {
  const [totals, rows] = await Promise.all([
    ledgerTotals(panditId),
    Commission.find({ panditId, status: { $in: ["approved", "paid"] } })
      .sort({ approvedAt: -1, _id: -1 })
      .select("amount status")
      .lean(),
  ]);
  const unpaid = round2(totals.earned - totals.paidOut);
  const ids = rowsToMarkPaid(
    rows.map((r) => ({ id: String(r._id), amount: r.amount, status: r.status as "approved" | "paid" })),
    unpaid
  );
  if (ids.length) {
    await Commission.updateMany({ _id: { $in: ids }, status: "approved" }, { $set: { status: "paid", paidAt: new Date(), payoutId } });
  }
}

async function findProcessing(payoutId: string) {
  if (!Types.ObjectId.isValid(payoutId)) throw new AppError("Payout not found", 404);
  const payout = await Payout.findById(payoutId).select("status").lean();
  if (!payout) throw new AppError("Payout not found", 404);
  if (payout.status !== "processing") throw new AppError(`This payout is already ${payout.status}.`, 409);
}

/** The money was sent: record the bank reference (UTR). */
export async function markPayoutProcessed(payoutId: string, input: { utr: string; processedBy: string }) {
  await findProcessing(payoutId);
  const payout = await Payout.findOneAndUpdate(
    { _id: payoutId, status: "processing" },
    { $set: { status: "processed", utr: input.utr.trim(), processedAt: new Date(), processedBy: oid(input.processedBy) } },
    { new: true }
  ).lean();
  if (!payout) throw new AppError("This payout was changed by someone else a moment ago. Please refresh.", 409);

  await markCommissionsPaid(payout.panditId, payout._id);
  notifyPandit(payout.panditId, {
    type: "payout",
    title: "Payout sent",
    body: `${formatRupees(payout.amount)} was sent to ${payout.methodLabel} (${payout.code}). Bank reference: ${payout.utr}.`,
    action: { label: "View payouts", href: "/payouts" },
  });
  return toPayoutView(payout);
}

/** The money could not be sent: the amount goes back to the Pandit's available balance. */
export async function rejectPayout(payoutId: string, input: { reason: string; processedBy: string }) {
  await findProcessing(payoutId);
  const payout = await Payout.findOneAndUpdate(
    { _id: payoutId, status: "processing" },
    { $set: { status: "rejected", note: input.reason.trim(), processedAt: new Date(), processedBy: oid(input.processedBy) } },
    { new: true }
  ).lean();
  if (!payout) throw new AppError("This payout was changed by someone else a moment ago. Please refresh.", 409);

  notifyPandit(payout.panditId, {
    type: "payout",
    title: "Payout couldn't be sent",
    body: `${payout.code} for ${formatRupees(payout.amount)} was not sent: ${payout.note}. The money is back in your available balance.`,
    action: { label: "View payouts", href: "/payouts" },
  });
  return toPayoutView(payout);
}
