import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  executeGeminiJsonWithRotation,
  executeGeminiTextWithRotation,
  getGeminiRequestTimeoutMs,
} from "./geminiExecutor.js";
import {
  getOrderedCandidateKeys,
  resetGeminiKeyPoolForTesting,
  setGeminiClientsForTesting,
} from "./geminiKeyManager.js";
import { resetDiscoveredModelsCacheForTesting } from "../config/models.js";

const SampleSchema = z.object({
  answer: z.string().min(1),
});

describe("geminiExecutor (Key Rotation & Same-Key Model Retries)", () => {
  const origTimeoutEnv = process.env.GEMINI_REQUEST_TIMEOUT_MS;

  beforeEach(() => {
    resetGeminiKeyPoolForTesting();
    resetDiscoveredModelsCacheForTesting();
    delete process.env.GEMINI_REQUEST_TIMEOUT_MS;
  });

  afterEach(() => {
    resetGeminiKeyPoolForTesting();
    if (origTimeoutEnv === undefined) {
      delete process.env.GEMINI_REQUEST_TIMEOUT_MS;
    } else {
      process.env.GEMINI_REQUEST_TIMEOUT_MS = origTimeoutEnv;
    }
  });

  it("reads GEMINI_REQUEST_TIMEOUT_MS and supports 0 to disable", () => {
    expect(getGeminiRequestTimeoutMs()).toBe(45_000);
    process.env.GEMINI_REQUEST_TIMEOUT_MS = "12000";
    expect(getGeminiRequestTimeoutMs()).toBe(12_000);
    process.env.GEMINI_REQUEST_TIMEOUT_MS = "0";
    expect(getGeminiRequestTimeoutMs()).toBe(0);
  });

  it("throws 'Gemini client not configured' when no keys are available", async () => {
    setGeminiClientsForTesting([]);
    await expect(
      executeGeminiTextWithRotation({
        primaryModel: "gemini-3.5-flash",
        parts: [{ text: "hello" }],
      }),
    ).rejects.toThrow("Gemini client not configured");
  });

  it("retries 404 / 503 / schema errors on the SAME key without rotating to Key 2", async () => {
    const key1Mock = vi
      .fn()
      // 1st call: 404 model unavailable -> fall back to next model on Key 1
      .mockRejectedValueOnce(Object.assign(new Error("404 NOT_FOUND"), { status: 404 }))
      // 2nd call: 503 overloaded -> brief backoff & retry same model on Key 1
      .mockRejectedValueOnce(Object.assign(new Error("503 UNAVAILABLE"), { status: 503 }))
      // 3rd call: invalid schema -> schema repair retry on same model on Key 1
      .mockResolvedValueOnce({ text: JSON.stringify({ wrong: 123 }) })
      // 4th call: valid JSON on Key 1
      .mockResolvedValueOnce({ text: JSON.stringify({ answer: "ok-from-key-1" }) });

    const key2Mock = vi.fn();

    setGeminiClientsForTesting([
      { models: { generateContent: key1Mock } } as unknown as GoogleGenAI,
      { models: { generateContent: key2Mock } } as unknown as GoogleGenAI,
    ]);

    const res = await executeGeminiJsonWithRotation({
      primaryModel: "gemini-3-flash-preview",
      parts: [{ text: "solve" }],
      schema: SampleSchema,
      backoffMs: 1,
    });

    expect(res.parsed.answer).toBe("ok-from-key-1");
    expect(key1Mock).toHaveBeenCalledTimes(4);
    expect(key2Mock).not.toHaveBeenCalled();
  });

  it("rotates immediately to Key 2 when Key 1 times out (hung promise > timeoutMs)", async () => {
    const key1Mock = vi.fn().mockImplementation(
      () => new Promise(() => {
        // Never resolves
      }),
    );
    const key2Mock = vi.fn().mockResolvedValueOnce({
      text: "Hint from Key 2",
    });

    setGeminiClientsForTesting([
      { models: { generateContent: key1Mock } } as unknown as GoogleGenAI,
      { models: { generateContent: key2Mock } } as unknown as GoogleGenAI,
    ]);

    const res = await executeGeminiTextWithRotation({
      primaryModel: "gemini-3.5-flash",
      parts: [{ text: "Give a hint" }],
      timeoutMs: 25,
    });

    expect(res.text).toBe("Hint from Key 2");
    expect(key1Mock).toHaveBeenCalledTimes(1);
    expect(key2Mock).toHaveBeenCalledTimes(1);
  });

  it("rotates on 429 / RESOURCE_EXHAUSTED / daily quota / not enough and starts subsequent calls on Key 2", async () => {
    const key1Mock = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error("429 RESOURCE_EXHAUSTED: daily quota exceeded"), { status: 429 }),
      );
    const key2Mock = vi
      .fn()
      .mockResolvedValueOnce({ text: JSON.stringify({ answer: "from-key-2-first" }) })
      .mockResolvedValueOnce({ text: JSON.stringify({ answer: "from-key-2-second" }) });

    setGeminiClientsForTesting([
      { models: { generateContent: key1Mock } } as unknown as GoogleGenAI,
      { models: { generateContent: key2Mock } } as unknown as GoogleGenAI,
    ]);

    const first = await executeGeminiJsonWithRotation({
      primaryModel: "gemini-3.5-flash",
      parts: [{ text: "q1" }],
      schema: SampleSchema,
    });
    expect(first.parsed.answer).toBe("from-key-2-first");
    expect(key1Mock).toHaveBeenCalledTimes(1);
    expect(key2Mock).toHaveBeenCalledTimes(1);

    // Subsequent call should start directly on Key 2 (skipping cooled-down Key 1)
    const ordered = getOrderedCandidateKeys();
    expect(ordered[0]?.index).toBe(1);

    const second = await executeGeminiJsonWithRotation({
      primaryModel: "gemini-3.5-flash",
      parts: [{ text: "q2" }],
      schema: SampleSchema,
    });
    expect(second.parsed.answer).toBe("from-key-2-second");
    expect(key1Mock).toHaveBeenCalledTimes(1);
    expect(key2Mock).toHaveBeenCalledTimes(2);
  });

  it("throws cleanly without infinite loops when all keys are exhausted", async () => {
    const quotaErr = Object.assign(new Error("not enough quota remaining"), { status: 429 });
    const key1Mock = vi.fn().mockRejectedValue(quotaErr);
    const key2Mock = vi.fn().mockRejectedValue(quotaErr);

    setGeminiClientsForTesting([
      { models: { generateContent: key1Mock } } as unknown as GoogleGenAI,
      { models: { generateContent: key2Mock } } as unknown as GoogleGenAI,
    ]);

    await expect(
      executeGeminiTextWithRotation({
        primaryModel: "gemini-3.5-flash",
        parts: [{ text: "hello" }],
      }),
    ).rejects.toThrow("not enough quota remaining");

    expect(key1Mock).toHaveBeenCalledTimes(1);
    expect(key2Mock).toHaveBeenCalledTimes(1);
  });

  it("retries schema repair on the SAME primary model and SAME key when ZodError occurs", async () => {
    const key1Mock = vi
      .fn()
      // 1st call: valid JSON, but fails Zod schema (missing 'answer')
      .mockResolvedValueOnce({ text: JSON.stringify({ unexpected: "value" }) })
      // 2nd call: valid schema on same primary model
      .mockResolvedValueOnce({ text: JSON.stringify({ answer: "repaired-ok" }) });

    const key2Mock = vi.fn();

    setGeminiClientsForTesting([
      { models: { generateContent: key1Mock } } as unknown as GoogleGenAI,
      { models: { generateContent: key2Mock } } as unknown as GoogleGenAI,
    ]);

    const res = await executeGeminiJsonWithRotation({
      primaryModel: "gemini-3.5-flash",
      parts: [{ text: "question" }],
      schema: SampleSchema,
    });

    expect(res.parsed.answer).toBe("repaired-ok");
    expect(res.modelUsed).toBe("gemini-3.5-flash");
    expect(key1Mock).toHaveBeenCalledTimes(2);
    expect(key1Mock.mock.calls[0]?.[0]?.model).toBe("gemini-3.5-flash");
    expect(key1Mock.mock.calls[1]?.[0]?.model).toBe("gemini-3.5-flash");
    expect(key2Mock).not.toHaveBeenCalled();
  });
});
