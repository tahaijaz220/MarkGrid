import {
  upsertRedemptionQueueItem,
  updateRedemptionQueueItem,
  type RedemptionEntryContext,
  type RedemptionQueueRecord,
} from "../repositories/redemptionRepository.js";
import { GAP_CATEGORY_LABELS, type GapCategory } from "./analyticsService.js";
import { gradeMcqQuestion } from "./mcqGrader.js";
import { gradeStructuredQuestion, type MarkBreakdown } from "./cambridgeGrader.js";
import type { QuestionRecord } from "../routes/papers.js";
import type { QuestionResponseRecord } from "../routes/attempts.js";

export const AUTO_CLIP_THRESHOLD = 0.7;
export const ADVANCE_THRESHOLD = 0.85;
export const MASTERED_BOX_LEVEL = 4;
export const MASTERED_INTERVAL_DAYS = 365;

export const LEITNER_INTERVAL_DAYS: Record<1 | 2 | 3, number> = {
  1: 2,
  2: 5,
  3: 12,
};

/**
 * Public Blank-Practice item DTO.
 * Deliberately excludes prior answer text, R2 script images, old feedback, and MS text
 * so Redemption Practice Mode presents every question completely blank.
 */
export interface RedemptionPracticeItemDto {
  id: string;
  questionId: string;
  paperId: string;
  paperCode: string;
  paperType: "mcq" | "structured";
  subjectCode: string;
  subjectName: string;
  questionNumber: string;
  topicTag: string;
  maxMarks: number;
  pageNumbers: number[];
  qpObjectKey: string;
  boxLevel: number;
  nextReviewAt: string;
  isDue: boolean;
  mastered: boolean;
  lastScorePct: number | null;
  lastGapCategory: GapCategory;
  createdAt: string;
}

export interface RedemptionQueueListDto {
  items: RedemptionPracticeItemDto[];
  summary: {
    dueCount: number;
    activeCount: number;
    masteredCount: number;
  };
}

export interface RetryProgressionResult {
  boxLevel: number;
  mastered: boolean;
  intervalDays: number;
  nextReviewAt: string;
  scorePct: number;
  outcome: "fixed" | "repeated" | "improved";
  comparisonSummary: string;
}

export interface RedemptionRetryResultDto {
  queueItem: RedemptionPracticeItemDto;
  progression: RetryProgressionResult;
  retryGrade: {
    earnedMarks: number;
    maxMarks: number;
    scorePct: number;
    gapCategory: GapCategory;
    markBreakdown: MarkBreakdown;
    missingKeywords: string[];
    feedbackText: string;
    examinerTrapNote: string | null;
    modelUsed: string;
  };
  officialMarkScheme: {
    msText: string;
    msMarkCodes: string[];
    msKeywords: string[];
    mcqCorrectOption: string | null;
  };
  previousContext: {
    previousEarnedMarks: number | null;
    previousScorePct: number | null;
    previousGapCategory: GapCategory;
    previousAnswerText: string | null;
    previousFeedbackText: string | null;
  };
}

export function computeNextReviewIso(intervalDays: number, now = new Date()): string {
  const nextMs = now.getTime() + intervalDays * 24 * 60 * 60 * 1000;
  return new Date(nextMs).toISOString();
}

export function getIntervalDaysForBox(boxLevel: number): number {
  if (boxLevel >= MASTERED_BOX_LEVEL) return MASTERED_INTERVAL_DAYS;
  if (boxLevel <= 1) return LEITNER_INTERVAL_DAYS[1];
  if (boxLevel === 2) return LEITNER_INTERVAL_DAYS[2];
  return LEITNER_INTERVAL_DAYS[3];
}

/**
 * Automatically clips every question scoring strictly below 70% into Box 1 (2 days)
 * of the spaced-repetition Redemption Queue after paper grading completes.
 */
export async function autoClipLowScoringQuestions(params: {
  userId: string;
  questions: QuestionRecord[];
  responses: QuestionResponseRecord[];
  now?: Date;
}): Promise<RedemptionQueueRecord[]> {
  const now = params.now ?? new Date();
  const responseByQuestion = new Map<string, QuestionResponseRecord>(
    params.responses.map((r) => [r.question_id, r]),
  );

  const clipped: RedemptionQueueRecord[] = [];
  const nextReviewAt = computeNextReviewIso(LEITNER_INTERVAL_DAYS[1], now);

  for (const q of params.questions) {
    if (q.max_marks <= 0) continue;
    const response = responseByQuestion.get(q.id);
    // Do not auto-clip questions whose grading failed due to temporary AI API outage
    if (response?.model_used === "grading-error") continue;
    const earned = Math.max(0, Math.min(q.max_marks, response?.earned_marks ?? 0));
    const ratio = earned / q.max_marks;

    if (ratio < AUTO_CLIP_THRESHOLD) {
      const item = await upsertRedemptionQueueItem({
        userId: params.userId,
        questionId: q.id,
        lastAttemptResponseId: response?.id ?? null,
        boxLevel: 1,
        nextReviewAt,
        mastered: false,
      });
      clipped.push(item);
    }
  }

  return clipped;
}

