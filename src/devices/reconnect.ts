/** Exponential backoff with full jitter: 1 s, 2 s, 4 s … capped at 60 s. */
export function backoffMs(attempt: number, random: () => number = Math.random, baseMs = 1000, maxMs = 60000): number {
  const cap = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt));
  return Math.round(cap / 2 + (random() * cap) / 2);
}
