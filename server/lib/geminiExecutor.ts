import { z } from "zod";
import {
  classifyGeminiError,
  getOrderedCandidateKeys,
  hasConfiguredGeminiKeys,
  markKeyFailure,
  markKeySuccess,
} from "./geminiKeyManager.js";
import {
  discoverLiveFallbackModels,
  getGeminiFallbackModels,
} from "../config/models.js";
import { logGeminiUsage } from "../services/usageLogger.js";

export type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export interface GeminiExecutionBaseOptions {
  primaryModel: string;
  parts?: GeminiPart[];
  contents?: string | Array<{ role: string; parts: GeminiPart[] }>;
  systemInstruction?: string;
  temperature?: number;
  preferLite?: boolean;
  useLiveDiscovery?: boolean;
  fallbackModels?: boolean;
  userId?: string;
  endpoint?: string;
  timeoutMs?: number;
  backoffMs?: number;
}

export interface GeminiJsonExecutionOptions<TSchema extends z.ZodTypeAny>
  extends GeminiExecutionBaseOptions {
  schema: TSchema;
}

export interface GeminiTextExecutionResult {
  text: string;
  modelUsed: string;
  keyId: string;
  keyMasked: string;
}

export interface GeminiJsonExecutionResult<TSchema extends z.ZodTypeAny> {
  parsed: z.infer<TSchema>;
  text: string;
  modelUsed: string;
  keyId: string;
  keyMasked: string;
}

const DEFAULT_GEMINI_TIMEOUT_MS = 45_000;

/**
 * Reads `GEMINI_REQUEST_TIMEOUT_MS` (default 45000ms).
 * Explicit `0` disables the request timeout wrapper.
 */
