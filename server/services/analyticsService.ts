import type { AnalyticsSourceData } from "../repositories/analyticsRepository.js";
import type { PaperRecord, QuestionRecord } from "../routes/papers.js";
import type { AttemptRecord, QuestionResponseRecord } from "../routes/attempts.js";
import type { SubjectRecord } from "../routes/subjects.js";

export type GapCategory = QuestionResponseRecord["gap_category"];

export const GAP_CATEGORY_LABELS: Record<GapCategory, string> = {
  none: "No Gap",
  conceptual: "Conceptual",
  missing_keyword: "Missing Keyword",
  arithmetic_algebra: "Arithmetic / Algebra",
  skipped_working: "Skipped Working",
  unit_sigfig: "Units / SigFigs",
  misread_question: "Misread Question",
};

export interface SubjectOptionDto {
  id: string;
  code: string;
  name: string;
}

export interface ScoreTrendPointDto {
  attemptId: string;
  paperId: string;
  paperCode: string;
  subjectCode: string;
  submittedAt: string;
  dateLabel: string;
  totalScore: number;
  maxScore: number;
  scorePct: number;
  predictedGrade: string | null;
  thresholdAPct: number | null;
  thresholdAStarPct: number | null;
}

export interface GapBreakdownRowDto {
  gapCategory: Exclude<GapCategory, "none">;
  label: string;
  marksLost: number;
  pctOfLost: number;
  questionCount: number;
}

export interface WeakTopicRowDto {
  topicTag: string;
  subjectCode: string;
  attemptsCount: number;
  questionsCount: number;
  totalEarned: number;
  totalMax: number;
  accuracyPct: number;
  marksLost: number;
  dominantGapCategory: GapCategory;
}

export interface AnalyticsDashboardDto {
  availableSubjects: SubjectOptionDto[];
  summary: {
    gradedAttemptsCount: number;
    averagePct: number;
    totalMarksLost: number;
    dominantGapCategory: GapCategory;
  };
  thresholds: {
    aStarPct: number | null;
    aPct: number | null;
  };
  scoreTrend: ScoreTrendPointDto[];
  gapBreakdown: GapBreakdownRowDto[];
  weakestTopics: WeakTopicRowDto[];
}

export interface VaultMistakeItemDto {
  responseId: string;
  attemptId: string;
  paperId: string;
  paperCode: string;
  paperType: "mcq" | "structured";
  subjectCode: string;
  subjectName: string;
  questionId: string;
  questionNumber: string;
  topicTag: string;
  maxMarks: number;
  earnedMarks: number;
  marksLost: number;
  gapCategory: GapCategory;
  inputMode: "canvas" | "photo" | "typed" | "mcq";
  answerText: string | null;
  answerObjectKeys: string[];
  markBreakdown: Record<string, unknown> | null;
  missingKeywords: string[];
  msText: string;
  msKeywords: string[];
  msMarkCodes: string[];
  mcqCorrectOption: string | null;
  feedbackText: string | null;
  examinerTrapNote: string | null;
  timeSpentSeconds: number;
  submittedAt: string;
}

