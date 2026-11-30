// src/modules/pandit/program.service.ts
//
// The programme's rules (models/PanditProgram.ts): the default rate,
// approval days, payout day, minimum, processing days, whether withdrawals
// are on, the referral window. Read often, changed rarely, so each server
// keeps a copy for a minute; a change made on one server reaches the others
// within that minute.
import { IPanditProgram, PANDIT_PROGRAM_KEY, PanditProgram } from "../../database/models/PanditProgram";
import { AppError } from "../../utils/AppError";

export interface ProgramRules {
  defaultRate: number;
  approvalDays: number;
  payoutDayOfMonth: number;
  minPayout: number;
  processingDays: number;
  withdrawalsEnabled: boolean;
  attributionMonths: number;
  referralWindowDays: number;
}

type ProgramFields = Pick<IPanditProgram, keyof ProgramRules>;

const CACHE_MS = 60 * 1000;
let cached: { rules: ProgramRules; at: number } | null = null;

function toRules(doc: ProgramFields | null): ProgramRules {
  if (!doc) throw new AppError("Pandit programme settings could not be loaded", 500);
  return {
    defaultRate: doc.defaultRate,
    approvalDays: doc.approvalDays,
    payoutDayOfMonth: doc.payoutDayOfMonth,
    minPayout: doc.minPayout,
    processingDays: doc.processingDays,
    withdrawalsEnabled: doc.withdrawalsEnabled,
    attributionMonths: doc.attributionMonths,
    referralWindowDays: doc.referralWindowDays,
  };
}

/** The current rules. The settings record is created with the defaults the first time. */
export async function getProgram(): Promise<ProgramRules> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.rules;

  let doc: ProgramFields | null = await PanditProgram.findOne({ key: PANDIT_PROGRAM_KEY }).lean();
  if (!doc) {
    try {
      doc = (await PanditProgram.create({ key: PANDIT_PROGRAM_KEY })).toObject();
    } catch {
      // Another request created it at the same moment.
      doc = await PanditProgram.findOne({ key: PANDIT_PROGRAM_KEY }).lean();
    }
  }

  const rules = toRules(doc);
  cached = { rules, at: Date.now() };
  return rules;
}

/** Change some of the rules (Super Admin). */
export async function updateProgram(changes: Partial<ProgramRules>): Promise<ProgramRules> {
  await getProgram(); // makes sure the record exists
  const doc: ProgramFields | null = await PanditProgram.findOneAndUpdate(
    { key: PANDIT_PROGRAM_KEY },
    { $set: changes },
    { new: true, runValidators: true }
  ).lean();

  const rules = toRules(doc);
  cached = { rules, at: Date.now() };
  return rules;
}
