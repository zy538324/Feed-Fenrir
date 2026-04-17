import { all, batch } from "./d1.js";

const SCHEDULER_KEYS = [
  "scheduler_running",
  "scheduler_last_run",
  "scheduler_last_result",
  "scheduler_started_at",
];

function parseNumber(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function getSchedulerState(env) {
  const rows = await all(
    env,
    `SELECT key, value
     FROM app_state
     WHERE key IN (${SCHEDULER_KEYS.map(() => "?").join(", ")})`,
    SCHEDULER_KEYS,
  );

  const map = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  return {
    running: map.scheduler_running === "true",
    lastRun: parseNumber(map.scheduler_last_run),
    lastResult: map.scheduler_last_result ? JSON.parse(map.scheduler_last_result) : null,
    startedAt: parseNumber(map.scheduler_started_at),
  };
}

export async function mergeSchedulerState(env, patch) {
  const now = Date.now();
  const entries = Object.entries({
    scheduler_running:
      typeof patch.running === "boolean" ? String(patch.running) : undefined,
    scheduler_last_run:
      patch.lastRun == null ? undefined : String(patch.lastRun),
    scheduler_last_result:
      patch.lastResult == null ? undefined : JSON.stringify(patch.lastResult),
    scheduler_started_at:
      patch.startedAt == null ? undefined : String(patch.startedAt),
  }).filter(([, value]) => value !== undefined);

  await batch(
    env,
    entries.map(([key, value]) =>
      env.DB.prepare(
        `INSERT INTO app_state (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE
           SET value = excluded.value,
               updated_at = excluded.updated_at`,
      ).bind(key, value, now),
    ),
  );
}