export interface MistakeVaultDto {
  mistakes: VaultMistakeItemDto[];
  facets: {
    subjects: SubjectOptionDto[];
    topics: string[];
    gapCategories: Array<{ value: Exclude<GapCategory, "none">; label: string }>;
    totalMistakes: number;
    totalMarksLost: number;
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function resolvePaperSubject(
  paper: PaperRecord,
  subjects: SubjectRecord[],
): { code: string; name: string } {
  const byIdOrCode = subjects.find(
    (s) => s.id === paper.subject_id || s.code === paper.subject_id,
  );
  if (byIdOrCode) {
    return { code: byIdOrCode.code, name: byIdOrCode.name };
  }
  const codePrefix = paper.paper_code.split("/")[0]?.trim() || paper.subject_id;
  return { code: codePrefix, name: codePrefix };
}

function matchesSubjectFilter(
  paper: PaperRecord,
  subjects: SubjectRecord[],
  subjectFilter?: string,
): boolean {
  if (!subjectFilter || subjectFilter === "all") return true;
  const resolved = resolvePaperSubject(paper, subjects);
  return (
    paper.subject_id === subjectFilter ||
    resolved.code === subjectFilter
  );
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}

/**
 * Computes analytics dashboard metrics matching exact DB question/attempt totals.
 */
export function buildAnalyticsSnapshot(
  data: AnalyticsSourceData,
  subjectFilter?: string,
): AnalyticsDashboardDto {
  const paperMap = new Map<string, PaperRecord>(data.papers.map((p) => [p.id, p]));
  const questionsByPaper = new Map<string, QuestionRecord[]>();
  for (const q of data.questions) {
    const arr = questionsByPaper.get(q.paper_id) ?? [];
    arr.push(q);
    questionsByPaper.set(q.paper_id, arr);
  }

  const responseByAttemptQuestion = new Map<string, QuestionResponseRecord>();
  for (const r of data.responses) {
    responseByAttemptQuestion.set(`${r.attempt_id}:${r.question_id}`, r);
  }

  // Collect all unique subjects represented across user's subjects and papers
  const subjectOptionMap = new Map<string, SubjectOptionDto>();
  for (const s of data.subjects) {
    subjectOptionMap.set(s.code, { id: s.id, code: s.code, name: s.name });
  }
  for (const p of data.papers) {
    const resolved = resolvePaperSubject(p, data.subjects);
    if (!subjectOptionMap.has(resolved.code)) {
      subjectOptionMap.set(resolved.code, {
        id: p.subject_id,
        code: resolved.code,
        name: resolved.name,
      });
    }
  }

  const filteredAttempts = data.attempts
    .filter((att) => {
      const paper = paperMap.get(att.paper_id);
      if (!paper) return false;
      return matchesSubjectFilter(paper, data.subjects, subjectFilter);
    })
    .slice()
    .sort((a, b) => {
      const ta = new Date(a.submitted_at ?? a.created_at).getTime();
      const tb = new Date(b.submitted_at ?? b.created_at).getTime();
      return ta - tb;
    });

  const scoreTrend: ScoreTrendPointDto[] = [];
  const gapLostTotals = new Map<
    Exclude<GapCategory, "none">,
    { marksLost: number; questionCount: number }
  >();
  const topicStatsMap = new Map<
    string,
    {
      topicTag: string;
      subjectCode: string;
      attemptIds: Set<string>;
      questionsCount: number;
      totalEarned: number;
      totalMax: number;
      lostByGap: Map<Exclude<GapCategory, "none">, number>;
    }
  >();

  let totalScoreSum = 0;
  let totalMaxSum = 0;
  let totalMarksLost = 0;
  let aStarSum = 0;
  let aStarCount = 0;
  let aSum = 0;
  let aCount = 0;

  for (const att of filteredAttempts) {
    const paper = paperMap.get(att.paper_id);
    if (!paper) continue;
    const resolvedSubject = resolvePaperSubject(paper, data.subjects);
    const paperQuestions = questionsByPaper.get(paper.id) ?? [];

    let attemptEarned = 0;
    let attemptMax = 0;

    for (const q of paperQuestions) {
      const r = responseByAttemptQuestion.get(`${att.id}:${q.id}`);
      const qMax = Math.max(0, q.max_marks);
      const qEarned = Math.min(qMax, Math.max(0, r?.earned_marks ?? 0));
      const qLost = round2(Math.max(0, qMax - qEarned));

      attemptEarned += qEarned;
      attemptMax += qMax;
      totalMarksLost += qLost;

      const effectiveGap: GapCategory =
        qLost <= 0
          ? "none"
          : !r || r.gap_category === "none"
            ? r
              ? "conceptual"
              : "skipped_working"
            : r.gap_category;

      if (qLost > 0 && effectiveGap !== "none") {
        const prevGap = gapLostTotals.get(effectiveGap) ?? {
          marksLost: 0,
          questionCount: 0,
        };
        prevGap.marksLost = round2(prevGap.marksLost + qLost);
        prevGap.questionCount += 1;
        gapLostTotals.set(effectiveGap, prevGap);
      }

      // Accumulate topic stats
      const rawTopic = q.topic_tag?.trim() || "General";
      const topicKey = `${resolvedSubject.code}::${rawTopic.toLowerCase()}`;
      let tStat = topicStatsMap.get(topicKey);
      if (!tStat) {
        tStat = {
          topicTag: rawTopic,
          subjectCode: resolvedSubject.code,
          attemptIds: new Set<string>(),
          questionsCount: 0,
          totalEarned: 0,
          totalMax: 0,
          lostByGap: new Map(),
        };
        topicStatsMap.set(topicKey, tStat);
      }
      tStat.attemptIds.add(att.id);
      tStat.questionsCount += 1;
      tStat.totalEarned = round2(tStat.totalEarned + qEarned);
      tStat.totalMax = round2(tStat.totalMax + qMax);
      if (qLost > 0 && effectiveGap !== "none") {
        tStat.lostByGap.set(
          effectiveGap,
          round2((tStat.lostByGap.get(effectiveGap) ?? 0) + qLost),
        );
      }
    }

    const finalScore = round2(att.total_score ?? attemptEarned);
    const finalMax = Math.max(1, att.max_score > 0 ? att.max_score : attemptMax || paper.total_marks);
    const scorePct = Math.round((finalScore / finalMax) * 1000) / 10;

    totalScoreSum += finalScore;
    totalMaxSum += finalMax;

    const gt = paper.grade_thresholds ?? null;
    const thresholdAStarPct =
      gt && typeof gt["A*"] === "number"
        ? Math.round((gt["A*"] / finalMax) * 1000) / 10
        : null;
    const thresholdAPct =
      gt && typeof gt["A"] === "number"
        ? Math.round((gt["A"] / finalMax) * 1000) / 10
        : null;

    if (thresholdAStarPct !== null) {
      aStarSum += thresholdAStarPct;
      aStarCount += 1;
    }
    if (thresholdAPct !== null) {
      aSum += thresholdAPct;
      aCount += 1;
    }

    const submittedAt = att.submitted_at ?? att.created_at;
    scoreTrend.push({
      attemptId: att.id,
      paperId: paper.id,
      paperCode: paper.paper_code,
      subjectCode: resolvedSubject.code,
      submittedAt,
      dateLabel: formatShortDate(submittedAt),
      totalScore: finalScore,
      maxScore: finalMax,
      scorePct,
      predictedGrade: att.predicted_grade ?? null,
      thresholdAPct,
      thresholdAStarPct,
    });
  }

  const cleanTotalLost = round2(totalMarksLost);

  const gapBreakdown: GapBreakdownRowDto[] = Array.from(gapLostTotals.entries())
    .map(([gapCategory, stats]) => ({
      gapCategory,
      label: GAP_CATEGORY_LABELS[gapCategory],
      marksLost: round2(stats.marksLost),
      pctOfLost:
        cleanTotalLost > 0
          ? Math.round((stats.marksLost / cleanTotalLost) * 1000) / 10
          : 0,
      questionCount: stats.questionCount,
    }))
    .sort((a, b) => b.marksLost - a.marksLost);

  const weakestTopics: WeakTopicRowDto[] = Array.from(topicStatsMap.values())
    .map((t) => {
      const accuracyPct =
        t.totalMax > 0 ? Math.round((t.totalEarned / t.totalMax) * 1000) / 10 : 100;
      const marksLost = round2(Math.max(0, t.totalMax - t.totalEarned));
      const topGap: GapCategory =
        Array.from(t.lostByGap.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "none";

      return {
        topicTag: t.topicTag,
        subjectCode: t.subjectCode,
        attemptsCount: t.attemptIds.size,
        questionsCount: t.questionsCount,
        totalEarned: t.totalEarned,
        totalMax: t.totalMax,
        accuracyPct,
        marksLost,
        dominantGapCategory: marksLost > 0 ? topGap : "none",
      };
    })
    .sort((a, b) => {
      if (a.accuracyPct !== b.accuracyPct) {
        return a.accuracyPct - b.accuracyPct;
      }
      return b.marksLost - a.marksLost;
    });

  const averagePct =
    totalMaxSum > 0 ? Math.round((totalScoreSum / totalMaxSum) * 1000) / 10 : 0;

  return {
    availableSubjects: Array.from(subjectOptionMap.values()).sort((a, b) =>
      a.code.localeCompare(b.code),
    ),
    summary: {
      gradedAttemptsCount: filteredAttempts.length,
      averagePct,
      totalMarksLost: cleanTotalLost,
      dominantGapCategory: gapBreakdown[0]?.gapCategory ?? "none",
    },
    thresholds: {
      aStarPct: aStarCount > 0 ? Math.round((aStarSum / aStarCount) * 10) / 10 : null,
      aPct: aCount > 0 ? Math.round((aSum / aCount) * 10) / 10 : null,
    },
    scoreTrend,
    gapBreakdown,
    weakestTopics,
  };
}

/**
 * Builds the searchable, filterable Mistake Vault ledger for every question where marks were lost.
 */
export function buildMistakeVault(
  data: AnalyticsSourceData,
  filters: {
    subject?: string;
    topic?: string;
    gapCategory?: string;
    search?: string;
  } = {},
): MistakeVaultDto {
  const paperMap = new Map<string, PaperRecord>(data.papers.map((p) => [p.id, p]));
  const questionMap = new Map<string, QuestionRecord>(data.questions.map((q) => [q.id, q]));
  const attemptMap = new Map<string, AttemptRecord>(data.attempts.map((a) => [a.id, a]));

  const allMistakes: VaultMistakeItemDto[] = [];
  const topicSet = new Set<string>();
  const subjectOptionMap = new Map<string, SubjectOptionDto>();

  // Index existing responses by attempt+question so unanswered questions are also captured cleanly
  const responseByKey = new Map<string, QuestionResponseRecord>();
  for (const r of data.responses) {
    responseByKey.set(`${r.attempt_id}:${r.question_id}`, r);
  }

  for (const att of data.attempts) {
    const paper = paperMap.get(att.paper_id);
    if (!paper) continue;
    const resolvedSubject = resolvePaperSubject(paper, data.subjects);
    if (!subjectOptionMap.has(resolvedSubject.code)) {
      subjectOptionMap.set(resolvedSubject.code, {
        id: paper.subject_id,
        code: resolvedSubject.code,
        name: resolvedSubject.name,
      });
    }

    const paperQuestions = data.questions.filter((q) => q.paper_id === paper.id);
    for (const q of paperQuestions) {
      const r = responseByKey.get(`${att.id}:${q.id}`);
      const earned = Math.min(q.max_marks, Math.max(0, r?.earned_marks ?? 0));
      const lost = round2(Math.max(0, q.max_marks - earned));
      if (lost <= 0) continue;

      const gapCategory: GapCategory =
        !r || r.gap_category === "none"
          ? r
            ? "conceptual"
            : "skipped_working"
          : r.gap_category;

      const topicTag = q.topic_tag?.trim() || "General";
      topicSet.add(topicTag);

      allMistakes.push({
        responseId: r?.id ?? `unanswered-${att.id}-${q.id}`,
        attemptId: att.id,
        paperId: paper.id,
        paperCode: paper.paper_code,
        paperType: paper.paper_type,
        subjectCode: resolvedSubject.code,
        subjectName: resolvedSubject.name,
        questionId: q.id,
        questionNumber: q.question_number,
        topicTag,
        maxMarks: q.max_marks,
        earnedMarks: earned,
        marksLost: lost,
        gapCategory,
        inputMode: r?.input_mode ?? (paper.paper_type === "mcq" ? "mcq" : "typed"),
        answerText: r?.answer_text ?? null,
        answerObjectKeys: r?.answer_object_keys ?? [],
        markBreakdown: r?.mark_breakdown ?? null,
        missingKeywords: r?.missing_keywords ?? [],
        msText: q.ms_text,
        msKeywords: q.ms_keywords ?? [],
        msMarkCodes: q.ms_mark_codes ?? [],
        mcqCorrectOption: q.mcq_correct_option ?? null,
        feedbackText: r?.feedback_text ?? null,
        examinerTrapNote: r?.examiner_trap_note ?? null,
        timeSpentSeconds: r?.time_spent_seconds ?? 0,
        submittedAt: att.submitted_at ?? att.created_at,
      });
    }
  }

  // Fallback check if any orphan graded response exists
  for (const r of data.responses) {
    const att = attemptMap.get(r.attempt_id);
    const q = questionMap.get(r.question_id);
    if (!att || !q) continue;
    // Already included above
  }

  const normalizedSearch = filters.search?.trim().toLowerCase() ?? "";
  const normalizedTopic = filters.topic?.trim().toLowerCase() ?? "";
  const normalizedGap = filters.gapCategory?.trim() ?? "";

  const filtered = allMistakes
    .filter((item) => {
      if (filters.subject && filters.subject !== "all") {
        const paper = paperMap.get(item.paperId);
        if (!paper || !matchesSubjectFilter(paper, data.subjects, filters.subject)) {
          return false;
        }
      }
      if (normalizedTopic && normalizedTopic !== "all") {
        if (item.topicTag.toLowerCase() !== normalizedTopic) return false;
      }
      if (normalizedGap && normalizedGap !== "all") {
        if (item.gapCategory !== normalizedGap) return false;
      }
      if (normalizedSearch) {
        const haystack = [
          item.paperCode,
          item.questionNumber,
          item.topicTag,
          item.subjectCode,
          item.subjectName,
          item.msText,
          item.feedbackText ?? "",
          item.answerText ?? "",
          item.examinerTrapNote ?? "",
          ...item.msKeywords,
          ...item.missingKeywords,
          ...item.msMarkCodes,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(normalizedSearch)) return false;
      }
      return true;
    })
    .sort(
      (a, b) =>
        new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
    );

  const totalMarksLost = round2(
    filtered.reduce((acc, m) => acc + m.marksLost, 0),
  );

  const gapFacetOrder: Array<Exclude<GapCategory, "none">> = [
    "conceptual",
    "missing_keyword",
    "arithmetic_algebra",
    "skipped_working",
    "unit_sigfig",
    "misread_question",
  ];

  return {
    mistakes: filtered,
    facets: {
      subjects: Array.from(subjectOptionMap.values()).sort((a, b) =>
        a.code.localeCompare(b.code),
      ),
      topics: Array.from(topicSet).sort((a, b) => a.localeCompare(b)),
      gapCategories: gapFacetOrder.map((value) => ({
        value,
        label: GAP_CATEGORY_LABELS[value],
      })),
      totalMistakes: filtered.length,
      totalMarksLost,
    },
  };
}
