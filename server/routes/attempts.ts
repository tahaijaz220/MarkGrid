import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { authMiddleware, getAuthenticatedUser, type AuthContext } from "../middleware/auth.js";
import { aiRateLimitMiddleware } from "../middleware/aiRateLimit.js";
import { formatErrorEnvelope } from "../lib/errors.js";
import { listPaperQuestions, listUserPapers } from "./papers.js";
import { getGeminiClient } from "../lib/geminiClient.js";
import { getGeminiModelLite } from "../config/models.js";
import {
  getAttemptWithContext,
  listAttemptResponses,
  listUserAttempts,
  saveAttemptResponses,
  saveUserAttempts,
  updateAttemptRecord,
} from "../repositories/gradingRepository.js";
import { runAttemptGradingPipeline } from "../services/gradingPipeline.js";
import { logGeminiUsage } from "../services/usageLogger.js";

export interface AttemptRecord {
  id: string;
  user_id: string;
  paper_id: string;
  status: "in_progress" | "grading" | "graded";
  started_at: string;
  submitted_at?: string | null;
  total_score?: number | null;
  max_score: number;
  predicted_grade?: string | null;
  paper_insight_summary?: Record<string, unknown> | null;
  created_at: string;
}

export interface QuestionResponseRecord {
  id: string;
  attempt_id: string;
  question_id: string;
  input_mode: "canvas" | "photo" | "typed" | "mcq";
  answer_text?: string | null;
  answer_object_keys: string[];
  time_spent_seconds: number;
  hints_used: number;
  is_flagged?: boolean;
  earned_marks?: number | null;
  mark_breakdown?: Record<string, unknown> | null;
  missing_keywords: string[];
  gap_category: "none" | "conceptual" | "missing_keyword" | "arithmetic_algebra" | "skipped_working" | "unit_sigfig" | "misread_question";
  feedback_text?: string | null;
  examiner_trap_note?: string | null;
  model_used?: string | null;
  appeal_history: unknown[];
  created_at: string;
}

// Dev in-memory stores for attempts and responses
export const devAttemptsStore = new Map<string, AttemptRecord[]>();
export const devResponsesStore = new Map<string, QuestionResponseRecord[]>();

export const attemptRoutes = new Hono<AuthContext>();

attemptRoutes.use("*", authMiddleware);
attemptRoutes.use("/:id/hint", aiRateLimitMiddleware);
attemptRoutes.use("/:id/grade", aiRateLimitMiddleware);

const StartAttemptSchema = z.object({
  paperId: z.string().min(1, "paperId is required"),
  resumeExisting: z.boolean().default(true),
});

const SaveResponseSchema = z.object({
  questionId: z.string().min(1, "questionId is required"),
  inputMode: z.enum(["canvas", "photo", "typed", "mcq"]),
  answerText: z.string().optional(),
  answerObjectKeys: z.array(z.string()).optional(),
  timeSpentSeconds: z.number().int().nonnegative().optional(),
  incrementTimeSeconds: z.number().int().nonnegative().optional(),
  isFlagged: z.boolean().optional(),
});

const HintSchema = z.object({
  questionId: z.string().min(1, "questionId is required"),
  studentWorking: z.string().optional(),
});

/**
 * GET /api/attempts
 * Lists attempts for authenticated user (filterable by paperId and status).
 */
attemptRoutes.get("/", async (c) => {
  const user = getAuthenticatedUser(c);
  const paperId = c.req.query("paperId");
  const statusParam = c.req.query("status");
  const status =
    statusParam === "in_progress" || statusParam === "grading" || statusParam === "graded"
      ? statusParam
      : undefined;

  const attempts = await listUserAttempts(user.id, { paperId, status });
  return c.json({ attempts });
});

/**
 * POST /api/attempts/start
 * Starts a new past paper solving attempt or resumes an in-progress one.
 */
