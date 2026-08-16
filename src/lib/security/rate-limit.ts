const buckets = new Map<string, { count: number; resetAt: number }>();

export function assertRateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  current.count += 1;
  if (current.count > limit) {
    throw new Error("RATE_LIMITED");
  }
}

export function isRateLimited(key: string, limit: number, windowMs: number): boolean {
  try {
    assertRateLimit(key, limit, windowMs);
    return false;
  } catch {
    return true;
  }
}
