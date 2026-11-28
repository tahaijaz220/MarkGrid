import type { GoogleGenAI } from "@google/genai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  discoverLiveFallbackModels,
  resetDiscoveredModelsCacheForTesting,
} from "../config/models.js";
import {
  getGeminiClient,
  hasConfiguredGeminiKeys,
  setGeminiClientForTesting,
} from "./geminiClient.js";
import {
  classifyGeminiError,
  getGeminiKeyPoolStatus,
  getNextHealthyGeminiClient,
  getOrderedCandidateKeys,
  markKeyFailure,
  markKeySuccess,
  maskApiKey,
  parseGeminiApiKeysFromEnv,
  resetGeminiKeyPoolForTesting,
  setGeminiClientsForTesting,
} from "./geminiKeyManager.js";

describe("parseGeminiApiKeysFromEnv", () => {
  it("parses comma, semicolon, and newline-separated GEMINI_API_KEYS, GEMINI_API_KEY, and numerically sorted GEMINI_API_KEY_N", () => {
    const keys = parseGeminiApiKeysFromEnv({
      GEMINI_API_KEYS: " key-a , key-b;\nkey-c\r\nkey-a ",
      GEMINI_API_KEY: "key-d, key-b",
      GEMINI_API_KEY_10: "key-10",
      GEMINI_API_KEY_2: "key-2",
      GEMINI_API_KEY_1: "key-1",
      GEMINI_API_KEY_EMPTY: "   ",
    });

    expect(keys).toEqual(["key-a", "key-b", "key-c", "key-d", "key-1", "key-2", "key-10"]);
  });

  it("returns empty array when no keys are configured", () => {
    expect(parseGeminiApiKeysFromEnv({})).toEqual([]);
  });

  it("filters out obvious placeholder tokens while keeping test keys", () => {
    const keys = parseGeminiApiKeysFromEnv({
      GEMINI_API_KEY: "your_gemini_api_key",
      GEMINI_API_KEYS: "replace_me, <YOUR_KEY>, key1, test-key",
    });
    expect(keys).toEqual(["key1", "test-key"]);
  });
});

describe("maskApiKey", () => {
  it("masks keys keeping only the last 4 characters", () => {
    expect(maskApiKey("AIzaSyDummyKey1234")).toBe("••••1234");
    expect(maskApiKey("abcd")).toBe("••••abcd");
    expect(maskApiKey("abc")).toBe("••••");
    expect(maskApiKey("")).toBe("••••");
  });
});