/**
 * Computes Leitner Box advancement (>=85%), hold (70% to <85%), or reset (<70%)
 * and builds the side-by-side gap comparison summary.
 */
export function evaluateRetryProgression(params: {
  currentBox: number;
  previousGap: GapCategory;
  maxMarks: number;
  earnedMarks: number;
  newGap: GapCategory;
  now?: Date;
}): RetryProgressionResult {
  const now = params.now ?? new Date();
  const safeMax = Math.max(1, params.maxMarks);
  const safeEarned = Math.max(0, Math.min(safeMax, params.earnedMarks));
  const ratio = safeEarned / safeMax;
  const scorePct = Math.round(ratio * 1000) / 10;

  let nextBox: number;
  let mastered = false;
  let outcome: "fixed" | "repeated" | "improved";

  if (ratio >= ADVANCE_THRESHOLD) {
    nextBox = Math.min(MASTERED_BOX_LEVEL, Math.max(1, params.currentBox) + 1);
    mastered = nextBox >= MASTERED_BOX_LEVEL;
    outcome = "fixed";
  } else if (ratio < AUTO_CLIP_THRESHOLD) {
    nextBox = 1;
    mastered = false;
    outcome = "repeated";
  } else {
    nextBox = Math.min(3, Math.max(1, params.currentBox));
    mastered = false;
    outcome = "improved";
  }

  const intervalDays = getIntervalDaysForBox(nextBox);
  const nextReviewAt = computeNextReviewIso(intervalDays, now);

  const prevGapLabel =
    params.previousGap === "none"
      ? "speed or confidence"
      : (GAP_CATEGORY_LABELS[params.previousGap] ?? params.previousGap);
  const newGapLabel = GAP_CATEGORY_LABELS[params.newGap] ?? params.newGap;

  let comparisonSummary: string;
  if (outcome === "fixed") {
    comparisonSummary = `Last time you missed ${prevGapLabel} -> This time you fixed it (${scorePct}%).`;
  } else if (outcome === "repeated") {
    if (params.previousGap !== "none" && params.newGap === params.previousGap) {
      comparisonSummary = `Last time you missed ${prevGapLabel} -> This time you repeated it (${scorePct}%).`;
    } else if (params.newGap === "none") {
      comparisonSummary = `Last time you missed ${prevGapLabel} -> This time you scored ${scorePct}% and reset to Box 1.`;
    } else {
      comparisonSummary = `Last time you missed ${prevGapLabel} -> This time you hit ${newGapLabel} (${scorePct}%).`;
    }
  } else {
    comparisonSummary = `Last time you missed ${prevGapLabel} -> This time you improved to ${scorePct}% (${nextBox === 1 ? "Box 1" : `Box ${nextBox}`}).`;
  }

  return {
    boxLevel: nextBox,
    mastered,
    intervalDays,
    nextReviewAt,
    scorePct,
    outcome,
    comparisonSummary,
  };
}

/**
 * Maps an enriched DB/dev entry into a clean spoiler-free RedemptionPracticeItemDto.
 */
export function toRedemptionPracticeDto(
  entry: RedemptionEntryContext,
  now = new Date(),
): RedemptionPracticeItemDto {
  const { queueItem, question, paper, subject, lastResponse } = entry;
  const codePrefix = paper.paper_code.split("/")[0]?.trim() || paper.subject_id;
  const subjectCode = subject?.code ?? codePrefix;
  const subjectName = subject?.name ?? codePrefix;

  const lastEarned = lastResponse?.earned_marks;
  const lastScorePct =
    typeof lastEarned === "number" && question.max_marks > 0
      ? Math.round((Math.max(0, Math.min(question.max_marks, lastEarned)) / question.max_marks) * 1000) /
        10
      : null;

  const isDue =
    !queueItem.mastered && new Date(queueItem.next_review_at).getTime() <= now.getTime();

  return {
    id: queueItem.id,
    questionId: question.id,
    paperId: paper.id,
    paperCode: paper.paper_code,
    paperType: paper.paper_type,
    subjectCode,
    subjectName,
    questionNumber: question.question_number,
    topicTag: question.topic_tag,
    maxMarks: question.max_marks,
    pageNumbers: question.page_numbers,
    qpObjectKey: paper.qp_object_key,
    boxLevel: queueItem.box_level,
    nextReviewAt: queueItem.next_review_at,
    isDue,
    mastered: queueItem.mastered,
    lastScorePct,
    lastGapCategory: lastResponse?.gap_category ?? "none",
    createdAt: queueItem.created_at,
  };
}

