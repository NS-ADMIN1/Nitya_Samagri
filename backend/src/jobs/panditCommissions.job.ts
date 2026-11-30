// src/jobs/panditCommissions.job.ts
//
// Every hour, for the Pandit partner programme:
//   1. Catch up: bring the commission of every referred customer's order that
//      changed recently in step with its order. The order and payment
//      services already do this as each change happens; this run catches
//      anything missed (a server restart, an error).
//   2. Approve: commissions whose order was delivered at least the
//      programme's approval days ago, with no return open.
//
// Safe with more than one API instance running: syncing an order twice
// changes nothing, and each approval is a single conditional update.
import { approveDueCommissions, syncRecentOrders } from "../modules/pandit/commission.service";
import { logger } from "../utils/logger";

const EVERY_MS = 60 * 60 * 1000;
/** Each run looks back this far, so runs overlap and nothing falls between them. */
const LOOK_BACK_MS = 3 * 60 * 60 * 1000;
/** The first run after the server starts looks further back, in case it was down for a while. */
const FIRST_LOOK_BACK_MS = 48 * 60 * 60 * 1000;
/** Let the server finish starting before the first run. */
const FIRST_RUN_DELAY_MS = 2 * 60 * 1000;

let timer: NodeJS.Timeout | undefined;
let firstRun: NodeJS.Timeout | undefined;
let running = false;
let ranOnce = false;

async function run() {
  if (running) return; // the previous run is still going
  running = true;
  try {
    const since = new Date(Date.now() - (ranOnce ? LOOK_BACK_MS : FIRST_LOOK_BACK_MS));
    const synced = await syncRecentOrders(since);
    const approved = await approveDueCommissions(new Date());
    ranOnce = true;
    if (synced || approved) logger.info(`Pandit commissions: ${synced} order(s) checked, ${approved} commission(s) approved`);
  } catch (err) {
    logger.error("Pandit commission job failed", { err });
  } finally {
    running = false;
  }
}

export function startPanditCommissionsJob(): void {
  if (timer) return;
  firstRun = setTimeout(run, FIRST_RUN_DELAY_MS);
  firstRun.unref();
  timer = setInterval(run, EVERY_MS);
  timer.unref(); // never keeps the process alive on its own
  logger.info("Pandit commission job started");
}

export function stopPanditCommissionsJob(): void {
  if (firstRun) clearTimeout(firstRun);
  if (timer) clearInterval(timer);
  firstRun = undefined;
  timer = undefined;
}
