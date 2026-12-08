/**
 * "Hey Slotify" per-user rate limit (in memory, per server process): at most `limit` hits per user per minute.
 * Shared by the chat (and any later assistant endpoint).
 *   const limiter = makeRateLimiter(() => assistantConfig.rateLimitPerMin);
 *   const wait = limiter.take(userId);   // 0 = allowed, else seconds until a slot frees up
 */
const WINDOW_MS = 60_000;

export function makeRateLimiter(limitOf) {
  const hits = new Map(); // userId -> timestamps (ms) in the last minute
  // forget idle users so the map doesn't grow forever
  setInterval(() => {
    const now = Date.now();
    for (const [id, list] of hits) if (!list.some((t) => now - t < WINDOW_MS)) hits.delete(id);
  }, 5 * WINDOW_MS).unref();
  return {
    take(userId, now = Date.now()) {
      const recent = (hits.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
      if (recent.length >= limitOf()) {
        hits.set(userId, recent);
        return Math.ceil((WINDOW_MS - (now - recent[0])) / 1000);
      }
      recent.push(now);
      hits.set(userId, recent);
      return 0;
    },
  };
}