attemptRoutes.post("/start", async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await c.req.json().catch(() => ({}));
  const parseResult = StartAttemptSchema.safeParse(body);

  if (!parseResult.success) {
    return c.json(
      formatErrorEnvelope("VALIDATION_ERROR", "Invalid start attempt payload", parseResult.error.flatten()),
      400,
    );
  }

  const { paperId, resumeExisting } = parseResult.data;

  const userPapers = await listUserPapers(user.id);
  const paper = userPapers.find((p) => p.id === paperId);
  if (!paper) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "Paper not found"), 404);
  }

  const questions = (await listPaperQuestions(user.id, paperId))
    .slice()
    .sort((a, b) => a.order_index - b.order_index);

  // Look for existing active attempt if resumeExisting is true
  const userAttempts = await listUserAttempts(user.id);
  let attempt: AttemptRecord | undefined;

  if (resumeExisting) {
    attempt = userAttempts.find((a) => a.paper_id === paperId && a.status === "in_progress");
  }

  if (!attempt) {
    const newAttempt: AttemptRecord = {
      id: crypto.randomUUID(),
      user_id: user.id,
      paper_id: paperId,
      status: "in_progress",
      started_at: new Date().toISOString(),
      max_score: paper.total_marks,
      created_at: new Date().toISOString(),
    };

    await saveUserAttempts(user.id, [newAttempt, ...userAttempts]);
    attempt = newAttempt;
  }

  // Fetch all existing responses for this attempt
  const responses = await listAttemptResponses(attempt.id, user.id);

  return c.json({
    attempt,
    paper,
    questions,
    responses,
  });
});

/**
 * GET /api/attempts/:id
 * Retrieves attempt details, paper, questions, and student responses.
 */
attemptRoutes.get("/:id", async (c) => {
  const user = getAuthenticatedUser(c);
  const attemptId = c.req.param("id");

  const userAttempts = await listUserAttempts(user.id);
  const attempt = userAttempts.find((a) => a.id === attemptId);

  if (!attempt) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "Attempt not found"), 404);
  }

  const userPapers = await listUserPapers(user.id);
  const paper = userPapers.find((p) => p.id === attempt.paper_id);
  const questions = (await listPaperQuestions(user.id, attempt.paper_id))
    .slice()
    .sort((a, b) => a.order_index - b.order_index);
  const responses = await listAttemptResponses(attemptId, user.id);

  return c.json({
    attempt,
    paper,
    questions,
    responses,
  });
});

/**
 * POST /api/attempts/:id/response
 * Upserts a response for a specific question (auto-save).
 */
attemptRoutes.post("/:id/response", async (c) => {
  const user = getAuthenticatedUser(c);
  const attemptId = c.req.param("id");
  const body = await c.req.json().catch(() => ({}));
  const parseResult = SaveResponseSchema.safeParse(body);

  if (!parseResult.success) {
    return c.json(
      formatErrorEnvelope("VALIDATION_ERROR", "Invalid response payload", parseResult.error.flatten()),
      400,
    );
  }

  const { questionId, inputMode, answerText, answerObjectKeys, timeSpentSeconds, incrementTimeSeconds, isFlagged } =
    parseResult.data;

  // Enforce strict R2 ownership on answerObjectKeys
  if (answerObjectKeys) {
    const userPrefix = `${user.id}/`;
    for (const key of answerObjectKeys) {
      if (!key.startsWith(userPrefix) || key.includes("..")) {
        return c.json(
          formatErrorEnvelope("FORBIDDEN", "Cross-user answerObjectKey is prohibited", {
            deniedKey: key,
          }),
          403,
        );
      }
    }
  }

  // Verify attempt ownership
  const userAttempts = await listUserAttempts(user.id);
  const attempt = userAttempts.find((a) => a.id === attemptId);

  if (!attempt) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "Attempt not found"), 404);
  }

  const attemptResponses = (await listAttemptResponses(attemptId, user.id)).slice();
  const existing = attemptResponses.find((r) => r.question_id === questionId);

  let newTime = existing?.time_spent_seconds || 0;
  if (timeSpentSeconds !== undefined) {
    newTime = timeSpentSeconds;
  } else if (incrementTimeSeconds !== undefined) {
    newTime += incrementTimeSeconds;
  }

  const updatedRecord: QuestionResponseRecord = {
    id: existing?.id || crypto.randomUUID(),
    attempt_id: attemptId,
    question_id: questionId,
    input_mode: inputMode,
    answer_text: answerText !== undefined ? answerText : existing?.answer_text,
    answer_object_keys: answerObjectKeys !== undefined ? answerObjectKeys : existing?.answer_object_keys || [],
    time_spent_seconds: newTime,
    hints_used: existing?.hints_used || 0,
    is_flagged: isFlagged !== undefined ? isFlagged : existing?.is_flagged || false,
    earned_marks: existing?.earned_marks,
    mark_breakdown: existing?.mark_breakdown,
    missing_keywords: existing?.missing_keywords || [],
    gap_category: existing?.gap_category || "none",
    feedback_text: existing?.feedback_text,
    examiner_trap_note: existing?.examiner_trap_note,
    model_used: existing?.model_used,
    appeal_history: existing?.appeal_history || [],
    created_at: existing?.created_at || new Date().toISOString(),
  };

  if (existing) {
    const idx = attemptResponses.indexOf(existing);
    attemptResponses[idx] = updatedRecord;
  } else {
    attemptResponses.push(updatedRecord);
  }
  await saveAttemptResponses(user.id, attemptId, attemptResponses);

  return c.json({ response: updatedRecord });
});

