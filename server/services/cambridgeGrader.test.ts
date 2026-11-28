import { describe, it, expect, beforeEach, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { setGeminiClientForTesting } from "../lib/geminiClient.js";
import { resetDiscoveredModelsCacheForTesting } from "../config/models.js";
import { devUsageLogsStore } from "../repositories/gradingRepository.js";
import { setR2MediaFetcherForTesting, fetchUserAnswerImages } from "./r2MediaService.js";
import {
  gradeStructuredQuestion,
  reconcileMarkBreakdown,
  selectImageKeysForGrader,
  type MarkBreakdown,
} from "./cambridgeGrader.js";
import type { QuestionRecord } from "../routes/papers.js";
import type { QuestionResponseRecord } from "../routes/attempts.js";

describe("Structured Cambridge Grader & R2 Media Fetcher", () => {
  const userId = "cambridge-user-1";

  const question: QuestionRecord = {
    id: "q-struct-1",
    paper_id: "p-9702",
    question_number: "2(a)",
    page_numbers: [3],
    max_marks: 3,
    topic_tag: "Waves",
    ms_text: "M1: v = f lambda; C1: state path difference = n lambda for constructive interference; A1: 0.45 m.",
    ms_keywords: ["path difference", "constructive interference"],
    ms_mark_codes: ["M1", "C1", "A1"],
    er_commentary: "Many candidates omitted stating path difference explicitly.",
    order_index: 0,
    created_at: new Date().toISOString(),
  };

  beforeEach(() => {
    devUsageLogsStore.clear();
    setGeminiClientForTesting(null);
    setR2MediaFetcherForTesting(null);
    resetDiscoveredModelsCacheForTesting();
  });

  it("blocks cross-user R2 image access with 403 FORBIDDEN", async () => {
    await expect(
      fetchUserAnswerImages(userId, ["other-user/answers/att-1/q-1/img.webp"]),
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
  });

  it("reconciles mark_items arithmetic and gap_category invariants", () => {
    const raw: MarkBreakdown = {
      mark_items: [
        { code: "M1", earned: 1, max: 1, status: "earned", reason: "Valid formula" },
        { code: "C1", earned: 1, max: 1, status: "earned", reason: "Keyword stated" },
        { code: "A1", earned: 1, max: 1, status: "earned", reason: "Correct value" },
      ],
      earned_marks: 2, // Intentional mismatch to verify reconciliation
      matched_keywords: ["path difference", "constructive interference"],
      missing_keywords: [],
      gap_category: "conceptual", // Should normalize to "none" when full marks earned
      feedback_text: "Full marks.",
      examiner_trap_note: null,
      red_pen_marks: [],
    };

    const reconciled = reconcileMarkBreakdown(raw, 3);
    expect(reconciled.earned_marks).toBe(3);
    expect(reconciled.gap_category).toBe("none");
  });

  it("retries once on Zod schema mismatch and attaches R2 inline image data", async () => {
    setR2MediaFetcherForTesting(async () => ({
      bytes: new Uint8Array([82, 73, 70, 70, 1, 2, 3]),
      mimeType: "image/webp",
    }));

    const generateMock = vi
      .fn()
      // 1st call returns invalid schema (missing mark_items)
      .mockResolvedValueOnce({
        text: JSON.stringify({ earned_marks: 2 }),
        usageMetadata: { promptTokenCount: 500, candidatesTokenCount: 20 },
      })
      // 2nd call returns valid structured output
      .mockResolvedValueOnce({
        text: JSON.stringify({
          mark_items: [
            { code: "M1", earned: 1, max: 1, status: "earned", reason: "Correctly substituted v = f lambda." },
            { code: "C1", earned: 0, max: 1, status: "missed", reason: "Omitted mandatory phrase 'path difference'." },
            { code: "A1", earned: 1, max: 1, status: "earned", reason: "Correct numerical result 0.45 m." },
          ],
          earned_marks: 2,
          matched_keywords: ["constructive interference"],
          missing_keywords: ["path difference"],
          gap_category: "missing_keyword",
          feedback_text: "Calculation is correct, but you missed stating path difference.",
          examiner_trap_note: "Fell into Examiner Report trap: omitted stating path difference explicitly.",
        }),
        usageMetadata: { promptTokenCount: 620, candidatesTokenCount: 140 },
      });

    setGeminiClientForTesting({
      models: { generateContent: generateMock },
    } as unknown as GoogleGenAI);

    const response: QuestionResponseRecord = {
      id: "resp-struct-1",
      attempt_id: "att-struct-1",
      question_id: question.id,
      input_mode: "canvas",
      answer_text: "constructive interference gives 0.45 m",
      answer_object_keys: [`${userId}/answers/att-struct-1/${question.id}/ink.webp`],
      time_spent_seconds: 120,
      hints_used: 0,
      missing_keywords: [],
      gap_category: "none",
      appeal_history: [],
      created_at: new Date().toISOString(),
    };

    const result = await gradeStructuredQuestion({
      userId,
      paperCode: "9702/22/M/J/26",
      question,
      response,
    });

    expect(generateMock).toHaveBeenCalledTimes(2);
    // Check inline image part was sent in contents
    const firstCallArgs = generateMock.mock.calls[0]?.[0] as {
      contents: Array<{ parts: Array<{ inlineData?: { mimeType: string; data: string } }> }>;
    };
    const inlinePart = firstCallArgs.contents[0]?.parts.find((p) => Boolean(p.inlineData));
    expect(inlinePart?.inlineData?.mimeType).toBe("image/webp");
    expect(inlinePart?.inlineData?.data).toBeTruthy();

    expect(result.earned_marks).toBe(2);
    expect(result.missing_keywords).toEqual(["path difference"]);
    expect(result.gap_category).toBe("missing_keyword");
    expect(result.examiner_trap_note).toContain("path difference");

    const logs = devUsageLogsStore.get(userId) ?? [];
    expect(logs).toHaveLength(2);
    expect(result.mark_breakdown.red_pen_marks.length).toBeGreaterThanOrEqual(2);
    expect(result.mark_breakdown.red_pen_marks.some((m) => m.type === "circle_score")).toBe(true);
  });

  it("falls back cleanly from a 404 preview model to gemini-3.5-flash without failing grading", async () => {
    const prevEnv = process.env.GEMINI_MODEL_GRADER;
    process.env.GEMINI_MODEL_GRADER = "gemini-3-flash-preview";

    const generateMock = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error("models/gemini-3-flash-preview is not found for API version v1"), {
          status: 404,
        }),
      )
      .mockResolvedValueOnce({
        text: JSON.stringify({
          mark_items: [
            { code: "M1", earned: 1, max: 1, status: "earned", reason: "Valid formula." },
            { code: "C1", earned: 1, max: 1, status: "earned", reason: "Matched keyword." },
            { code: "A1", earned: 1, max: 1, status: "earned", reason: "Exact value." },
          ],
          earned_marks: 3,
          matched_keywords: ["path difference", "constructive interference"],
          missing_keywords: [],
          gap_category: "none",
          feedback_text: "Full marks.",
          examiner_trap_note: null,
        }),
        usageMetadata: { promptTokenCount: 400, candidatesTokenCount: 100 },
      });

    setGeminiClientForTesting({
      models: { generateContent: generateMock },
    } as unknown as GoogleGenAI);

    try {
      const response: QuestionResponseRecord = {
        id: "resp-fallback",
        attempt_id: "att-fallback",
        question_id: question.id,
        input_mode: "typed",
        answer_text: "path difference gives constructive interference",
        answer_object_keys: [],
        time_spent_seconds: 80,
        hints_used: 0,
        missing_keywords: [],
        gap_category: "none",
        appeal_history: [],
        created_at: new Date().toISOString(),
      };

      const result = await gradeStructuredQuestion({
        userId,
        paperCode: "9702/22/M/J/26",
        question,
        response,
      });

      expect(generateMock).toHaveBeenCalledTimes(2);
      expect(result.model_used).toBe("gemini-3.5-flash");
      expect(result.earned_marks).toBe(3);
    } finally {
      if (prevEnv === undefined) {
        delete process.env.GEMINI_MODEL_GRADER;
      } else {
        process.env.GEMINI_MODEL_GRADER = prevEnv;
      }
    }
  });

  it("preserves BOTH composite -script-pN and pure -ink-pN images with explicit graph separation labels", async () => {
    const ordered = selectImageKeysForGrader([
      `${userId}/answers/att-1/q1-ink-p4/ink.webp`,
      `${userId}/answers/att-1/q1-script-p4/script.webp`,
      `${userId}/answers/att-1/q1/photo.webp`,
    ]);

    // Must preserve both script AND isolated ink layers (composite first, then pure ink, then photos)
    expect(ordered).toEqual([
      `${userId}/answers/att-1/q1-script-p4/script.webp`,
      `${userId}/answers/att-1/q1-ink-p4/ink.webp`,
      `${userId}/answers/att-1/q1/photo.webp`,
    ]);

    setR2MediaFetcherForTesting(async () => ({
      bytes: new Uint8Array([82, 73, 70, 70, 9, 9]),
      mimeType: "image/webp",
    }));

    const generateMock = vi.fn().mockResolvedValueOnce({
      text: JSON.stringify({
        mark_items: [
          { code: "B1", earned: 1, max: 1, status: "earned", reason: "Line of best fit drawn smoothly through plotted points." },
        ],
        earned_marks: 1,
        matched_keywords: [],
        missing_keywords: [],
        gap_category: "none",
        feedback_text: "Correctly sketched graph line on the printed grid.",
        examiner_trap_note: null,
      }),
      usageMetadata: { promptTokenCount: 510, candidatesTokenCount: 80 },
    });

    setGeminiClientForTesting({
      models: { generateContent: generateMock },
    } as unknown as GoogleGenAI);

    const graphQuestion: QuestionRecord = {
      ...question,
      id: "q-graph-1",
      max_marks: 1,
      topic_tag: "Graphs",
      ms_text: "Draw a straight line of best fit with positive gradient passing through (0, 2).",
      ms_keywords: [],
      ms_mark_codes: ["B1"],
      page_numbers: [4],
    };

    const response: QuestionResponseRecord = {
      id: "resp-graph",
      attempt_id: "att-graph",
      question_id: graphQuestion.id,
      input_mode: "canvas",
      answer_text: null,
      answer_object_keys: [
        `${userId}/answers/att-graph/q-graph-1-ink-p4/ink.webp`,
        `${userId}/answers/att-graph/q-graph-1-script-p4/script.webp`,
      ],
      time_spent_seconds: 65,
      hints_used: 0,
      missing_keywords: [],
      gap_category: "none",
      appeal_history: [],
      created_at: new Date().toISOString(),
    };

    const res = await gradeStructuredQuestion({
      userId,
      paperCode: "9702/22/M/J/26",
      question: graphQuestion,
      response,
    });

    expect(res.earned_marks).toBe(1);
    const sentCall = generateMock.mock.calls[0]?.[0] as {
      contents: Array<{ parts: Array<{ text?: string; inlineData?: unknown }> }>;
      config: { systemInstruction: string };
    };
    const parts = sentCall.contents[0]!.parts;
    const textParts = parts.map((p) => p.text ?? "").join("\n");
    const inlineParts = parts.filter((p) => Boolean(p.inlineData));

    // Sends both script composite + isolated pure student ink
    expect(inlineParts).toHaveLength(2);
    expect(textParts).toContain("COMPOSITE PAGE + STUDENT INK (Page 4)");
    expect(textParts).toContain("PURE STUDENT INK ONLY (Page 4)");
    expect(sentCall.config.systemInstruction).toContain("PURE STUDENT INK ONLY");
    expect(sentCall.config.systemInstruction).toContain("Do NOT look for or penalize missing typed/written sentences when the question expects a drawn graph");
    expect(sentCall.config.systemInstruction).toContain("Tick-Box Tables");
  });

  it("recovers from 503 UNAVAILABLE via backoff + live model discovery without failing", async () => {
    const busy503Error = Object.assign(
      new Error("This model is currently experiencing high demand (UNAVAILABLE)."),
      { status: 503 },
    );

    const listMock = vi.fn().mockImplementation(async function* () {
      yield {
        name: "models/gemini-2.5-flash",
        supportedActions: ["generateContent"],
      };
    });

    const generateMock = vi.fn().mockImplementation(
      async ({ model }: { model: string }) => {
        if (model === "gemini-2.5-flash") {
          // Succeed via discovered active model
          return {
            text: JSON.stringify({
              mark_items: [
                { code: "M1", earned: 1, max: 1, status: "earned", reason: "Recovered via live model." },
                { code: "C1", earned: 1, max: 1, status: "earned", reason: "Valid explanation." },
                { code: "A1", earned: 1, max: 1, status: "earned", reason: "Accurate value." },
              ],
              earned_marks: 3,
              matched_keywords: ["path difference", "constructive interference"],
              missing_keywords: [],
              gap_category: "none",
              feedback_text: "Graded after live model fallback.",
              examiner_trap_note: null,
            }),
            usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 90 },
          };
        }
        throw busy503Error;
      },
    );

    setGeminiClientForTesting({
      models: {
        generateContent: generateMock,
        list: listMock,
      },
    } as unknown as GoogleGenAI);

    const prevGrader = process.env.GEMINI_MODEL_GRADER;
    process.env.GEMINI_MODEL_GRADER = "gemini-3.5-flash";

    try {
      const response: QuestionResponseRecord = {
        id: "resp-503",
        attempt_id: "att-503",
        question_id: question.id,
        input_mode: "typed",
        answer_text: "path difference = n lambda for constructive interference",
        answer_object_keys: [],
        time_spent_seconds: 60,
        hints_used: 0,
        missing_keywords: [],
        gap_category: "none",
        appeal_history: [],
        created_at: new Date().toISOString(),
      };

      const res = await gradeStructuredQuestion({
        userId,
        paperCode: "9702/22/M/J/26",
        question,
        response,
      });

      expect(res.earned_marks).toBe(3);
      expect(res.model_used).toBe("gemini-2.5-flash");
    } finally {
      if (prevGrader === undefined) {
        delete process.env.GEMINI_MODEL_GRADER;
      } else {
        process.env.GEMINI_MODEL_GRADER = prevGrader;
      }
    }
  }, 15000);
});