export function buildRedemptionQueueList(
  entries: RedemptionEntryContext[],
  now = new Date(),
): RedemptionQueueListDto {
  const items = entries.map((e) => toRedemptionPracticeDto(e, now));
  const dueCount = items.filter((i) => i.isDue).length;
  const activeCount = items.filter((i) => !i.mastered).length;
  const masteredCount = items.filter((i) => i.mastered).length;

  return {
    items,
    summary: { dueCount, activeCount, masteredCount },
  };
}

/**
 * Grades a single blank Redemption Retry submission via the Cambridge grading engine
 * and updates Leitner box_level & next_review_at without altering past exam attempt scores.
 */
export async function gradeAndAdvanceRedemptionRetry(params: {
  userId: string;
  entry: RedemptionEntryContext;
  submission: {
    inputMode: "canvas" | "photo" | "typed" | "mcq";
    answerText?: string;
    answerObjectKeys?: string[];
    timeSpentSeconds?: number;
  };
  now?: Date;
}): Promise<RedemptionRetryResultDto> {
  const now = params.now ?? new Date();
  const { queueItem, question, paper, lastResponse } = params.entry;

  // Build synthetic clean response containing ONLY the new blank retry work
  const syntheticRetryResponse: QuestionResponseRecord = {
    id: crypto.randomUUID(),
    attempt_id: `redemption-${queueItem.id}`,
    question_id: question.id,
    input_mode: params.submission.inputMode,
    answer_text: params.submission.answerText ?? null,
    answer_object_keys: params.submission.answerObjectKeys ?? [],
    time_spent_seconds: params.submission.timeSpentSeconds ?? 0,
    hints_used: 0,
    is_flagged: false,
    missing_keywords: [],
    gap_category: "none",
    appeal_history: [],
    created_at: now.toISOString(),
  };

  const graded =
    paper.paper_type === "mcq"
      ? await gradeMcqQuestion({
          userId: params.userId,
          question,
          response: syntheticRetryResponse,
        })
      : await gradeStructuredQuestion({
          userId: params.userId,
          paperCode: paper.paper_code,
          question,
          response: syntheticRetryResponse,
          extraObjectKeys: params.submission.answerObjectKeys,
          paper,
        });

  const previousGap: GapCategory = lastResponse?.gap_category ?? "none";

  const progression = evaluateRetryProgression({
    currentBox: queueItem.box_level,
    previousGap,
    maxMarks: question.max_marks,
    earnedMarks: graded.earned_marks,
    newGap: graded.gap_category,
    now,
  });

  const updatedRecord =
    (await updateRedemptionQueueItem(params.userId, queueItem.id, {
      box_level: progression.boxLevel,
      next_review_at: progression.nextReviewAt,
      mastered: progression.mastered,
    })) ?? {
      ...queueItem,
      box_level: progression.boxLevel,
      next_review_at: progression.nextReviewAt,
      mastered: progression.mastered,
    };

  const previousEarned = lastResponse?.earned_marks ?? null;
  const previousScorePct =
    typeof previousEarned === "number" && question.max_marks > 0
      ? Math.round((Math.max(0, Math.min(question.max_marks, previousEarned)) / question.max_marks) * 1000) /
        10
      : null;

  return {
    queueItem: toRedemptionPracticeDto(
      { ...params.entry, queueItem: updatedRecord },
      now,
    ),
    progression,
    retryGrade: {
      earnedMarks: graded.earned_marks,
      maxMarks: question.max_marks,
      scorePct: progression.scorePct,
      gapCategory: graded.gap_category,
      markBreakdown: graded.mark_breakdown,
      missingKeywords: graded.missing_keywords,
      feedbackText: graded.feedback_text,
      examinerTrapNote: graded.examiner_trap_note,
      modelUsed: graded.model_used,
    },
    officialMarkScheme: {
      msText: question.ms_text,
      msMarkCodes: question.ms_mark_codes,
      msKeywords: question.ms_keywords,
      mcqCorrectOption: question.mcq_correct_option ?? null,
    },
    previousContext: {
      previousEarnedMarks: previousEarned,
      previousScorePct,
      previousGapCategory: previousGap,
      previousAnswerText: lastResponse?.answer_text ?? null,
      previousFeedbackText: lastResponse?.feedback_text ?? null,
    },
  };
}
