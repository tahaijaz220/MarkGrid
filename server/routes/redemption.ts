import { Hono } from "hono";
import { z } from "zod";
import { authMiddleware, getAuthenticatedUser, type AuthContext } from "../middleware/auth.js";
import { aiRateLimitMiddleware } from "../middleware/aiRateLimit.js";
import { formatErrorEnvelope } from "../lib/errors.js";
import {
  deleteRedemptionQueueItem,
  getOwnedQuestionForRedemption,
  getRedemptionEntryById,
  listUserRedemptionEntries,
  upsertRedemptionQueueItem,
} from "../repositories/redemptionRepository.js";
import {
  buildRedemptionQueueList,
  gradeAndAdvanceRedemptionRetry,
  toRedemptionPracticeDto,
} from "../services/redemptionService.js";

export const redemptionRoutes = new Hono<AuthContext>();

redemptionRoutes.use("*", authMiddleware);
redemptionRoutes.use("/:id/retry", aiRateLimitMiddleware);

const EnqueueSchema = z.object({
  questionId: z.string().min(1, "questionId is required"),
  responseId: z.string().optional(),
});

const RetrySubmissionSchema = z
  .object({
    inputMode: z.enum(["canvas", "photo", "typed", "mcq"]),
    answerText: z.string().max(15000).optional(),
    answerObjectKeys: z.array(z.string().min(1)).max(12).optional(),
    timeSpentSeconds: z.number().int().nonnegative().max(7200).optional(),
  })
  .refine(
    (data) =>
      Boolean(data.answerText && data.answerText.trim().length > 0) ||
      Boolean(data.answerObjectKeys && data.answerObjectKeys.length > 0),
    { message: "Please provide an answer (handwritten canvas, photo, typed work, or MCQ option)." },
  );

/**
 * GET /api/redemption
 * Lists user's spaced-repetition Redemption Queue items (blank practice metadata only).
 */
redemptionRoutes.get("/", async (c) => {
  const user = getAuthenticatedUser(c);
  const entries = await listUserRedemptionEntries(user.id);
  return c.json(buildRedemptionQueueList(entries));
});

/**
 * POST /api/redemption/enqueue
 * Manually adds any question (even 100% ones that felt shaky or slow) to Box 1, due immediately.
 */
redemptionRoutes.post("/enqueue", async (c) => {
  const user = getAuthenticatedUser(c);
  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = EnqueueSchema.safeParse(rawBody);

  if (!parsed.success) {
    return c.json(
      formatErrorEnvelope(
        "VALIDATION_ERROR",
        "Invalid enqueue request",
        parsed.error.flatten(),
      ),
      400,
    );
  }

  const owned = await getOwnedQuestionForRedemption(
    user.id,
    parsed.data.questionId,
    parsed.data.responseId,
  );

  if (!owned) {
    return c.json(
      formatErrorEnvelope("NOT_FOUND", "Question not found or access denied"),
      404,
    );
  }

  // Enforce ownership on responseId if omitted/mismatched; upsert at Box 1 due immediately for manual practice
  const queueItem = await upsertRedemptionQueueItem({
    userId: user.id,
    questionId: owned.question.id,
    lastAttemptResponseId: owned.lastResponse?.id ?? null,
    boxLevel: 1,
    nextReviewAt: new Date().toISOString(),
    mastered: false,
  });

  const dto = toRedemptionPracticeDto({
    queueItem,
    question: owned.question,
    paper: owned.paper,
    lastResponse: owned.lastResponse,
  });

  return c.json({ item: dto }, 201);
});

/**
 * POST /api/redemption/:id/retry
 * Grades a single blank retry attempt against official Cambridge MS and advances/resets Leitner box.
 */
redemptionRoutes.post("/:id/retry", async (c) => {
  const user = getAuthenticatedUser(c);
  const queueId = c.req.param("id");
  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = RetrySubmissionSchema.safeParse(rawBody);

  if (!parsed.success) {
    return c.json(
      formatErrorEnvelope(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid retry submission",
        parsed.error.flatten(),
      ),
      400,
    );
  }

  const entry = await getRedemptionEntryById(user.id, queueId);
  if (!entry) {
    return c.json(
      formatErrorEnvelope("NOT_FOUND", "Redemption queue item not found"),
      404,
    );
  }

  // Enforce strict user prefix ownership and path-traversal safety on any submitted R2 answerObjectKeys
  const submittedKeys = parsed.data.answerObjectKeys ?? [];
  for (const key of submittedKeys) {
    if (!key.startsWith(`${user.id}/`) || key.includes("..")) {
      return c.json(
        formatErrorEnvelope("FORBIDDEN", "Access denied to submitted answer asset"),
        403,
      );
    }
  }

  const result = await gradeAndAdvanceRedemptionRetry({
    userId: user.id,
    entry,
    submission: parsed.data,
  });

  return c.json(result);
});

/**
 * DELETE /api/redemption/:id
 * Removes an item owned by the user from Redemption Queue.
 */
redemptionRoutes.delete("/:id", async (c) => {
  const user = getAuthenticatedUser(c);
  const queueId = c.req.param("id");
  const deleted = await deleteRedemptionQueueItem(user.id, queueId);
  if (!deleted) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "Redemption queue item not found"), 404);
  }
  return c.json({ deleted: true });
});
