import { Hono } from "hono";
import { z } from "zod";
import { authMiddleware, getAuthenticatedUser, type AuthContext } from "../middleware/auth.js";
import { aiRateLimitMiddleware } from "../middleware/aiRateLimit.js";
import { formatErrorEnvelope } from "../lib/errors.js";
import {
  getResponseWithContext,
  upsertQuestionResponse,
} from "../repositories/gradingRepository.js";
import { appealQuestionResponse, type AppealHistoryEntry } from "../services/cambridgeGrader.js";
import { recalculateAttemptTotals } from "../services/gradingPipeline.js";
import type { QuestionResponseRecord } from "./attempts.js";

export const responseRoutes = new Hono<AuthContext>();

responseRoutes.use("*", authMiddleware);
responseRoutes.use("/:id/appeal", aiRateLimitMiddleware);

const AppealRequestSchema = z.object({
  disputeNote: z
    .string()
    .trim()
    .min(3, "Please provide at least 3 characters explaining your appeal.")
    .max(2000, "Dispute note must be 2000 characters or fewer."),
});

/**
 * POST /api/responses/:id/appeal
 * Re-evaluates a graded question response using GEMINI_MODEL_APPEAL (gemini-3.5-flash),
 * appends to appeal_history, and recalculates parent attempt totals and predicted grade.
 */
responseRoutes.post("/:id/appeal", async (c) => {
  const user = getAuthenticatedUser(c);
  const responseId = c.req.param("id");
  const rawBody = await c.req.json().catch(() => ({}));
  const parseResult = AppealRequestSchema.safeParse(rawBody);

  if (!parseResult.success) {
    return c.json(
      formatErrorEnvelope(
        "VALIDATION_ERROR",
        "Invalid appeal payload",
        parseResult.error.flatten(),
      ),
      400,
    );
  }

  const ctx = await getResponseWithContext(user.id, responseId);
  if (!ctx) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "Question response not found"), 404);
  }

  const { response, paper, question } = ctx;

  if (response.earned_marks === null || response.earned_marks === undefined) {
    return c.json(
      formatErrorEnvelope(
        "NOT_GRADED",
        "Question response must be graded before submitting an appeal.",
      ),
      400,
    );
  }

  const { result, appealEntry } = await appealQuestionResponse({
    userId: user.id,
    paperCode: paper.paper_code,
    question,
    response,
    disputeNote: parseResult.data.disputeNote,
    paper,
    allQuestions: ctx.allQuestions,
  });

  const existingHistory = Array.isArray(response.appeal_history)
    ? (response.appeal_history as AppealHistoryEntry[])
    : [];

  const updatedResponseRecord: QuestionResponseRecord = {
    ...response,
    earned_marks: result.earned_marks,
    mark_breakdown: result.mark_breakdown,
    missing_keywords: result.missing_keywords,
    gap_category: result.gap_category,
    feedback_text: result.feedback_text,
    examiner_trap_note: result.examiner_trap_note,
    model_used: result.model_used,
    appeal_history: [...existingHistory, appealEntry],
  };

  const savedResponse = await upsertQuestionResponse(updatedResponseRecord);
  const recalculated = await recalculateAttemptTotals({
    userId: user.id,
    attemptId: response.attempt_id,
  });

  return c.json({
    response: savedResponse,
    appeal: appealEntry,
    attempt: recalculated?.attempt ?? ctx.attempt,
    summary: recalculated?.summary ?? null,
  });
});
