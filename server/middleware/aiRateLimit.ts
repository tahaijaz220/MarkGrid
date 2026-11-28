import type { MiddlewareHandler } from "hono";
import { getAuthenticatedUser, type AuthContext } from "../middleware/auth.js";
import { formatErrorEnvelope } from "../lib/errors.js";

export interface AiRateLimitConfig {
  perMinute: number;
  perDay: number;
}

interface BucketWindow {
  timestamps: number[];
  dayKey: string;
  dayCount: number;
}

const userBuckets = new Map<string, BucketWindow>();
let testingOverrideConfig: AiRateLimitConfig | null = null;

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getAiRateLimitConfig(): AiRateLimitConfig {
  if (testingOverrideConfig) return testingOverrideConfig;
  return {
    perMinute: parsePositiveInt(process.env.AI_RATE_LIMIT_PER_MINUTE, 30),
    perDay: parsePositiveInt(process.env.AI_RATE_LIMIT_PER_DAY, 300),
  };
}

export function setAiRateLimitConfigForTesting(cfg: AiRateLimitConfig | null): void {
  testingOverrideConfig = cfg;
}

export function resetAiRateLimitsForTesting(): void {
  userBuckets.clear();
}

function getUtcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function getOrPruneBucket(userId: string, nowMs: number): BucketWindow {
  const dayKey = getUtcDayKey(nowMs);
  const existing = userBuckets.get(userId);
  const minuteCutoff = nowMs - 60_000;

  if (!existing) {
    const created: BucketWindow = { timestamps: [], dayKey, dayCount: 0 };
    userBuckets.set(userId, created);
    return created;
  }

  existing.timestamps = existing.timestamps.filter((t) => t > minuteCutoff);
  if (existing.dayKey !== dayKey) {
    existing.dayKey = dayKey;
    existing.dayCount = 0;
  }
  return existing;
}

export function getUserAiQuotaStatus(
  userId: string,
  nowMs = Date.now(),
): {
  minuteUsed: number;
  minuteLimit: number;
  dailyUsed: number;
  dailyLimit: number;
  dailyRemaining: number;
} {
  const cfg = getAiRateLimitConfig();
  const bucket = getOrPruneBucket(userId, nowMs);
  return {
    minuteUsed: bucket.timestamps.length,
    minuteLimit: cfg.perMinute,
    dailyUsed: bucket.dayCount,
    dailyLimit: cfg.perDay,
    dailyRemaining: Math.max(0, cfg.perDay - bucket.dayCount),
  };
}

/**
 * Per-user AI rate limiting middleware (rolling minute cap + UTC daily cap)
 * protecting Gemini quota & billing on Vercel Hobby deployments.
 */
export const aiRateLimitMiddleware: MiddlewareHandler<AuthContext> = async (c, next) => {
  const user = getAuthenticatedUser(c);
  const nowMs = Date.now();
  const cfg = getAiRateLimitConfig();
  const bucket = getOrPruneBucket(user.id, nowMs);

  if (bucket.timestamps.length >= cfg.perMinute) {
    const oldest = bucket.timestamps[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000));
    c.header("Retry-After", String(retryAfterSeconds));
    return c.json(
      formatErrorEnvelope(
        "RATE_LIMITED",
        `AI minute rate limit reached (${cfg.perMinute}/min). Try again in ${retryAfterSeconds}s.`,
        { window: "minute", limit: cfg.perMinute, retryAfterSeconds },
      ),
      429,
    );
  }

  if (bucket.dayCount >= cfg.perDay) {
    const tomorrow = new Date(nowMs);
    tomorrow.setUTCHours(24, 0, 0, 0);
    const retryAfterSeconds = Math.max(1, Math.ceil((tomorrow.getTime() - nowMs) / 1000));
    c.header("Retry-After", String(retryAfterSeconds));
    return c.json(
      formatErrorEnvelope(
        "RATE_LIMITED",
        `Daily AI safety cap reached (${cfg.perDay}/day). Resets at 00:00 UTC.`,
        { window: "daily", limit: cfg.perDay, retryAfterSeconds },
      ),
      429,
    );
  }

  bucket.timestamps.push(nowMs);
  bucket.dayCount += 1;

  c.header("X-RateLimit-Limit-Minute", String(cfg.perMinute));
  c.header("X-RateLimit-Remaining-Minute", String(Math.max(0, cfg.perMinute - bucket.timestamps.length)));
  c.header("X-RateLimit-Limit-Daily", String(cfg.perDay));
  c.header("X-RateLimit-Remaining-Daily", String(Math.max(0, cfg.perDay - bucket.dayCount)));

  await next();
};
