import { z } from "zod";
import { getGeminiClient } from "../lib/geminiClient.js";
import { getGeminiFallbackModels, getGeminiModelLite } from "../config/models.js";
import { logGeminiUsage } from "./usageLogger.js";
import type { QuestionRecord } from "../routes/papers.js";
import type { QuestionResponseRecord } from "../routes/attempts.js";
import { ensureTeacherRedPenMarks, type MarkBreakdown } from "./cambridgeGrader.js";

const McqExplanationSchema = z.object({
  explanation: z.string().min(1),
  distractor_flaw: z.string().min(1),
  gap_category: z.enum(["conceptual", "arithmetic_algebra", "unit_sigfig", "misread_question"]),
});

export interface McqGradeResult {
  earned_marks: number;
  mark_breakdown: MarkBreakdown;
  missing_keywords: string[];
  gap_category: QuestionResponseRecord["gap_category"];
  feedback_text: string;
  examiner_trap_note: string | null;
  model_used: string;
}

/**
 * Grades a single Paper 1 MCQ response deterministically ($0 AI cost for grading).
 * Only calls GEMINI_MODEL_LITE when the answer is wrong or flagged by the student.
 */
export async function gradeMcqQuestion(params: {
  userId: string;
  question: QuestionRecord;
  response?: QuestionResponseRecord;
}): Promise<McqGradeResult> {
  const { userId, question, response } = params;
  const studentOption = (response?.answer_text ?? "").trim().toUpperCase();
  const correctOption = (question.mcq_correct_option ?? "").trim().toUpperCase();
  const maxMarks = Math.max(1, question.max_marks || 1);

  const isAnswered = studentOption.length > 0;
  const isCorrect = isAnswered && correctOption.length > 0 && studentOption === correctOption;
  const earnedMarks = isCorrect ? maxMarks : 0;
  const isFlagged = Boolean(response?.is_flagged);

  const baseBreakdown: MarkBreakdown = {
    mark_items: [
      {
        code: question.ms_mark_codes[0] || "B1",
        earned: earnedMarks,
        max: maxMarks,
        status: isCorrect ? "earned" : "missed",
        reason: isCorrect
          ? `Correct option ${correctOption} selected.`
          : isAnswered
            ? `Selected ${studentOption}; official mark scheme key is ${correctOption}.`
            : `No option selected; official mark scheme key is ${correctOption}.`,
      },
    ],
    earned_marks: earnedMarks,
    matched_keywords: [],
    missing_keywords: [],
    gap_category: isCorrect ? "none" : isAnswered ? "conceptual" : "skipped_working",
    feedback_text: isCorrect
      ? `Correct (${correctOption}).`
      : isAnswered
        ? `Incorrect. You selected ${studentOption}, whereas the correct Cambridge key is ${correctOption}.`
        : `Unanswered. Official Cambridge key is ${correctOption}.`,
    examiner_trap_note: question.er_commentary ?? null,
    red_pen_marks: [],
  };
  baseBreakdown.red_pen_marks = ensureTeacherRedPenMarks(baseBreakdown, question);

  // Correct and unflagged -> zero AI calls ($0 cost)
  if (isCorrect && !isFlagged) {
    return {
      earned_marks: earnedMarks,
      mark_breakdown: baseBreakdown,
      missing_keywords: [],
      gap_category: "none",
      feedback_text: baseBreakdown.feedback_text,
      examiner_trap_note: question.er_commentary ?? null,
      model_used: "deterministic-mcq",
    };
  }

  // Wrong or flagged -> explain why the chosen distractor is wrong and why the correct option holds
  const gemini = getGeminiClient();
  const liteModel = getGeminiModelLite();

  if (gemini) {
    const candidateModels = getGeminiFallbackModels(liteModel);
    for (const activeModel of candidateModels) {
      try {
        const prompt = `You are a Cambridge A-Level Paper 1 MCQ Examiner.
Question ${question.question_number} (${question.topic_tag})
Official Mark Scheme Context: ${question.ms_text}
Official Correct Option: ${correctOption || "Unknown"}
Student Selected Option: ${studentOption || "None (blank)"}
Student Flagged for Review: ${isFlagged ? "Yes" : "No"}
${question.er_commentary ? `Examiner Report Note: ${question.er_commentary}` : ""}

Explain concisely:
1. Why the correct option (${correctOption}) holds based on syllabus principles.
2. Why the student's chosen distractor (${studentOption || "leaving it blank"}) is a common trap or misconception.
3. Classify the likely gap_category.`;

        const aiRes = await gemini.models.generateContent({
          model: activeModel,
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          config: {
            temperature: 0.2,
            responseMimeType: "application/json",
            responseJsonSchema: z.toJSONSchema(McqExplanationSchema),
          },
        });

        await logGeminiUsage({
          userId,
          endpoint: "POST /api/attempts/:id/grade (mcq-explain)",
          modelUsed: activeModel,
          usageMetadata: aiRes.usageMetadata,
        });

        const rawText = aiRes.text ?? "{}";
        const parsed = McqExplanationSchema.parse(JSON.parse(rawText));
        const fullFeedback = isCorrect
          ? `Correct (${correctOption}) — Flagged Review: ${parsed.explanation}`
          : `${parsed.explanation} Why ${studentOption || "blank"} is wrong: ${parsed.distractor_flaw}`;

        const finalGap: QuestionResponseRecord["gap_category"] = isCorrect
          ? "none"
          : isAnswered
            ? parsed.gap_category
            : "skipped_working";

        const enrichedBreakdown: MarkBreakdown = {
          ...baseBreakdown,
          gap_category: finalGap,
          feedback_text: fullFeedback,
        };
        enrichedBreakdown.red_pen_marks = ensureTeacherRedPenMarks(enrichedBreakdown, question);

        return {
          earned_marks: earnedMarks,
          mark_breakdown: enrichedBreakdown,
          missing_keywords: [],
          gap_category: finalGap,
          feedback_text: fullFeedback,
          examiner_trap_note: question.er_commentary ?? null,
          model_used: activeModel,
        };
      } catch (err) {
        console.warn(`MCQ explanation via ${activeModel} failed, trying fallback:`, err);
      }
    }
  }

  return {
    earned_marks: earnedMarks,
    mark_breakdown: baseBreakdown,
    missing_keywords: [],
    gap_category: baseBreakdown.gap_category,
    feedback_text: baseBreakdown.feedback_text,
    examiner_trap_note: question.er_commentary ?? null,
    model_used: "deterministic-mcq",
  };
}