/**
 * POST /api/attempts/:id/hint
 * Generates ONE Socratic hint for a question without revealing the answer.
 * Increments `hints_used` count.
 */
attemptRoutes.post("/:id/hint", async (c) => {
  const user = getAuthenticatedUser(c);
  const attemptId = c.req.param("id");
  const body = await c.req.json().catch(() => ({}));
  const parseResult = HintSchema.safeParse(body);

  if (!parseResult.success) {
    return c.json(
      formatErrorEnvelope("VALIDATION_ERROR", "Invalid hint payload", parseResult.error.flatten()),
      400,
    );
  }

  const { questionId, studentWorking } = parseResult.data;
  // Verify attempt ownership
  const userAttempts = await listUserAttempts(user.id);
  const attempt = userAttempts.find((a) => a.id === attemptId);

  if (!attempt) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "Attempt not found"), 404);
  }

  // Find question details (scoped to attempt's paper to prevent IDOR)
  const qList = await listPaperQuestions(user.id, attempt.paper_id);
  const question = qList.find((it) => it.id === questionId);

  if (!question) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "Question not found"), 404);
  }

  // Update hints_used on response
  const attemptResponses = (await listAttemptResponses(attemptId, user.id)).slice();
  const existingIdx = attemptResponses.findIndex((r) => r.question_id === questionId);
  const existing = existingIdx >= 0 ? attemptResponses[existingIdx] : undefined;
  const hintsUsed = (existing?.hints_used || 0) + 1;

  const updatedResponse: QuestionResponseRecord = existing
    ? { ...existing, hints_used: hintsUsed }
    : {
        id: crypto.randomUUID(),
        attempt_id: attemptId,
        question_id: questionId,
        input_mode: "typed",
        answer_object_keys: [],
        time_spent_seconds: 0,
        hints_used: hintsUsed,
        missing_keywords: [],
        gap_category: "none",
        appeal_history: [],
        created_at: new Date().toISOString(),
      };

  if (existingIdx >= 0) {
    attemptResponses[existingIdx] = updatedResponse;
  } else {
    attemptResponses.push(updatedResponse);
  }

  await saveAttemptResponses(user.id, attemptId, attemptResponses);

  // Generate Socratic Hint using GEMINI_MODEL_LITE or smart fallback
  let hint = "";
  const gemini = getGeminiClient();

  if (gemini) {
    try {
      const model = getGeminiModelLite();
      const prompt = `You are a Senior Cambridge International Examiner and Physics/Maths/CS Teacher.
A student is currently stuck on Cambridge past paper Question ${question.question_number} (${question.topic_tag}).

Official Mark Scheme Criteria:
${question.ms_text}

Key Mark Codes:
${question.ms_mark_codes.join(", ")}

Examiner Commentary (if available):
${question.er_commentary || "None"}

Student's Current Working/Thought Process:
${studentWorking ? studentWorking.slice(0, 1000) : "Student has not entered working yet."}

CRITICAL RULES:
1. Provide exactly ONE concise, directional Socratic hint (max 2-3 sentences).
2. NEVER reveal the final numerical answer, final algebraic form, or quote the exact mark scheme sentence.
3. Ask a guiding question or point to the underlying physical principle/formula they should consider next.`;

      const response = await gemini.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text: prompt }] }],
      });

      await logGeminiUsage({
        userId: user.id,
        endpoint: "POST /api/attempts/:id/hint",
        modelUsed: model,
        usageMetadata: response.usageMetadata,
      });

      hint = response.text?.trim() || "";
    } catch {
      // Fall through to fallback
    }
  }

  if (!hint) {
    // High-quality contextual fallback
    const keyHint = question.ms_keywords.length > 0 ? question.ms_keywords[0] : "";
    hint = `Consider the core principle of ${question.topic_tag || "this question"}. What fundamental relationship connects the variables you are given to the quantity you need to find? Check your units and initial conditions carefully.${keyHint ? ` Keep the concept of "${keyHint}" in mind.` : ""}`;
  }

  return c.json({
    hint,
    hintsUsed,
  });
});

