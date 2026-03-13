// Manages the background refresh cycle via node-cron.
// The cron runs entirely off the request/response path.

import cron from 'node-cron';
import { fetchAllFeeds } from './fetcher.js';

const INTERVAL = parseInt(process.env.REFRESH_INTERVAL_MINUTES || '15', 10);

// State exposed to the /api/status endpoint
export const schedulerState = {
  running:    false,
  lastRun:    null,
  lastResult: null,
  nextRun:    null,
  startedAt:  null,
};

let cronJob = null;

/**
 * Compute the actual next cron tick for a given interval.
 * e.g. INTERVAL=15 → next tick is at :00, :15, :30, or :45
 */
function getNextRunTime() {
  const now     = new Date();
  const mins    = now.getMinutes();
  const nextMin = Math.ceil((mins + 1) / INTERVAL) * INTERVAL;
  const next    = new Date(now);
  next.setMinutes(nextMin, 0, 0);
  // If rounding overflowed into the next hour, setMinutes handles it automatically
  return next;
}

/** Run a fetch cycle, guarding against overlapping runs */
async function runCycle() {
  if (schedulerState.running) {
    console.log('[scheduler] Skipping — previous cycle still running');
    return;
  }
  schedulerState.running = true;
  schedulerState.lastRun = new Date();
  try {
    const result          = await fetchAllFeeds();
    schedulerState.lastResult = result;
  } catch (err) {
    console.error('[scheduler] Unhandled error in fetch cycle:', err.message);
    schedulerState.lastResult = { error: err.message };
  } finally {
    schedulerState.running = false;
    schedulerState.nextRun = getNextRunTime();
  }
}

/** Start the scheduler and do an immediate first fetch */
export function startScheduler() {
  schedulerState.startedAt = new Date();

  const cronExpr = `*/${INTERVAL} * * * *`;
  cronJob = cron.schedule(cronExpr, runCycle, { timezone: 'Europe/London' });

  console.log(`[scheduler] Started — refreshing every ${INTERVAL} minutes (Europe/London)`);
  schedulerState.nextRun = getNextRunTime();

  // Fetch immediately on startup so the DB has data straight away
  setImmediate(runCycle);
}

export function stopScheduler() {
  if (cronJob) {
    cronJob.stop();
    console.log('[scheduler] Stopped');
  }
}
