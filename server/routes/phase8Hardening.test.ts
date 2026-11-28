import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { app } from "../app.js";
import {
  resetAiRateLimitsForTesting,
  setAiRateLimitConfigForTesting,
} from "../middleware/aiRateLimit.js";
import { devUsageLogsStore } from "../repositories/gradingRepository.js";
import { resetGeminiKeyPoolForTesting } from "../lib/geminiClient.js";
import {
  classifyGeminiError,
  getOrderedCandidateKeys,
  markKeyFailure,
} from "../lib/geminiKeyManager.js";
import type { MonthlyUsageSummaryDto } from "../routes/usage.js";

describe("Phase 8 Production Hardening (Rate Limiting, Usage Billing, & Robots)", () => {
  const userId = "phase8-user-1";
  const token = `Bearer test-token-user-${userId}`;
  const otherToken = "Bearer test-token-user-phase8-other";

  beforeEach(() => {
    resetAiRateLimitsForTesting();
    setAiRateLimitConfigForTesting(null);
    devUsageLogsStore.clear();
  });

  afterEach(() => {
    resetAiRateLimitsForTesting();
    setAiRateLimitConfigForTesting(null);
  });

  it("enforces per-user minute AI rate limit with 429 RATE_LIMITED and isolates users", async () => {
    setAiRateLimitConfigForTesting({ perMinute: 2, perDay: 10 });

    // Call 1 (hits AI route -> fails validation 400 after passing rate limit)
    const r1 = await app.request("/api/papers/ingest", {
      method: "POST",
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(r1.status).toBe(400);
    expect(r1.headers.get("X-RateLimit-Remaining-Minute")).toBe("1");

    // Call 2
    const r2 = await app.request("/api/papers/ingest", {
      method: "POST",
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(r2.status).toBe(400);
    expect(r2.headers.get("X-RateLimit-Remaining-Minute")).toBe("0");

    // Call 3 -> blocked by 429 RATE_LIMITED
    const r3 = await app.request("/api/papers/ingest", {
      method: "POST",
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(r3.status).toBe(429);
    const errBody = (await r3.json()) as {
      error: { code: string; details: { window: string; limit: number } };
    };
    expect(errBody.error.code).toBe("RATE_LIMITED");
    expect(errBody.error.details.window).toBe("minute");
    expect(errBody.error.details.limit).toBe(2);

    // Other user is completely unaffected
    const otherRes = await app.request("/api/papers/ingest", {
      method: "POST",
      headers: { Authorization: otherToken, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(otherRes.status).toBe(400);
  });

  it("enforces per-user daily AI safety cap", async () => {
    setAiRateLimitConfigForTesting({ perMinute: 50, perDay: 1 });

    const r1 = await app.request("/api/responses/resp-missing/appeal", {
      method: "POST",
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify({ disputeNote: "Re-check please" }),
    });
    expect(r1.status).toBe(404);

    const r2 = await app.request("/api/responses/resp-missing/appeal", {
      method: "POST",
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify({ disputeNote: "Re-check again" }),
    });
    expect(r2.status).toBe(429);
    const errBody = (await r2.json()) as {
      error: { code: string; details: { window: string } };
    };
    expect(errBody.error.code).toBe("RATE_LIMITED");
    expect(errBody.error.details.window).toBe("daily");
  });

  it("aggregates monthly Gemini tokens & USD spend in GET /api/usage per user", async () => {
    const nowIso = new Date().toISOString();
    const lastYearIso = "2024-01-01T00:00:00Z";

    devUsageLogsStore.set(userId, [
      {
        id: "log-1",
        user_id: userId,
        endpoint: "POST /api/attempts/:id/grade",
        model_used: "gemini-3.5-flash",
        input_tokens: 12000,
        output_tokens: 3000,
        estimated_usd: 0.006,
        created_at: nowIso,
      },
      {
        id: "log-2",
        user_id: userId,
        endpoint: "POST /api/papers/ingest",
        model_used: "gemini-3.1-flash-lite",
        input_tokens: 8000,
        output_tokens: 1500,
        estimated_usd: 0.00105,
        created_at: nowIso,
      },
      {
        id: "log-old",
        user_id: userId,
        endpoint: "POST /api/papers/ingest",
        model_used: "gemini-3.1-flash-lite",
        input_tokens: 99999,
        output_tokens: 99999,
        estimated_usd: 9.99,
        created_at: lastYearIso,
      },
    ]);

    devUsageLogsStore.set("phase8-other", [
      {
        id: "log-other",
        user_id: "phase8-other",
        endpoint: "POST /api/attempts/:id/grade",
        model_used: "gemini-3.5-flash",
        input_tokens: 50000,
        output_tokens: 50000,
        estimated_usd: 5.0,
        created_at: nowIso,
      },
    ]);

    const res = await app.request("/api/usage", {
      headers: { Authorization: token },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as MonthlyUsageSummaryDto;

    expect(body.totalRequests).toBe(2);
    expect(body.totalInputTokens).toBe(20000);
    expect(body.totalOutputTokens).toBe(4500);
    expect(body.totalTokens).toBe(24500);
    expect(body.estimatedUsd).toBe(0.00705);
    expect(body.byModel.map((m) => m.modelUsed)).toEqual([
      "gemini-3.5-flash",
      "gemini-3.1-flash-lite",
    ]);
  });

  it("includes non-secret keyPool telemetry in GET /api/usage without leaking raw API keys", async () => {
    const prevKeys = process.env.GEMINI_API_KEYS;
    const prevSingle = process.env.GEMINI_API_KEY;
    const secretA = "AIzaSySecretTestKeyAlpha1234";
    const secretB = "AIzaSySecretTestKeyBeta5678";

    try {
      process.env.GEMINI_API_KEYS = `${secretA},${secretB}`;
      delete process.env.GEMINI_API_KEY;
      resetGeminiKeyPoolForTesting();

      const keys = getOrderedCandidateKeys();
      expect(keys).toHaveLength(2);
      markKeyFailure(1, classifyGeminiError(new Error("429 RESOURCE_EXHAUSTED")));

      const res = await app.request("/api/usage", {
        headers: { Authorization: token },
      });
      expect(res.status).toBe(200);
      const rawJson = await res.text();
      expect(rawJson).not.toContain(secretA);
      expect(rawJson).not.toContain(secretB);
      expect(rawJson).not.toContain("AIzaSy");

      const body = JSON.parse(rawJson) as MonthlyUsageSummaryDto;
      expect(body.keyPool.totalKeys).toBe(2);
      expect(body.keyPool.healthyKeys).toBe(1);
      expect(body.keyPool.coolingDownKeys).toBe(1);
      expect(body.keyPool.keys.map((k) => k.maskedKey)).toEqual(["••••1234", "••••5678"]);
      expect(body.keyPool.keys[0]?.status).toBe("healthy");
      expect(body.keyPool.keys[1]?.status).toBe("cooldown");
      expect(body.keyPool.keys[1]?.cooldownReason).toBe("rate_limit");
    } finally {
      if (prevKeys === undefined) delete process.env.GEMINI_API_KEYS;
      else process.env.GEMINI_API_KEYS = prevKeys;
      if (prevSingle === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevSingle;
      resetGeminiKeyPoolForTesting();
    }
  });
});
