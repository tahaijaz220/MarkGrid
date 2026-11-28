import { Hono } from "hono";
import { authMiddleware, getAuthenticatedUser, type AuthContext } from "../middleware/auth.js";
import { getUserAiQuotaStatus } from "../middleware/aiRateLimit.js";
import { listApiUsageLogs, type ApiUsageLogRecord } from "../repositories/gradingRepository.js";
import { getGeminiKeyPoolStatus } from "../lib/geminiClient.js";

export interface UsageModelBreakdownDto {
  modelUsed: string;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  estimatedUsd: number;
}

export interface MonthlyUsageSummaryDto {
  monthLabel: string;
  periodStart: string;
  totalRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  estimatedUsd: number;
  byModel: UsageModelBreakdownDto[];
  recentLogs: ApiUsageLogRecord[];
  rateLimit: {
    minuteUsed: number;
    minuteLimit: number;
    dailyUsed: number;
    dailyLimit: number;
    dailyRemaining: number;
  };
  keyPool: ReturnType<typeof getGeminiKeyPoolStatus>;
}

export const usageRoutes = new Hono<AuthContext>();

usageRoutes.use("*", authMiddleware);

/**
 * GET /api/usage
 * Returns current-month Gemini token counts, estimated USD spend, model breakdown,
 * and active per-user AI rate-limit quota from R2 usage logs.
 */
usageRoutes.get("/", async (c) => {
  const user = getAuthenticatedUser(c);
  const now = new Date();
  const periodStartDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  const periodStart = periodStartDate.toISOString();
  const monthLabel = now.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  const allLogs = await listApiUsageLogs(user.id);
  const logs = allLogs
    .filter((row) => new Date(row.created_at).getTime() >= periodStartDate.getTime())
    .slice()
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let estimatedUsdSum = 0;
  const modelMap = new Map<string, UsageModelBreakdownDto>();

  for (const log of logs) {
    const inTok = Number(log.input_tokens ?? 0);
    const outTok = Number(log.output_tokens ?? 0);
    const usd = Number(log.estimated_usd ?? 0);

    totalInputTokens += inTok;
    totalOutputTokens += outTok;
    estimatedUsdSum += usd;

    const prev = modelMap.get(log.model_used) ?? {
      modelUsed: log.model_used,
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
      estimatedUsd: 0,
    };
    prev.requests += 1;
    prev.inputTokens += inTok;
    prev.outputTokens += outTok;
    prev.estimatedUsd = Number((prev.estimatedUsd + usd).toFixed(6));
    modelMap.set(log.model_used, prev);
  }

  const dto: MonthlyUsageSummaryDto = {
    monthLabel,
    periodStart,
    totalRequests: logs.length,
    totalInputTokens,
    totalOutputTokens,
    totalTokens: totalInputTokens + totalOutputTokens,
    estimatedUsd: Number(estimatedUsdSum.toFixed(6)),
    byModel: Array.from(modelMap.values()).sort((a, b) => b.estimatedUsd - a.estimatedUsd),
    recentLogs: logs.slice(0, 15),
    rateLimit: getUserAiQuotaStatus(user.id, now.getTime()),
    keyPool: getGeminiKeyPoolStatus(),
  };

  return c.json(dto);
});
