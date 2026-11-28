import { GoogleGenAI } from "@google/genai";
import { ZodError } from "zod";

export type GeminiFailureAction = "rotate_key" | "retry_same_key" | "network_offline";

export type GeminiFailureReason =
  | "daily_quota"
  | "rate_limit"
  | "insufficient_quota"
  | "timeout"
  | "invalid_key"
  | "model_unavailable"
  | "model_overloaded"
  | "schema_error"
  | "network_offline"
  | "unknown";

export interface GeminiErrorClassification {
  action: GeminiFailureAction;
  reason: GeminiFailureReason;
  cooldownMs: number;
  retryableOnSameKey: boolean;
  shouldRotateKey: boolean;
}

export interface GeminiKeyEntrySnapshot {
  index: number;
  id: string;
  maskedKey: string;
  status: "healthy" | "cooldown";
  cooldownReason: GeminiFailureReason | null;
  cooldownRemainingMs: number;
  successCount: number;
  failureCount: number;
}

export interface GeminiKeyPoolStatus {
  totalKeys: number;
  healthyKeys: number;
  coolingDownKeys: number;
  keys: GeminiKeyEntrySnapshot[];
}

export interface ManagedGeminiKey {
  index: number;
  id: string;
  maskedKey: string;
  apiKey: string;
  client: GoogleGenAI;
}

interface InternalKeyEntry extends ManagedGeminiKey {
  cooldownUntil: number;
  cooldownReason: GeminiFailureReason | null;
  successCount: number;
  failureCount: number;
}

const COOLDOWN_RATE_LIMIT_MS = 60 * 1000;
const COOLDOWN_TIMEOUT_MS = 30 * 1000;
const COOLDOWN_INSUFFICIENT_QUOTA_MS = 30 * 60 * 1000;
const COOLDOWN_DAILY_QUOTA_MS = 60 * 60 * 1000;
const COOLDOWN_INVALID_KEY_MS = 30 * 60 * 1000;

let poolEntries: InternalKeyEntry[] = [];
let activeCursor = 0;
let envSignature: string | null = null;
let testClientsOverride: GoogleGenAI[] | null = null;

function isPlaceholderKey(token: string): boolean {
  return (
    /^your_.*_key$/i.test(token) ||
    /^replace_me$/i.test(token) ||
    /^<[^>]+>$/.test(token)
  );
}

function splitAndTrimKeys(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[,;\r\n]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !isPlaceholderKey(part));
}

/**
 * Parses Gemini API keys from environment variables:
 * - `GEMINI_API_KEYS` (comma/newline/semicolon-separated)
 * - `GEMINI_API_KEY` (single or comma/newline/semicolon-separated)
 * - `GEMINI_API_KEY_1`, `GEMINI_API_KEY_2`, ... (sorted numerically)
 * Returns trimmed, deduplicated keys in priority order.
 */
export function parseGeminiApiKeysFromEnv(
  env: Record<string, string | undefined> = process.env,
): string[] {
  const ordered: string[] = [];

  ordered.push(...splitAndTrimKeys(env.GEMINI_API_KEYS));
  ordered.push(...splitAndTrimKeys(env.GEMINI_API_KEY));

  const numberedKeys: Array<{ num: number; value: string }> = [];
  for (const [envKey, envValue] of Object.entries(env)) {
    const match = /^GEMINI_API_KEY_(\d+)$/.exec(envKey);
    if (!match || !envValue) continue;
    numberedKeys.push({ num: Number(match[1]), value: envValue });
  }

  numberedKeys.sort((a, b) => a.num - b.num);
  for (const item of numberedKeys) {
    ordered.push(...splitAndTrimKeys(item.value));
  }

  return Array.from(new Set(ordered));
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length < 4) {
    return "••••";
  }
  return `••••${trimmed.slice(-4)}`;
}

interface ExtractedErrorInfo {
  status: number | null;
  code: string;
  name: string;
  message: string;
  isSyntaxError: boolean;
}

