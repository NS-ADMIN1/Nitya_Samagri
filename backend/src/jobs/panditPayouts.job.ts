// src/jobs/panditPayouts.job.ts
//
// The monthly Pandit payout run. Checks every hour; from payout day on
// (PanditProgram.payoutDayOfMonth, India time) the first check of the month
// runs it, and later checks see it is done.
//
// Safe with more than one API instance running: the run is claimed with a
// single counter update, so only one server does it, and each Pandit can
// have only one scheduled payout per month anyway.
import { runMonthlyPayouts } from "../modules/pandit/payout.service";
import { logger } from "../utils/logger";

const EVERY_MS = 60 * 60 * 1000;
/** Run soon after the server starts, so a payout day spent offline is caught up. */
const FIRST_RUN_DELAY_MS = 5 * 60 * 1000;

let timer: NodeJS.Timeout | undefined;
let firstRun: NodeJS.Timeout | undefined;
let running = false;

async function run() {
  if (running) return;
  running = true;
  try {
    const summary = await runMonthlyPayouts(new Date());
    if (summary) logger.info(`Pandit payout run for ${summary.period} finished`, summary);
  } catch (err) {
    logger.error("Pandit payout job failed", { err });
  } finally {
    running = false;
  }
}

export function startPanditPayoutsJob(): void {
  if (timer) return;
  firstRun = setTimeout(run, FIRST_RUN_DELAY_MS);
  firstRun.unref();
  timer = setInterval(run, EVERY_MS);
  timer.unref();
  logger.info("Pandit payout job started");
}

export function stopPanditPayoutsJob(): void {
  if (firstRun) clearTimeout(firstRun);
  if (timer) clearInterval(timer);
  firstRun = undefined;
  timer = undefined;
}
