import { describe, it, expect, beforeEach, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { setGeminiClientForTesting } from "../lib/geminiClient.js";
import { devUsageLogsStore } from "../repositories/gradingRepository.js";
import { gradeMcqQuestion } from "./mcqGrader.js";
import type { QuestionRecord } from "../routes/papers.js";
import type { QuestionResponseRecord } from "../routes/attempts.js";

describe("MCQ Deterministic Grader (mcqGrader.ts)", () => {
  const userId = "mcq-test-user";
  const baseQuestion: QuestionRecord = {
    id: "q-mcq-1",
    paper_id: "p-mcq-1",
    question_number: "1",
    page_numbers: [2],
    max_marks: 1,
    topic_tag: "Physical Quantities",
    ms_text: "Correct key is B (kg m^2 s^-3).",
    ms_keywords: [],
    ms_mark_codes: ["B1"],
    mcq_correct_option: "B",
    order_index: 0,
    created_at: new Date().toISOString(),
  };

  beforeEach(() => {
    devUsageLogsStore.clear();
    setGeminiClientForTesting(null);
  });

  it("grades correct unflagged MCQ deterministically with $0 AI cost", async () => {
    const generateMock = vi.fn();
    setGeminiClientForTesting({
      models: { generateContent: generateMock },
    } as unknown as GoogleGenAI);

    const response: QuestionResponseRecord = {
      id: "r-1",
      attempt_id: "att-1",
      question_id: baseQuestion.id,
      input_mode: "mcq",
      answer_text: "B",
      answer_object_keys: [],
      time_spent_seconds: 30,
      hints_used: 0,
      is_flagged: false,
      missing_keywords: [],
      gap_category: "none",
      appeal_history: [],
      created_at: new Date().toISOString(),
    };

    const result = await gradeMcqQuestion({ userId, question: baseQuestion, response });

    expect(generateMock).not.toHaveBeenCalled();
    expect(result.earned_marks).toBe(1);
    expect(result.gap_category).toBe("none");
    expect(result.model_used).toBe("deterministic-mcq");
    expect(devUsageLogsStore.get(userId)).toBeUndefined();
  });

  it("calls GEMINI_MODEL_LITE for wrong MCQ distractor explanation and logs usage", async () => {
    const generateMock = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        explanation: "Power is work per unit time, giving kg m^2 s^-3.",
        distractor_flaw: "Option C omits the extra s^-1 from dividing energy by time.",
        gap_category: "unit_sigfig",
      }),
      usageMetadata: {
        promptTokenCount: 210,
        candidatesTokenCount: 65,
      },
    });

    setGeminiClientForTesting({
      models: { generateContent: generateMock },
    } as unknown as GoogleGenAI);

    const response: QuestionResponseRecord = {
      id: "r-2",
      attempt_id: "att-1",
      question_id: baseQuestion.id,
      input_mode: "mcq",
      answer_text: "C",
      answer_object_keys: [],
      time_spent_seconds: 50,
      hints_used: 0,
      is_flagged: false,
      missing_keywords: [],
      gap_category: "none",
      appeal_history: [],
      created_at: new Date().toISOString(),
    };

    const result = await gradeMcqQuestion({ userId, question: baseQuestion, response });

    expect(generateMock).toHaveBeenCalledTimes(1);
    expect(result.earned_marks).toBe(0);
    expect(result.gap_category).toBe("unit_sigfig");
    expect(result.feedback_text).toContain("Why C is wrong");

    const logs = devUsageLogsStore.get(userId) ?? [];
    expect(logs).toHaveLength(1);
    expect(logs[0]?.input_tokens).toBe(210);
    expect(logs[0]?.output_tokens).toBe(65);
    expect(logs[0]?.estimated_usd).toBeGreaterThan(0);
  });
});
