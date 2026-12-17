import type { RequestHandler } from "express";

export function localRateLimit(max: number, windowMs: number): RequestHandler {
  const buckets = new Map<string, { count: number; until: number }>();
  return (req, res, next) => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.until <= now) buckets.delete(key);
    }
    const key = req.ip ?? "unknown";
    const bucket = buckets.get(key) ?? { count: 0, until: now + windowMs };
    if (bucket.count >= max || (!buckets.has(key) && buckets.size >= 10000)) {
      res.setHeader(
        "Retry-After",
        String(Math.max(1, Math.ceil((bucket.until - now) / 1000))),
      );
      res
        .status(429)
        .json({ error: { code: "RATE_LIMITED", message: "Try again later." } });
      return;
    }
    bucket.count++;
    buckets.set(key, bucket);
    next();
  };
}