function extractErrorInfo(err: unknown): ExtractedErrorInfo {
  if (err == null) {
    return { status: null, code: "", name: "", message: "", isSyntaxError: false };
  }

  const isSyntaxError = err instanceof SyntaxError;
  const obj = typeof err === "object" ? (err as Record<string, unknown>) : null;
  const cause =
    obj?.cause && typeof obj.cause === "object"
      ? (obj.cause as Record<string, unknown>)
      : null;
  const nestedError =
    obj?.error && typeof obj.error === "object"
      ? (obj.error as Record<string, unknown>)
      : null;
  const response =
    obj?.response && typeof obj.response === "object"
      ? (obj.response as Record<string, unknown>)
      : null;

  const rawStatus =
    obj?.status ?? obj?.statusCode ?? cause?.status ?? response?.status ?? null;
  const status =
    typeof rawStatus === "number"
      ? rawStatus
      : typeof rawStatus === "string" && /^\d+$/.test(rawStatus)
        ? Number(rawStatus)
        : null;

  const codeParts = [obj?.code, cause?.code, nestedError?.status, obj?.statusText]
    .filter((v): v is string => typeof v === "string" && v.length > 0);
  const code = codeParts.join(" ").toUpperCase();

  const name = err instanceof Error ? err.name : typeof obj?.name === "string" ? obj.name : "";

  const messageParts: string[] = [];
  if (err instanceof Error && err.message) messageParts.push(err.message);
  else if (typeof err === "string") messageParts.push(err);
  else if (typeof obj?.message === "string") messageParts.push(obj.message);

  if (typeof cause?.message === "string") messageParts.push(cause.message);
  if (typeof nestedError?.message === "string") messageParts.push(nestedError.message);
  if (code) messageParts.push(code);

  if (messageParts.length === 0) {
    try {
      messageParts.push(String(err));
    } catch {
      // ignore unstringifiable errors
    }
  }

  return {
    status,
    code,
    name,
    message: messageParts.join(" ").toLowerCase(),
    isSyntaxError,
  };
}

function makeClassification(
  action: GeminiFailureAction,
  reason: GeminiFailureReason,
  cooldownMs: number,
): GeminiErrorClassification {
  return {
    action,
    reason,
    cooldownMs,
    retryableOnSameKey: action === "retry_same_key",
    shouldRotateKey: action === "rotate_key",
  };
}

/**
 * Classifies a Gemini API or network error into an actionable recovery strategy:
 * - `rotate_key`: key invalid, quota/rate-limit exhausted, or request timed out
 * - `retry_same_key`: model unavailable/overloaded or response schema/JSON mismatch
 * - `network_offline`: local DNS/socket offline failure
 */
