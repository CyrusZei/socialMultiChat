/**
 * Exponential backoff with jitter: about 2s, 4s, 8s … capped at `maxMs`.
 * @param {number} attempt  0 for the first retry.
 */
export function backoff(attempt, baseMs = 2000, maxMs = 60000) {
  const delay = Math.min(maxMs, baseMs * 2 ** attempt);
  return Math.round(delay * (0.85 + Math.random() * 0.3));
}

/**
 * Schedules reconnect attempts. Only one attempt is ever pending, so a
 * platform can't end up with two connections open at once.
 * @param {() => void} connect
 */
export function createRetrier(connect) {
  let timer = null;
  let stopped = false;

  return {
    /** @param {number} delayMs */
    schedule(delayMs) {
      if (stopped) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (!stopped) connect();
      }, delayMs);
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
    get stopped() {
      return stopped;
    },
  };
}

/** "45s" or "2m", for status messages. */
export function formatDelay(ms) {
  return ms >= 60000 ? `${Math.round(ms / 60000)}m` : `${Math.round(ms / 1000)}s`;
}