/**
 * POST /api/attempts/:id/submit
 * Submits the paper attempt and moves status to "grading".
 */
attemptRoutes.post("/:id/submit", async (c) => {
  const user = getAuthenticatedUser(c);
  const attemptId = c.req.param("id");

  const updated = await updateAttemptRecord(user.id, attemptId, {
    status: "grading",
    submitted_at: new Date().toISOString(),
  });

  if (!updated) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "Attempt not found"), 404);
  }

  return c.json({
    success: true,
    attemptId,
    status: "grading",
  });
});

/**
 * POST /api/attempts/:id/grade
 * Grades the submitted attempt (deterministic MCQ or multimodal Gemini Structured)
 * with controlled concurrency of 3 and streams progress events via SSE.
 */
attemptRoutes.post("/:id/grade", async (c) => {
  const user = getAuthenticatedUser(c);
  const attemptId = c.req.param("id");

  const ctx = await getAttemptWithContext(user.id, attemptId);
  if (!ctx) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "Attempt not found"), 404);
  }

  // Preflight R2 key ownership check before opening SSE stream so 403 returns proper HTTP JSON
  const userPrefix = `${user.id}/`;
  for (const r of ctx.responses) {
    for (const key of r.answer_object_keys ?? []) {
      if (!key.startsWith(userPrefix) || key.includes("..")) {
        return c.json(
          formatErrorEnvelope("FORBIDDEN", "Cross-user objectKey access is prohibited", {
            deniedKey: key,
          }),
          403,
        );
      }
    }
  }

  return streamSSE(
    c,
    async (stream) => {
      try {
        await runAttemptGradingPipeline({
          userId: user.id,
          attemptId,
          attempt: ctx.attempt,
          paper: ctx.paper,
          questions: ctx.questions,
          responses: ctx.responses,
          onEvent: async (ev) => {
            await stream.writeSSE({
              event: ev.event,
              data: JSON.stringify(ev.data),
            });
          },
        });
      } catch (err) {
        await updateAttemptRecord(user.id, attemptId, {
          status: ctx.attempt.status === "graded" ? "graded" : "in_progress",
        }).catch(() => {});
        const message = err instanceof Error ? err.message : "Grading failed unexpectedly";
        await stream.writeSSE({
          event: "error",
          data: JSON.stringify({
            error: {
              code: "GRADING_ERROR",
              message,
            },
          }),
        });
      }
    },
    async (err, stream) => {
      await stream.writeSSE({
        event: "error",
        data: JSON.stringify({
          error: {
            code: "SSE_STREAM_ERROR",
            message: err.message,
          },
        }),
      });
    },
  );
});
