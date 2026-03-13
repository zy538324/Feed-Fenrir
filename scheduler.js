// src/scheduler.js
// Manages the background 15-minute refresh cycle.
// The cron runs entirely off the request/response path.

import cron from 'node-cron';
import { fetchAllFeeds } from './fetcher.js';

const INTERVAL = parseInt(process.env.REFRESH_INTERVAL_MINUTES || '15');

// State exposed to the /api/status endpoint
export const schedulerState = {
  running:     false,
  lastRun:     null,
  lastResult:  null,
  nextRun:     null,
  startedAt:   null,
};

let cronJob = null;

/** Run a fetch cycle, guarding against overlapping runs */
async function runCycle() {
  if (schedulerState.running) {
    console.log('[scheduler] Skipping — previous cycle still running');
    return;
  }
  schedulerState.running = true;
  schedulerState.lastRun = new Date();
  try {
    const result = await fetchAllFeeds();
    schedulerState.lastResult = result;
  } catch (err) {
    console.error('[scheduler] Unhandled error in fetch cycle:', err.message);
    schedulerState.lastResult = { error: err.message };
  } finally {
    schedulerState.running    = false;
    schedulerState.nextRun    = getNextRunTime();
  }
}

function getNextRunTime() {
  const next = new Date();
  next.setMinutes(next.getMinutes() + INTERVAL, 0, 0);
  return next;
}

/** Start the scheduler and do an immediate first fetch */
export function startScheduler() {
  schedulerState.startedAt = new Date();

  // node-cron expression: every N minutes
  const cronExpr = `*/${INTERVAL} * * * *`;
  cronJob = cron.schedule(cronExpr, runCycle, { timezone: 'Europe/London' });

  console.log(`[scheduler] Started — refreshing every ${INTERVAL} minutes (Europe/London)`);
  schedulerState.nextRun = getNextRunTime();

  // Run immediately on startup so the DB has data right away
  setImmediate(runCycle);
}

export function stopScheduler() {
  if (cronJob) {
    cronJob.stop();
    console.log('[scheduler] Stopped');
  }
}
