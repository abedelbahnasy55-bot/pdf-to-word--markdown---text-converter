import type { Request, Response, NextFunction, RequestHandler } from "express";
import { extractClientIp } from "../utils/errorLogger.js";

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  messageArabic?: string;
  keyGenerator?: (req: Request) => string;
  skip?: (req: Request) => boolean;
}

interface BucketRecord {
  timestamps: number[];
  blockedUntil?: number;
}

const MAX_TRACKED_KEYS = 10_000;

/**
 * Memory-bounded sliding-window rate limiter middleware.
 * Protects login endpoints, conversion APIs, exports, and compiler endpoints against abuse.
 */
export function createRateLimiter(options: RateLimiterOptions): RequestHandler {
  const {
    windowMs,
    maxRequests,
    keyPrefix,
    messageArabic = "تم تجاوز الحد المسموح من المحاولات مؤقتاً. يرجى الانتظار قليلاً ثم المحاولة مجدداً.",
    keyGenerator,
    skip,
  } = options;

  const buckets = new Map<string, BucketRecord>();

  const prune = (now: number) => {
    for (const [k, record] of buckets.entries()) {
      const fresh = record.timestamps.filter((t) => now - t < windowMs);
      if (fresh.length === 0 && (!record.blockedUntil || record.blockedUntil <= now)) {
        buckets.delete(k);
      } else {
        record.timestamps = fresh;
      }
    }
    // Hard cap memory footprint under heavy DDoS / random-IP spray
    if (buckets.size > MAX_TRACKED_KEYS) {
      const toDelete = buckets.size - MAX_TRACKED_KEYS;
      let removed = 0;
      for (const k of buckets.keys()) {
        buckets.delete(k);
        removed++;
        if (removed >= toDelete) break;
      }
    }
  };

  const cleanupTimer = setInterval(() => prune(Date.now()), Math.min(windowMs, 120_000));
  if (typeof cleanupTimer.unref === "function") {
    cleanupTimer.unref();
  }

  return (req: Request, res: Response, next: NextFunction) => {
    if (skip?.(req)) {
      return next();
    }

    const now = Date.now();
    const rawKey = keyGenerator ? keyGenerator(req) : extractClientIp(req);
    const key = `${keyPrefix}:${rawKey}`;

    let record = buckets.get(key);
    if (!record) {
      record = { timestamps: [] };
      buckets.set(key, record);
    }

    record.timestamps = record.timestamps.filter((t) => now - t < windowMs);

    if (record.timestamps.length >= maxRequests) {
      const oldest = record.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.setHeader("X-RateLimit-Limit", String(maxRequests));
      res.setHeader("X-RateLimit-Remaining", "0");
      res.status(429).json({
        error: messageArabic,
        rateLimited: true,
        retryAfterSeconds: retryAfterSec,
      });
      return;
    }

    record.timestamps.push(now);
    res.setHeader("X-RateLimit-Limit", String(maxRequests));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, maxRequests - record.timestamps.length)));
    next();
  };
}
