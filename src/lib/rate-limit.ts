/**
 * Simple in-memory sliding-window rate limiter.
 * On Vercel serverless each cold start resets, so this is "best-effort"
 * — good enough to block rapid automated abuse from a single IP.
 */

const hits = new Map<string, number[]>();
const WINDOW_MS = 60_000; // 1 minute
const MAX_HITS = 10;      // per window

export function rateLimit(key: string): { ok: boolean; remaining: number } {
  const now = Date.now();
  const timestamps = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (timestamps.length >= MAX_HITS) {
    hits.set(key, timestamps);
    return { ok: false, remaining: 0 };
  }
  timestamps.push(now);
  hits.set(key, timestamps);
  return { ok: true, remaining: MAX_HITS - timestamps.length };
}
