import {
  getAttemptWithContext,
  listAttemptResponses,
  updateAttemptRecord,
  upsertQuestionResponse,
} from "../repositories/gradingRepository.js";
import { gradeMcqQuestion } from "./mcqGrader.js";
import { gradeStructuredQuestion } from "./cambridgeGrader.js";
import { loadPaperQpContext } from "./qpContextService.js";
import { synthesizePaperDiagnostics, type PaperInsightSummary } from "./diagnosticSynthesizer.js";
import { autoClipLowScoringQuestions } from "./redemptionService.js";
import type { AttemptRecord, QuestionResponseRecord } from "../routes/attempts.js";
import type { PaperRecord, QuestionRecord } from "../routes/papers.js";

export type GradingStreamEvent =
  | {
      event: "start";
      data: {
        attemptId: string;
        paperCode: string;
        paperType: "mcq" | "structured";
        totalQuestions: number;
      };
    }
  | {
      event: "progress";
      data: {
        completed: number;
        total: number;
        questionId: string;
        questionNumber: string;
        earnedMarks: number;
        maxMarks: number;
        message: string;
      };
    }
  | {
      event: "complete";
      data: {
        attempt: AttemptRecord;
        responses: QuestionResponseRecord[];
        summary: PaperInsightSummary;
      };
    }
  | {
      event: "error";
      data: {
        code: string;
        message: string;
      };
    };

/**
 * Runs async tasks across an array with strict maximum concurrency.
 */
async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex++;
      const item = items[currentIndex]!;
      results[currentIndex] = await worker(item, currentIndex);
    }
  }

  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

/**
 * Orchestrates grading of an entire past paper attempt (MCQ or Structured)
 * with controlled concurrency (3 questions in parallel) and emits real-time progress events.
 */