export function classifyGeminiError(err: unknown): GeminiErrorClassification {
  const { status, code, name, message, isSyntaxError } = extractErrorInfo(err);

  // 1. Invalid / revoked / unauthorized key -> rotate immediately with long cooldown
  if (
    status === 401 ||
    status === 403 ||
    message.includes("api_key_invalid") ||
    message.includes("api key not valid") ||
    message.includes("invalid api key") ||
    message.includes("permission_denied") ||
    message.includes("unauthenticated") ||
    message.includes("api key expired")
  ) {
    return makeClassification("rotate_key", "invalid_key", COOLDOWN_INVALID_KEY_MS);
  }

  // 2. Request timeout -> rotate to another key
  if (
    status === 408 ||
    status === 504 ||
    name === "AbortError" ||
    name === "TimeoutError" ||
    /UND_ERR_.*_TIMEOUT/.test(code) ||
    code.includes("ETIMEDOUT") ||
    code.includes("ESOCKETTIMEDOUT") ||
    code.includes("DEADLINE_EXCEEDED") ||
    message.includes("timed out") ||
    message.includes("timeout") ||
    message.includes("deadline exceeded") ||
    message.includes("deadline_exceeded") ||
    message.includes("etimedout") ||
    message.includes("esockettimedout")
  ) {
    return makeClassification("rotate_key", "timeout", COOLDOWN_TIMEOUT_MS);
  }

  // 3. Quota / rate-limit / billing exhaustion -> rotate key with appropriate cooldown
  const hasDailyMarker =
    message.includes("daily") ||
    message.includes("per day") ||
    message.includes("requests per day") ||
    message.includes("limit: 0");
  const hasInsufficientMarker =
    status === 402 ||
    message.includes("not enough") ||
    message.includes("insufficient") ||
    message.includes("billing") ||
    message.includes("credit") ||
    message.includes("exceeded your current quota");
  const hasRateOrQuotaMarker =
    status === 429 ||
    message.includes("resource_exhausted") ||
    message.includes("quota_exceeded") ||
    message.includes("rate_limit_exceeded") ||
    message.includes("rate limit") ||
    message.includes("too many requests") ||
    message.includes("quota");

  if (hasDailyMarker && (hasRateOrQuotaMarker || message.includes("limit: 0"))) {
    return makeClassification("rotate_key", "daily_quota", COOLDOWN_DAILY_QUOTA_MS);
  }
  if (hasInsufficientMarker) {
    return makeClassification(
      "rotate_key",
      "insufficient_quota",
      COOLDOWN_INSUFFICIENT_QUOTA_MS,
    );
  }
  if (hasRateOrQuotaMarker) {
    return makeClassification("rotate_key", "rate_limit", COOLDOWN_RATE_LIMIT_MS);
  }

  // 4. Local DNS / offline network failure -> fail fast without rotating keys
  if (
    code.includes("ENOTFOUND") ||
    code.includes("ECONNREFUSED") ||
    code.includes("EAI_AGAIN") ||
    code.includes("ENETUNREACH") ||
    code.includes("EHOSTUNREACH") ||
    message.includes("enotfound") ||
    message.includes("econnrefused") ||
    message.includes("eai_again") ||
    message.includes("enetunreach") ||
    message.includes("ehostunreach") ||
    message.includes("getaddrinfo") ||
    (status === null && message.includes("fetch failed"))
  ) {
    return makeClassification("network_offline", "network_offline", 0);
  }

  // 5. Model-level or schema-level failures -> retry / fallback on the SAME key
  if (
    status === 404 ||
    message.includes("model not found") ||
    message.includes("not_found") ||
    message.includes("is not found for api version") ||
    message.includes("not supported for generatecontent") ||
    message.includes("unknown model")
  ) {
    return makeClassification("retry_same_key", "model_unavailable", 0);
  }

  if (
    status === 503 ||
    status === 500 ||
    status === 502 ||
    message.includes("unavailable") ||
    message.includes("high demand") ||
    message.includes("overloaded") ||
    message.includes("internal error") ||
    message.includes("internal server error")
  ) {
    return makeClassification("retry_same_key", "model_overloaded", 0);
  }

  if (
    isSyntaxError ||
    err instanceof ZodError ||
    name === "ZodError" ||
    message.includes("schema") ||
    message.includes("json") ||
    message.includes("unexpected token") ||
    message.includes("structured output") ||
    message.includes("failed to parse")
  ) {
    return makeClassification("retry_same_key", "schema_error", 0);
  }

  return makeClassification("retry_same_key", "unknown", 0);
}

function syncPoolWithEnv(): void {
  if (testClientsOverride !== null) {
    return;
  }

  const keys = parseGeminiApiKeysFromEnv(process.env);
  const nextSignature = keys.join("\n");
  if (envSignature === nextSignature) {
    return;
  }

  envSignature = nextSignature;
  activeCursor = 0;
  poolEntries = keys.map((apiKey, index) => ({
    index,
    id: `key-${index + 1}`,
    maskedKey: maskApiKey(apiKey),
    apiKey,
    client: new GoogleGenAI({ apiKey }),
    cooldownUntil: 0,
    cooldownReason: null,
    successCount: 0,
    failureCount: 0,
  }));
}

function refreshExpiredCooldowns(now: number): void {
  for (const entry of poolEntries) {
    if (entry.cooldownUntil > 0 && entry.cooldownUntil <= now) {
      entry.cooldownUntil = 0;
      entry.cooldownReason = null;
    }
  }
}

function toManagedKey(entry: InternalKeyEntry): ManagedGeminiKey {
  return {
    index: entry.index,
    id: entry.id,
    maskedKey: entry.maskedKey,
    apiKey: entry.apiKey,
    client: entry.client,
  };
}

/**
 * Returns candidate keys in rotation order starting from the active cursor.
 * Healthy keys are returned first; if zero healthy keys exist, non-invalid
 * cooled-down keys are returned sorted by soonest cooldown expiry.
 */
