import { z } from "zod";
import { hasConfiguredGeminiKeys } from "../lib/geminiKeyManager.js";
import { executeGeminiJsonWithRotation } from "../lib/geminiExecutor.js";
import { getGeminiModelLite } from "../config/models.js";
import { calculateGradePrediction, type GradeBoundaryResult } from "./gradeCalculator.js";
import type { PaperRecord, QuestionRecord } from "../routes/papers.js";
import type { QuestionResponseRecord } from "../routes/attempts.js";

const ActionPlanSchema = z.object({
  bullets: z.array(z.string().min(1)).length(3),
});

export interface PaperInsightSummary {
  totalScore: number;
  maxScore: number;
  predictedGrade: string | null;
  nextGrade: string | null;
  marksToNextGrade: number | null;
  boundarySummary: string;
  actionPlanBullets: string[];
  gapCounts: Record<string, number>;
  totalTimeSeconds: number;
  budgetTimeSeconds: number;
}

/**
 * Aggregates question scores, matches Cambridge grade thresholds, and synthesizes
 * a sharp, non-generic 3-bullet action plan using GEMINI_MODEL_LITE.
 */
export async function synthesizePaperDiagnostics(params: {
  userId: string;
  paper: PaperRecord;
  questions: QuestionRecord[];
  responses: QuestionResponseRecord[];
  skipAiPlan?: boolean;
}): Promise<{
  summary: PaperInsightSummary;
  boundary: GradeBoundaryResult;
}> {
  const { userId, paper, questions, responses, skipAiPlan = false } = params;

  const responseByQ = new Map<string, QuestionResponseRecord>();
  for (const r of responses) {
    responseByQ.set(r.question_id, r);
  }

  let totalScore = 0;
  let maxScore = 0;
  let totalTimeSeconds = 0;
  const gapCounts: Record<string, number> = {};
  const missedQuestionsSummary: string[] = [];

  for (const q of questions) {
    const r = responseByQ.get(q.id);
    const earned = r?.earned_marks ?? 0;
    const marksLost = Math.max(0, q.max_marks - earned);
    totalScore += earned;
    maxScore += q.max_marks;
    totalTimeSeconds += r?.time_spent_seconds ?? 0;

    if (r && marksLost > 0) {
      const cat = r.gap_category === "none" ? "conceptual" : r.gap_category;
      gapCounts[cat] = (gapCounts[cat] ?? 0) + marksLost;
    } else if (!r && q.max_marks > 0) {
      gapCounts["skipped_working"] = (gapCounts["skipped_working"] ?? 0) + q.max_marks;
    }

    if (marksLost > 0 || (r && r.time_spent_seconds > q.max_marks * 144)) {
      missedQuestionsSummary.push(
        `Q${q.question_number} (${q.topic_tag || "General"}): ${earned}/${q.max_marks}, gap=${r?.gap_category ?? "skipped_working"}, time=${r?.time_spent_seconds ?? 0}s (budget=${q.max_marks * 72}s)${
          r?.missing_keywords?.length ? `, missed_keywords=[${r.missing_keywords.join(", ")}]` : ""
        }`,
      );
    }
  }

  const cleanTotalScore = Math.round(totalScore * 100) / 100;
  const cleanMaxScore = maxScore > 0 ? maxScore : paper.total_marks;
  const budgetTimeSeconds = cleanMaxScore * 72;

  const boundary = calculateGradePrediction(
    cleanTotalScore,
    cleanMaxScore,
    paper.grade_thresholds,
  );

  let actionPlanBullets: string[] = [];

  if (!skipAiPlan && hasConfiguredGeminiKeys()) {
    const prompt = `You are a Principal Cambridge A-Level Academic Coach.
Student just completed Cambridge Paper ${paper.paper_code} (${paper.paper_type}).
Overall Result: ${boundary.boundarySummary}
Time Spent: ${Math.round(totalTimeSeconds / 60)} min vs Recommended Budget: ${Math.round(budgetTimeSeconds / 60)} min
Marks Lost by Gap Type: ${JSON.stringify(gapCounts)}

Specific Problem Questions & Pacing Traps:
${missedQuestionsSummary.slice(0, 18).join("\n") || "Student scored full marks with zero errors."}

Write exactly 3 sharp, non-generic, data-backed action bullets referencing exact question numbers, topics, missing Cambridge keywords, or pacing traps. Keep each bullet under 28 words.`;

    try {
      const { parsed } = await executeGeminiJsonWithRotation({
        userId,
        endpoint: "POST /api/attempts/:id/grade (diagnostic-summary)",
        primaryModel: getGeminiModelLite(),
        parts: [{ text: prompt }],
        schema: ActionPlanSchema,
        temperature: 0.2,
        preferLite: true,
      });
      actionPlanBullets = parsed.bullets;
    } catch (err) {
      console.warn("Diagnostic synthesis failed, using deterministic fallback:", err);
    }
  }

  if (actionPlanBullets.length !== 3) {
    const topGapEntry = Object.entries(gapCounts).sort((a, b) => b[1] - a[1])[0];
    const pacingNote =
      totalTimeSeconds > paper.duration_minutes * 60
        ? `Total time (${Math.round(totalTimeSeconds / 60)}m) exceeded paper duration (${paper.duration_minutes}m); tighten 72s/mark pacing on lower-mark parts.`
        : `Overall pacing (${Math.round(totalTimeSeconds / 60)}m / ${paper.duration_minutes}m) stayed within target exam timing.`;

    actionPlanBullets = [
      boundary.nextGrade && boundary.marksToNextGrade !== null
        ? `Target ${boundary.nextGrade}: recover ${boundary.marksToNextGrade} marks focusing on flagged/missed sub-parts.`
        : `Score ${cleanTotalScore}/${cleanMaxScore} (${Math.round((cleanTotalScore / Math.max(1, cleanMaxScore)) * 100)}%) across ${questions.length} graded questions.`,
      topGapEntry
        ? `Primary mark leak: ${topGapEntry[1]} marks lost to ${topGapEntry[0].replace("_", " ")} errors — drill these directly in Mistake Vault.`
        : "Zero marks lost to syllabus gaps across this paper attempt.",
      pacingNote,
    ];
  }

  return {
    boundary,
    summary: {
      totalScore: cleanTotalScore,
      maxScore: cleanMaxScore,
      predictedGrade: boundary.predictedGrade,
      nextGrade: boundary.nextGrade,
      marksToNextGrade: boundary.marksToNextGrade,
      boundarySummary: boundary.boundarySummary,
      actionPlanBullets,
      gapCounts,
      totalTimeSeconds,
      budgetTimeSeconds,
    },
  };
}
