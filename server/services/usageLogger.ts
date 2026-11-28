import type { GenerateContentResponseUsageMetadata } from "@google/genai";
import { insertApiUsageLog } from "../repositories/gradingRepository.js";

interface ModelPricing {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
}

const DEFAULT_PRICING: ModelPricing = {
  inputPerMillionUsd: 0.15,
  outputPerMillionUsd: 0.6,
};

const MODEL_PRICING_TABLE: Array<{ match: string; pricing: ModelPricing }> = [
  {
    match: "flash-lite",
    pricing: { inputPerMillionUsd: 0.075, outputPerMillionUsd: 0.3 },
  },
  {
    match: "3.5-flash",
    pricing: { inputPerMillionUsd: 0.25, outputPerMillionUsd: 1.0 },
  },
  {
    match: "3-flash",
    pricing: { inputPerMillionUsd: 0.15, outputPerMillionUsd: 0.6 },
  },
  {
    match: "flash",
    pricing: { inputPerMillionUsd: 0.15, outputPerMillionUsd: 0.6 },
  },
  {
    match: "pro",
    pricing: { inputPerMillionUsd: 1.25, outputPerMillionUsd: 5.0 },
  },
];

export function estimateGeminiCostUsd(
  modelUsed: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const lower = modelUsed.toLowerCase();
  const matched = MODEL_PRICING_TABLE.find((entry) => lower.includes(entry.match));
  const pricing = matched ? matched.pricing : DEFAULT_PRICING;

  const inputCost = (Math.max(0, inputTokens) / 1_000_000) * pricing.inputPerMillionUsd;
  const outputCost = (Math.max(0, outputTokens) / 1_000_000) * pricing.outputPerMillionUsd;

  return Number((inputCost + outputCost).toFixed(6));
}

export async function logGeminiUsage(params: {
  userId: string;
  endpoint: string;
  modelUsed: string;
  usageMetadata?: GenerateContentResponseUsageMetadata;
}): Promise<void> {
  const inputTokens = params.usageMetadata?.promptTokenCount ?? 0;
  const outputTokens =
    (params.usageMetadata?.candidatesTokenCount ?? 0) +
    (params.usageMetadata?.thoughtsTokenCount ?? 0);

  const estimatedUsd = estimateGeminiCostUsd(params.modelUsed, inputTokens, outputTokens);

  await insertApiUsageLog({
    user_id: params.userId,
    endpoint: params.endpoint,
    model_used: params.modelUsed,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    estimated_usd: estimatedUsd,
  });
}