export function getOrderedCandidateKeys(now = Date.now()): ManagedGeminiKey[] {
  syncPoolWithEnv();
  if (poolEntries.length === 0) {
    return [];
  }

  refreshExpiredCooldowns(now);

  const count = poolEntries.length;
  const start = ((activeCursor % count) + count) % count;
  const healthy: InternalKeyEntry[] = [];
  const cooled: InternalKeyEntry[] = [];

  for (let offset = 0; offset < count; offset++) {
    const entry = poolEntries[(start + offset) % count];
    if (!entry) continue;
    if (entry.cooldownUntil <= now) {
      healthy.push(entry);
    } else {
      cooled.push(entry);
    }
  }

  if (healthy.length > 0) {
    return healthy.map(toManagedKey);
  }

  return cooled
    .filter((entry) => entry.cooldownReason !== "invalid_key")
    .sort((a, b) => a.cooldownUntil - b.cooldownUntil)
    .map(toManagedKey);
}

export function markKeySuccess(keyIndex: number): void {
  const entry = poolEntries.find((item) => item.index === keyIndex);
  if (!entry) return;
  entry.successCount += 1;
  entry.cooldownUntil = 0;
  entry.cooldownReason = null;
}

export function markKeyFailure(
  keyIndex: number,
  classification: GeminiErrorClassification,
  now = Date.now(),
): void {
  const entryPos = poolEntries.findIndex((item) => item.index === keyIndex);
  if (entryPos === -1) return;

  const entry = poolEntries[entryPos];
  if (!entry) return;
  entry.failureCount += 1;

  if (classification.shouldRotateKey || classification.cooldownMs > 0) {
    entry.cooldownUntil = now + Math.max(0, classification.cooldownMs);
    entry.cooldownReason = classification.reason;
    if (poolEntries.length > 1) {
      activeCursor = (entryPos + 1) % poolEntries.length;
    }
  }
}

/**
 * Returns non-secret telemetry about the Gemini key pool.
 * Never exposes raw API keys.
 */
export function getGeminiKeyPoolStatus(now = Date.now()): GeminiKeyPoolStatus {
  syncPoolWithEnv();
  refreshExpiredCooldowns(now);

  const keys: GeminiKeyEntrySnapshot[] = poolEntries.map((entry) => {
    const isCooldown = entry.cooldownUntil > now;
    return {
      index: entry.index,
      id: entry.id,
      maskedKey: entry.maskedKey,
      status: isCooldown ? "cooldown" : "healthy",
      cooldownReason: isCooldown ? entry.cooldownReason : null,
      cooldownRemainingMs: isCooldown ? Math.max(0, entry.cooldownUntil - now) : 0,
      successCount: entry.successCount,
      failureCount: entry.failureCount,
    };
  });

  const healthyKeys = keys.filter((k) => k.status === "healthy").length;

  return {
    totalKeys: keys.length,
    healthyKeys,
    coolingDownKeys: keys.length - healthyKeys,
    keys,
  };
}

export function hasConfiguredGeminiKeys(): boolean {
  syncPoolWithEnv();
  return poolEntries.length > 0;
}

export function getNextHealthyGeminiClient(now = Date.now()): GoogleGenAI | null {
  syncPoolWithEnv();
  if (poolEntries.length === 0) {
    return null;
  }

  refreshExpiredCooldowns(now);

  const count = poolEntries.length;
  const start = ((activeCursor % count) + count) % count;
  for (let offset = 0; offset < count; offset++) {
    const entry = poolEntries[(start + offset) % count];
    if (entry && entry.cooldownUntil <= now) {
      return entry.client;
    }
  }

  return null;
}

export function setGeminiClientsForTesting(clients: GoogleGenAI[] | null): void {
  if (clients === null) {
    resetGeminiKeyPoolForTesting();
    return;
  }

  testClientsOverride = clients;
  envSignature = null;
  activeCursor = 0;
  poolEntries = clients.map((client, index) => ({
    index,
    id: `test-${index + 1}`,
    maskedKey: "••••test",
    apiKey: "",
    client,
    cooldownUntil: 0,
    cooldownReason: null,
    successCount: 0,
    failureCount: 0,
  }));
}

export function resetGeminiKeyPoolForTesting(): void {
  testClientsOverride = null;
  poolEntries = [];
  envSignature = null;
  activeCursor = 0;
}
