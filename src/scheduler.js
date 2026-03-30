export function getRefreshIntervalMinutes(env) {
  return Number.parseInt(env.REFRESH_INTERVAL_MINUTES || "15", 10);
}

export function getNextRunTime(intervalMinutes, now = Date.now()) {
  const intervalMs = intervalMinutes * 60 * 1000;
  return Math.ceil((now + 1) / intervalMs) * intervalMs;
}