export function getGeminiRequestTimeoutMs(): number {
  const raw = process.env.GEMINI_REQUEST_TIMEOUT_MS;
  if (raw === undefined || raw.trim() === "") {
    return DEFAULT_GEMINI_TIMEOUT_MS;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return DEFAULT_GEMINI_TIMEOUT_MS;
  }
  return Math.floor(parsed);
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildAttemptContents(
  options: GeminiExecutionBaseOptions,
  repairMessage?: string,
): Array<{ role: string; parts: GeminiPart[] }> | string {
  if (options.parts) {
    const parts = repairMessage
      ? [...options.parts, { text: repairMessage }]
      : options.parts;
    return [{ role: "user", parts }];
  }

  if (typeof options.contents === "string") {
    if (!repairMessage) return options.contents;
    return [{ role: "user", parts: [{ text: options.contents }, { text: repairMessage }] }];
  }

  if (Array.isArray(options.contents)) {
    if (!repairMessage) return options.contents;
    const cloned = options.contents.map((c) => ({ ...c, parts: [...c.parts] }));
    const last = cloned[cloned.length - 1];
    if (last) {
      last.parts.push({ text: repairMessage });
      return cloned;
    }
    return [{ role: "user", parts: [{ text: repairMessage }] }];
  }

  return repairMessage ? [{ role: "user", parts: [{ text: repairMessage }] }] : "";
}

async function callWithTimeout<T>(
  timeoutMs: number,
  fn: (abortSignal: AbortSignal | undefined) => Promise<T>,
): Promise<T> {
  if (timeoutMs <= 0) {
    return fn(undefined);
  }

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      const err = Object.assign(
        new Error(`Gemini request timed out after ${timeoutMs}ms`),
        { name: "TimeoutError", code: "ETIMEDOUT" },
      );
      reject(err);
    }, timeoutMs);
  });

  try {
    return await Promise.race([fn(controller.signal), timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

async function executeWithRotationInternal(
  options: GeminiExecutionBaseOptions & { schema?: z.ZodTypeAny },
): Promise<{
  parsed: unknown;
  text: string;
  modelUsed: string;
  keyId: string;
  keyMasked: string;
}> {
  if (!hasConfiguredGeminiKeys()) {
    throw new Error("Gemini client not configured");
  }
  const candidateKeys = getOrderedCandidateKeys();
  if (candidateKeys.length === 0) {
    throw new Error("All configured Gemini API keys were rejected as invalid");
  }

  const isJsonMode = Boolean(options.schema);
  const jsonSchema = options.schema ? z.toJSONSchema(options.schema) : undefined;
  const effectiveTimeoutMs = options.timeoutMs ?? getGeminiRequestTimeoutMs();
  let lastError: unknown = null;

  for (const key of candidateKeys) {
    let shouldRotateKey = false;
    let networkOffline = false;
    const triedModels = new Set<string>();

    const initialModels =
      options.fallbackModels === false
        ? [options.primaryModel]
        : getGeminiFallbackModels(options.primaryModel);

    const tryModelsOnKey = async (models: string[]) => {
      for (const activeModel of models) {
        if (triedModels.has(activeModel)) continue;
        triedModels.add(activeModel);

        let overloadRetriesLeft = 1;
        let schemaRetriesLeft = isJsonMode ? 1 : 0;
        let repairMessage: string | undefined;
        let modelUnavailable = false;

        while (true) {
          const contents = buildAttemptContents(options, repairMessage);

          try {
            const aiRes = await callWithTimeout(effectiveTimeoutMs, (abortSignal) =>
              key.client.models.generateContent({
                model: activeModel,
                contents,
                config: {
                  ...(options.systemInstruction !== undefined
                    ? { systemInstruction: options.systemInstruction }
                    : {}),
                  ...(options.temperature !== undefined
                    ? { temperature: options.temperature }
                    : {}),
                  ...(isJsonMode
                    ? {
                        responseMimeType: "application/json",
                        responseJsonSchema: jsonSchema,
                      }
                    : {}),
                  ...(abortSignal ? { abortSignal } : {}),
                },
              }),
            );

            if (options.userId) {
              await logGeminiUsage({
                userId: options.userId,
                endpoint: options.endpoint ?? "gemini",
                modelUsed: activeModel,
                usageMetadata: aiRes.usageMetadata,
              });
            }

            const rawText = aiRes.text ?? "";
            if (options.schema) {
              const parsedJson: unknown = JSON.parse(rawText);
              const parsed = options.schema.parse(parsedJson);
              markKeySuccess(key.index);
              return {
                parsed,
                text: rawText,
                modelUsed: activeModel,
                keyId: key.id,
                keyMasked: key.maskedKey,
              };
            }

            markKeySuccess(key.index);
            return {
              parsed: undefined,
              text: rawText.trim(),
              modelUsed: activeModel,
              keyId: key.id,
              keyMasked: key.maskedKey,
            };
          } catch (err) {
            lastError = err;
            const classification = classifyGeminiError(err);

            if (classification.action === "network_offline") {
              networkOffline = true;
              return null;
            }

            if (classification.action === "rotate_key") {
              markKeyFailure(key.index, classification);
              shouldRotateKey = true;
              return null;
            }

            // classification.action === "retry_same_key"
            if (classification.reason === "schema_error") {
              if (schemaRetriesLeft > 0) {
                schemaRetriesLeft -= 1;
                repairMessage = `\n\nPREVIOUS OUTPUT FAILED SCHEMA VALIDATION (${
                  err instanceof Error ? err.message : "Invalid JSON structure"
                }). Output ONLY valid JSON matching the exact required schema.`;
                continue;
              }
              break;
            }

            if (classification.reason === "model_overloaded" && overloadRetriesLeft > 0) {
              overloadRetriesLeft -= 1;
              const baseBackoff = options.backoffMs ?? 650;
              if (baseBackoff > 0) {
                const jitter = Math.floor(Math.random() * Math.min(350, baseBackoff));
                await delayMs(baseBackoff + jitter);
              }
              continue;
            }

            // Model unavailable (404) or overloaded after retry -> try next model on same key
            modelUnavailable = true;
            break;
          }
        }

        if (!modelUnavailable) {
          break;
        }
      }

      return null;
    };

    const firstPass = await tryModelsOnKey(initialModels);
    if (firstPass) return firstPass;

    if (networkOffline) {
      throw lastError instanceof Error ? lastError : new Error("Network offline");
    }

    if (shouldRotateKey) {
      continue;
    }

    if (options.useLiveDiscovery && lastError) {
      const lastClass = classifyGeminiError(lastError);
      if (lastClass.action === "retry_same_key" && lastClass.reason !== "schema_error") {
        const discovered = await discoverLiveFallbackModels(
          key.client,
          options.preferLite ?? false,
          key.id,
        );
        const secondPass = await tryModelsOnKey(discovered);
        if (secondPass) return secondPass;

        if (networkOffline) {
          throw lastError instanceof Error ? lastError : new Error("Network offline");
        }
        if (shouldRotateKey) {
          continue;
        }
      }
    }

    // All models on this key failed due to model errors (not key/quota/timeout errors)
    throw lastError instanceof Error
      ? lastError
      : new Error("Failed Gemini execution on current key");
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("All configured Gemini API keys failed");
}

/**
 * Executes a plain-text Gemini generation with key rotation and same-key model fallback.
 */
export async function executeGeminiTextWithRotation(
  options: GeminiExecutionBaseOptions,
): Promise<GeminiTextExecutionResult> {
  const res = await executeWithRotationInternal(options);
  return {
    text: res.text,
    modelUsed: res.modelUsed,
    keyId: res.keyId,
    keyMasked: res.keyMasked,
  };
}

/**
 * Executes a Zod-validated JSON Gemini generation with schema repair retry,
 * key rotation on quota/timeout/invalid-key, and same-key model fallback.
 */
export async function executeGeminiJsonWithRotation<TSchema extends z.ZodTypeAny>(
  options: GeminiJsonExecutionOptions<TSchema>,
): Promise<GeminiJsonExecutionResult<TSchema>> {
  const res = await executeWithRotationInternal(options);
  return {
    parsed: res.parsed as z.infer<TSchema>,
    text: res.text,
    modelUsed: res.modelUsed,
    keyId: res.keyId,
    keyMasked: res.keyMasked,
  };
}