describe("classifyGeminiError", () => {
  it("classifies model/schema errors as retry_same_key", () => {
    const notFound = classifyGeminiError(Object.assign(new Error("Model not found"), { status: 404 }));
    expect(notFound.action).toBe("retry_same_key");
    expect(notFound.reason).toBe("model_unavailable");
    expect(notFound.retryableOnSameKey).toBe(true);
    expect(notFound.shouldRotateKey).toBe(false);

    const overloaded = classifyGeminiError(
      Object.assign(new Error("503 UNAVAILABLE: high demand"), { status: 503 }),
    );
    expect(overloaded.action).toBe("retry_same_key");
    expect(overloaded.reason).toBe("model_overloaded");

    const glitch = classifyGeminiError(Object.assign(new Error("Internal error"), { status: 500 }));
    expect(glitch.action).toBe("retry_same_key");
    expect(glitch.reason).toBe("model_overloaded");

    const schemaErr = classifyGeminiError(new SyntaxError("Unexpected token in JSON"));
    expect(schemaErr.action).toBe("retry_same_key");
    expect(schemaErr.reason).toBe("schema_error");

    const zodResult = z.object({ score: z.number() }).safeParse({ score: "bad" });
    expect(zodResult.success).toBe(false);
    if (!zodResult.success) {
      const zodClassified = classifyGeminiError(zodResult.error);
      expect(zodClassified.action).toBe("retry_same_key");
      expect(zodClassified.reason).toBe("schema_error");
    }
  });

  it("classifies timeouts as rotate_key", () => {
    const abortErr = new Error("The operation was aborted");
    abortErr.name = "AbortError";
    expect(classifyGeminiError(abortErr)).toMatchObject({
      action: "rotate_key",
      reason: "timeout",
      shouldRotateKey: true,
    });

    const timeoutErr = new Error("Request timed out");
    timeoutErr.name = "TimeoutError";
    expect(classifyGeminiError(timeoutErr)).toMatchObject({
      action: "rotate_key",
      reason: "timeout",
    });

    expect(
      classifyGeminiError(Object.assign(new Error("fetch failed"), { cause: { code: "UND_ERR_CONNECT_TIMEOUT" } })),
    ).toMatchObject({
      action: "rotate_key",
      reason: "timeout",
    });

    expect(classifyGeminiError(Object.assign(new Error("Gateway timeout"), { status: 504 }))).toMatchObject({
      action: "rotate_key",
      reason: "timeout",
    });

    expect(classifyGeminiError(new Error("DEADLINE_EXCEEDED"))).toMatchObject({
      action: "rotate_key",
      reason: "timeout",
    });
  });

  it("classifies quota, rate limit, and billing errors as rotate_key", () => {
    expect(
      classifyGeminiError(Object.assign(new Error("RESOURCE_EXHAUSTED"), { status: 429 })),
    ).toMatchObject({
      action: "rotate_key",
      reason: "rate_limit",
      shouldRotateKey: true,
    });

    expect(
      classifyGeminiError(Object.assign(new Error("Daily quota limit: 0 exceeded"), { status: 429 })),
    ).toMatchObject({
      action: "rotate_key",
      reason: "daily_quota",
    });

    expect(classifyGeminiError(new Error("Not enough credit / billing disabled"))).toMatchObject({
      action: "rotate_key",
      reason: "insufficient_quota",
    });
  });

  it("classifies invalid/revoked keys as rotate_key with invalid_key reason", () => {
    expect(
      classifyGeminiError(Object.assign(new Error("API_KEY_INVALID"), { status: 401 })),
    ).toMatchObject({
      action: "rotate_key",
      reason: "invalid_key",
      shouldRotateKey: true,
    });

    expect(
      classifyGeminiError(Object.assign(new Error("PERMISSION_DENIED"), { status: 403 })),
    ).toMatchObject({
      action: "rotate_key",
      reason: "invalid_key",
    });
  });

  it("classifies DNS/socket offline errors as network_offline", () => {
    expect(
      classifyGeminiError(Object.assign(new Error("getaddrinfo ENOTFOUND generativelanguage.googleapis.com"), { code: "ENOTFOUND" })),
    ).toMatchObject({
      action: "network_offline",
      reason: "network_offline",
      retryableOnSameKey: false,
      shouldRotateKey: false,
    });

    expect(classifyGeminiError(new Error("fetch failed"))).toMatchObject({
      action: "network_offline",
      reason: "network_offline",
    });
  });
});