export async function runAttemptGradingPipeline(params: {
  userId: string;
  attemptId: string;
  attempt: AttemptRecord;
  paper: PaperRecord;
  questions: QuestionRecord[];
  responses: QuestionResponseRecord[];
  onEvent?: (ev: GradingStreamEvent) => Promise<void> | void;
}): Promise<{
  attempt: AttemptRecord;
  responses: QuestionResponseRecord[];
  summary: PaperInsightSummary;
}> {
  const { userId, attemptId, attempt, paper, questions, responses, onEvent } = params;

  const submittedAt = attempt.submitted_at ?? new Date().toISOString();
  await updateAttemptRecord(userId, attemptId, {
    status: "grading",
    submitted_at: submittedAt,
  });

  if (onEvent) {
    await onEvent({
      event: "start",
      data: {
        attemptId,
        paperCode: paper.paper_code,
        paperType: paper.paper_type,
        totalQuestions: questions.length,
      },
    });
  }

  const existingByQuestion = new Map<string, QuestionResponseRecord>();
  const keysByPage = new Map<number, string[]>();
  for (const r of responses) {
    existingByQuestion.set(r.question_id, r);
    for (const key of r.answer_object_keys ?? []) {
      const m = key.match(/-(?:script|ink)?-?p(\d+)\//);
      if (m?.[1]) {
        const pNum = parseInt(m[1], 10);
        const arr = keysByPage.get(pNum) ?? [];
        if (!arr.includes(key)) arr.push(key);
        keysByPage.set(pNum, arr);
      }
    }
  }

  const claimedPages = new Set<number>();
  for (const q of questions) {
    for (const pNum of q.page_numbers ?? []) {
      claimedPages.add(pNum);
    }
  }

  let completedCount = 0;

  const qpContextLoader =
    paper.paper_type === "structured"
      ? await loadPaperQpContext({ userId, paper, questions })
      : null;

  // Concurrency 2 avoids triggering simultaneous 503 high-demand spikes on Gemini API keys
  const gradedResponses = await mapWithConcurrency(questions, 2, async (q, qIndex) => {
    const existing = existingByQuestion.get(q.id);
    const pageMatchedKeys: string[] = [];
    for (const pNum of q.page_numbers ?? []) {
      for (const k of keysByPage.get(pNum) ?? []) {
        if (!pageMatchedKeys.includes(k)) pageMatchedKeys.push(k);
      }
    }

    // Also include continuation/graph pages strictly between this question's start page
    // and the next question's start page if no other question explicitly claimed them.
    const qStart = q.page_numbers[0];
    const nextStart = questions[qIndex + 1]?.page_numbers[0];
    if (qStart && nextStart && nextStart > qStart + 1) {
      for (let p = qStart + 1; p < nextStart; p++) {
        if (!claimedPages.has(p)) {
          for (const k of keysByPage.get(p) ?? []) {
            if (!pageMatchedKeys.includes(k)) pageMatchedKeys.push(k);
          }
        }
      }
    }

    let graded;
    try {
      graded =
        paper.paper_type === "mcq"
          ? await gradeMcqQuestion({
              userId,
              question: q,
              response: existing,
            })
          : await gradeStructuredQuestion({
              userId,
              paperCode: paper.paper_code,
              question: q,
              response: existing,
              extraObjectKeys: pageMatchedKeys,
              paper,
              allQuestions: questions,
              qpContext: qpContextLoader?.getContextForQuestion(q) ?? null,
            });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Question grading failed";
      // Keep red_pen_marks empty & missing_keywords empty on API outages so we NEVER stamp
      // fake red X / "Missing:" labels over the student's drawn work.
      graded = {
        earned_marks: 0,
        mark_breakdown: {
          mark_items: [
            {
              code: q.ms_mark_codes[0] || "B1",
              earned: 0,
              max: Math.max(1, q.max_marks),
              status: "missed" as const,
              reason: `Automated grading unavailable (${msg}). Click Retry Grading to evaluate.`,
            },
          ],
          earned_marks: 0,
          matched_keywords: [],
          missing_keywords: [],
          gap_category: "none" as const,
          feedback_text: `Grading failed (${msg}). Please use Retry Grading / Appeal to mark this question.`,
          examiner_trap_note: null,
          red_pen_marks: [],
        },
        missing_keywords: [],
        gap_category: "none" as const,
        feedback_text: `Grading failed (${msg}). Please use Retry Grading / Appeal to mark this question.`,
        examiner_trap_note: null,
        model_used: "grading-error",
      };
    }

    const recordToSave: QuestionResponseRecord = {
      id: existing?.id ?? crypto.randomUUID(),
      attempt_id: attemptId,
      question_id: q.id,
      input_mode: existing?.input_mode ?? (paper.paper_type === "mcq" ? "mcq" : "typed"),
      answer_text: existing?.answer_text ?? null,
      answer_object_keys: existing?.answer_object_keys ?? [],
      time_spent_seconds: existing?.time_spent_seconds ?? 0,
      hints_used: existing?.hints_used ?? 0,
      is_flagged: existing?.is_flagged ?? false,
      earned_marks: graded.earned_marks,
      mark_breakdown: graded.mark_breakdown,
      missing_keywords: graded.missing_keywords,
      gap_category: graded.gap_category,
      feedback_text: graded.feedback_text,
      examiner_trap_note: graded.examiner_trap_note,
      model_used: graded.model_used,
      appeal_history: existing?.appeal_history ?? [],
      created_at: existing?.created_at ?? new Date().toISOString(),
    };

    const saved = await upsertQuestionResponse(recordToSave);

    completedCount += 1;
    if (onEvent) {
      await onEvent({
        event: "progress",
        data: {
          completed: completedCount,
          total: questions.length,
          questionId: q.id,
          questionNumber: q.question_number,
          earnedMarks: saved.earned_marks ?? 0,
          maxMarks: q.max_marks,
          message: `Grading Q${q.question_number}... (${completedCount}/${questions.length})`,
        },
      });
    }

    return saved;
  });

  // Synthesize attempt diagnostics & boundary summary
  const { summary } = await synthesizePaperDiagnostics({
    userId,
    paper,
    questions,
    responses: gradedResponses,
  });

  const insightPayload: Record<string, unknown> = {
    totalScore: summary.totalScore,
    maxScore: summary.maxScore,
    predictedGrade: summary.predictedGrade,
    nextGrade: summary.nextGrade,
    marksToNextGrade: summary.marksToNextGrade,
    boundarySummary: summary.boundarySummary,
    actionPlanBullets: summary.actionPlanBullets,
    gapCounts: summary.gapCounts,
    totalTimeSeconds: summary.totalTimeSeconds,
    budgetTimeSeconds: summary.budgetTimeSeconds,
  };

  const updatedAttempt = await updateAttemptRecord(userId, attemptId, {
    status: "graded",
    submitted_at: submittedAt,
    total_score: summary.totalScore,
    max_score: summary.maxScore,
    predicted_grade: summary.predictedGrade,
    paper_insight_summary: insightPayload,
  });

  const finalAttempt: AttemptRecord = updatedAttempt ?? {
    ...attempt,
    status: "graded",
    submitted_at: submittedAt,
    total_score: summary.totalScore,
    max_score: summary.maxScore,
    predicted_grade: summary.predictedGrade,
    paper_insight_summary: insightPayload,
  };

  // Phase 7 Auto-Clipping Engine: automatically enqueue every question scoring strictly < 70%
  try {
    await autoClipLowScoringQuestions({
      userId,
      questions,
      responses: gradedResponses,
    });
  } catch (err) {
    console.warn("Redemption auto-clipping failed:", err);
  }

  if (onEvent) {
    await onEvent({
      event: "complete",
      data: {
        attempt: finalAttempt,
        responses: gradedResponses,
        summary,
      },
    });
  }

  return {
    attempt: finalAttempt,
    responses: gradedResponses,
    summary,
  };
}

/**
 * Recalculates an attempt's total_score, predicted_grade, and boundarySummary
 * after a question response score changes (e.g., from an appeal).
 */
export async function recalculateAttemptTotals(params: {
  userId: string;
  attemptId: string;
}): Promise<{
  attempt: AttemptRecord;
  summary: PaperInsightSummary;
} | null> {
  const ctx = await getAttemptWithContext(params.userId, params.attemptId);
  if (!ctx) return null;

  const latestResponses = await listAttemptResponses(params.attemptId);
  const { summary } = await synthesizePaperDiagnostics({
    userId: params.userId,
    paper: ctx.paper,
    questions: ctx.questions,
    responses: latestResponses,
    skipAiPlan: true,
  });

  const prevBullets = Array.isArray(ctx.attempt.paper_insight_summary?.actionPlanBullets)
    ? (ctx.attempt.paper_insight_summary.actionPlanBullets as string[])
    : summary.actionPlanBullets;

  const mergedSummary: PaperInsightSummary = {
    ...summary,
    actionPlanBullets: prevBullets,
  };

  const insightPayload: Record<string, unknown> = {
    totalScore: mergedSummary.totalScore,
    maxScore: mergedSummary.maxScore,
    predictedGrade: mergedSummary.predictedGrade,
    nextGrade: mergedSummary.nextGrade,
    marksToNextGrade: mergedSummary.marksToNextGrade,
    boundarySummary: mergedSummary.boundarySummary,
    actionPlanBullets: mergedSummary.actionPlanBullets,
    gapCounts: mergedSummary.gapCounts,
    totalTimeSeconds: mergedSummary.totalTimeSeconds,
    budgetTimeSeconds: mergedSummary.budgetTimeSeconds,
  };

  const updated = await updateAttemptRecord(params.userId, params.attemptId, {
    total_score: mergedSummary.totalScore,
    max_score: mergedSummary.maxScore,
    predicted_grade: mergedSummary.predictedGrade,
    paper_insight_summary: insightPayload,
  });

  return {
    attempt: updated ?? {
      ...ctx.attempt,
      total_score: mergedSummary.totalScore,
      max_score: mergedSummary.maxScore,
      predicted_grade: mergedSummary.predictedGrade,
      paper_insight_summary: insightPayload,
    },
    summary: mergedSummary,
  };
}