describe("key pool rotation, cooldowns, and telemetry", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetGeminiKeyPoolForTesting();
    resetDiscoveredModelsCacheForTesting();
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEYS;
    for (const k of Object.keys(process.env)) {
      if (/^GEMINI_API_KEY_\d+$/.test(k)) Reflect.deleteProperty(process.env, k);
    }
  });

  afterEach(() => {
    resetGeminiKeyPoolForTesting();
    resetDiscoveredModelsCacheForTesting();
    process.env = { ...originalEnv };
  });

  it("rotates past failed keys, updates telemetry without exposing raw secrets, and recovers after cooldown", () => {
    process.env.GEMINI_API_KEYS = "secret-key-1111,secret-key-2222,secret-key-3333";

    const now = 1_000_000;
    const initial = getOrderedCandidateKeys(now);
    expect(initial.map((k) => k.id)).toEqual(["key-1", "key-2", "key-3"]);
    expect(initial.map((k) => k.maskedKey)).toEqual(["••••1111", "••••2222", "••••3333"]);

    const rateLimit = classifyGeminiError(Object.assign(new Error("429 rate limit"), { status: 429 }));
    markKeyFailure(0, rateLimit, now);

    // Subsequent calls start directly on key-2, skipping cooled-down key-1
    const afterFailure = getOrderedCandidateKeys(now + 1_000);
    expect(afterFailure.map((k) => k.id)).toEqual(["key-2", "key-3"]);

    markKeySuccess(1);

    const status = getGeminiKeyPoolStatus(now + 1_000);
    expect(status.totalKeys).toBe(3);
    expect(status.healthyKeys).toBe(2);
    expect(status.coolingDownKeys).toBe(1);
    expect(status.keys[0]).toMatchObject({
      index: 0,
      id: "key-1",
      maskedKey: "••••1111",
      status: "cooldown",
      cooldownReason: "rate_limit",
      failureCount: 1,
    });
    expect(status.keys[1]).toMatchObject({
      index: 1,
      status: "healthy",
      successCount: 1,
    });
    expect(JSON.stringify(status)).not.toContain("secret-key-");

    // Once cooldown expires, key-1 becomes healthy again
    const afterExpiry = getGeminiKeyPoolStatus(now + rateLimit.cooldownMs + 1);
    expect(afterExpiry.healthyKeys).toBe(3);
    expect(afterExpiry.coolingDownKeys).toBe(0);
  });

  it("excludes invalid_key when falling back to cooled keys and sorts remaining by soonest expiry", () => {
    process.env.GEMINI_API_KEYS = "k-1111,k-2222,k-3333";
    const now = 5_000_000;
    getOrderedCandidateKeys(now);

    markKeyFailure(0, classifyGeminiError(Object.assign(new Error("API_KEY_INVALID"), { status: 401 })), now);
    markKeyFailure(1, classifyGeminiError(Object.assign(new Error("429 rate limit"), { status: 429 })), now); // 60s
    markKeyFailure(2, classifyGeminiError(new Error("Request timed out")), now); // 30s

    expect(getNextHealthyGeminiClient(now + 100)).toBeNull();

    const fallback = getOrderedCandidateKeys(now + 100);
    expect(fallback.map((k) => k.id)).toEqual(["key-3", "key-2"]);
  });

  it("supports setGeminiClientsForTesting and geminiClient single-client compatibility", () => {
    const client1 = { id: "c1" } as unknown as GoogleGenAI;
    const client2 = { id: "c2" } as unknown as GoogleGenAI;

    setGeminiClientsForTesting([client1, client2]);
    expect(getNextHealthyGeminiClient()).toBe(client1);

    markKeyFailure(0, classifyGeminiError(new Error("timeout")), 10_000);
    expect(getNextHealthyGeminiClient(10_500)).toBe(client2);

    setGeminiClientForTesting(client1);
    expect(getGeminiClient()).toBe(client1);

    setGeminiClientForTesting(null);
    expect(getGeminiClient()).toBeNull();
    expect(hasConfiguredGeminiKeys()).toBe(false);

    process.env.GEMINI_API_KEY = "real-key-9999";
    expect(hasConfiguredGeminiKeys()).toBe(true);
  });
});

describe("discoverLiveFallbackModels per-key caching", () => {
  beforeEach(() => {
    resetDiscoveredModelsCacheForTesting();
  });

  it("caches discovered models separately per cacheScopeKey", async () => {
    const list1 = vi.fn(async () => ({
      async *[Symbol.asyncIterator]() {
        yield { name: "models/gemini-2.5-flash", supportedActions: ["generateContent"] };
      },
    }));
    const list2 = vi.fn(async () => ({
      async *[Symbol.asyncIterator]() {
        yield { name: "models/gemini-2.5-pro", supportedActions: ["generateContent"] };
      },
    }));

    const g1 = { models: { list: list1 } } as unknown as GoogleGenAI;
    const g2 = { models: { list: list2 } } as unknown as GoogleGenAI;

    const m1 = await discoverLiveFallbackModels(g1, false, "key-1");
    const m2 = await discoverLiveFallbackModels(g2, false, "key-2");
    const m1Cached = await discoverLiveFallbackModels(g1, false, "key-1");

    expect(m1).toEqual(["gemini-2.5-flash"]);
    expect(m2).toEqual(["gemini-2.5-pro"]);
    expect(m1Cached).toEqual(["gemini-2.5-flash"]);
    expect(list1).toHaveBeenCalledTimes(1);
    expect(list2).toHaveBeenCalledTimes(1);
  });
});
