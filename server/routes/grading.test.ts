import { describe, it, expect, beforeEach, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { app } from "../app.js";
import { setGeminiClientForTesting } from "../lib/geminiClient.js";
import { setR2MediaFetcherForTesting } from "../services/r2MediaService.js";
import { devPapersStore, devQuestionsStore, type PaperRecord, type QuestionRecord } from "./papers.js";
import { devAttemptsStore, devResponsesStore, type AttemptRecord, type QuestionResponseRecord } from "./attempts.js";
import { devUsageLogsStore } from "../repositories/gradingRepository.js";

describe("Phase 4 Grading SSE & Appeal Routes", () => {
  const userId = "phase4-user";
  const token = `Bearer test-token-user-${userId}`;
  const paperId = "p4-paper-9709";
  const attemptId = "p4-attempt-01";
  const q1Id = "p4-q1";
  const q2Id = "p4-q2";

  beforeEach(() => {
    devPapersStore.clear();
    devQuestionsStore.clear();
    devAttemptsStore.clear();
    devResponsesStore.clear();
    devUsageLogsStore.clear();
    setGeminiClientForTesting(null);
    setR2MediaFetcherForTesting(null);

    const paper: PaperRecord = {
      id: paperId,
      user_id: userId,
      subject_id: "9709",
      paper_code: "9709/32/O/N/24",
      paper_type: "structured",
      year: 2024,
      session: "o_n",
      variant: "32",
      total_marks: 10,
      duration_minutes: 30,
      qp_object_key: `${userId}/papers/${paperId}/qp.pdf`,
      ms_object_key: `${userId}/papers/${paperId}/ms.pdf`,
      grade_thresholds: { "A*": 9, A: 7, B: 5 },
      parsed_status: "parsed",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    devPapersStore.set(userId, [paper]);

    const questions: QuestionRecord[] = [
      {
        id: q1Id,
        paper_id: paperId,
        question_number: "1(a)",
        page_numbers: [1],
        max_marks: 5,
        topic_tag: "Integration",
        ms_text: "M1 integration by parts; A1 exact result; B1 constant/limits.",
        ms_keywords: ["integration by parts"],
        ms_mark_codes: ["M1", "A1", "B1"],
        order_index: 0,
        created_at: new Date().toISOString(),
      },
      {
        id: q2Id,
        paper_id: paperId,
        question_number: "2(b)",
        page_numbers: [2],
        max_marks: 5,
        topic_tag: "Differential Equations",
        ms_text: "M1 separate variables; A1 integrate correctly.",
        ms_keywords: ["separate variables"],
        ms_mark_codes: ["M1", "A1"],
        order_index: 1,
        created_at: new Date().toISOString(),
      },
    ];
    devQuestionsStore.set(paperId, questions);

    const attempt: AttemptRecord = {
      id: attemptId,
      user_id: userId,
      paper_id: paperId,
      status: "in_progress",
      started_at: new Date().toISOString(),
      max_score: 10,
      created_at: new Date().toISOString(),
    };
    devAttemptsStore.set(userId, [attempt]);

    const r1: QuestionResponseRecord = {
      id: "resp-q1",
      attempt_id: attemptId,
      question_id: q1Id,
      input_mode: "canvas",
      answer_text: "I applied integration by parts u = x, dv = e^x dx",
      answer_object_keys: [`${userId}/answers/${attemptId}/${q1Id}/handwriting.webp`],
      time_spent_seconds: 180,
      hints_used: 0,
      missing_keywords: [],
      gap_category: "none",
      appeal_history: [],
      created_at: new Date().toISOString(),
    };

    const r2: QuestionResponseRecord = {
      id: "resp-q2",
      attempt_id: attemptId,
      question_id: q2Id,
      input_mode: "typed",
      answer_text: "dy/dx = ky -> ln(y) = kx + c",
      answer_object_keys: [],
      time_spent_seconds: 140,
      hints_used: 0,
      missing_keywords: [],
      gap_category: "none",
      appeal_history: [],
      created_at: new Date().toISOString(),
    };
    devResponsesStore.set(attemptId, [r1, r2]);
  });

  it("streams SSE grading progress via POST /api/attempts/:id/grade and calculates totals + logs", async () => {
    setR2MediaFetcherForTesting(async () => ({
      bytes: new Uint8Array([1, 2, 3, 4]),
      mimeType: "image/webp",
    }));

    let callCounter = 0;
    const generateMock = vi.fn().mockImplementation(async (args: { model: string; contents: Array<{ parts: Array<{ text?: string }> }> }) => {
      callCounter += 1;
      const textPrompt = args.contents[0]?.parts[0]?.text ?? "";
      // Diagnostic summary call (uses GEMINI_MODEL_LITE)
      if (textPrompt.includes("Principal Cambridge A-Level Academic Coach")) {
        return {
          text: JSON.stringify({
            bullets: [
              "Q1(a) Integration: review upper limit substitution to recover 2 A-marks.",
              "Q2(b) Differential Equations: explicitly state 'separate variables' for C1 credit.",
              "Maintain current 72s/mark pace across Paper 3 structured algebra.",
            ],
          }),
          usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 90 },
        };
      }

      // Structured grading calls
      if (textPrompt.includes("Question: 1(a)")) {
        return {
          text: JSON.stringify({
            mark_items: [
              { code: "M1", earned: 2, max: 2, status: "earned", reason: "Integration by parts used." },
              { code: "A1", earned: 1, max: 3, status: "partial", reason: "Sign slip on evaluation." },
            ],
            earned_marks: 3,
            matched_keywords: ["integration by parts"],
            missing_keywords: [],
            gap_category: "arithmetic_algebra",
            feedback_text: "Good method, minor sign error in final limit evaluation.",
            examiner_trap_note: null,
          }),
          usageMetadata: { promptTokenCount: 700, candidatesTokenCount: 120 },
        };
      }

      return {
        text: JSON.stringify({
          mark_items: [
            { code: "M1", earned: 2, max: 2, status: "earned", reason: "Variables separated." },
            { code: "A1", earned: 2, max: 3, status: "partial", reason: "Missing constant simplification." },
          ],
          earned_marks: 4,
          matched_keywords: [],
          missing_keywords: ["separate variables"],
          gap_category: "missing_keyword",
          feedback_text: "Correct integration step; state variable separation explicitly.",
          examiner_trap_note: null,
        }),
        usageMetadata: { promptTokenCount: 450, candidatesTokenCount: 110 },
      };
    });

    setGeminiClientForTesting({
      models: { generateContent: generateMock },
    } as unknown as GoogleGenAI);

    const res = await app.request(`/api/attempts/${attemptId}/grade`, {
      method: "POST",
      headers: { Authorization: token },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");

    const rawStream = await res.text();
    expect(rawStream).toContain("event: start");
    expect(rawStream).toContain("event: progress");
    expect(rawStream).toContain("event: complete");
    expect(rawStream).toContain("Grading Q");
    expect(callCounter).toBe(3);

    // Check attempt & responses persisted with Grade A (7/10, 2 marks off A*)
    const getRes = await app.request(`/api/attempts/${attemptId}`, {
      headers: { Authorization: token },
    });
    const getData = (await getRes.json()) as {
      attempt: {
        status: string;
        total_score: number;
        predicted_grade: string;
        paper_insight_summary: { boundarySummary: string; actionPlanBullets: string[] };
      };
      responses: Array<{ id: string; earned_marks: number; missing_keywords: string[] }>;
    };

    expect(getData.attempt.status).toBe("graded");
    expect(getData.attempt.total_score).toBe(7);
    expect(getData.attempt.predicted_grade).toBe("A");
    expect(getData.attempt.paper_insight_summary.boundarySummary).toBe("7/10 - Grade A (2 marks off A*)");
    expect(getData.attempt.paper_insight_summary.actionPlanBullets).toHaveLength(3);

    // Check usage logs recorded all 3 calls
    const usageLogs = devUsageLogsStore.get(userId) ?? [];
    expect(usageLogs).toHaveLength(3);

    // Now test Appeal / Re-Check via POST /api/responses/:id/appeal using GEMINI_MODEL_APPEAL
    const appealMock = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        mark_items: [
          { code: "M1", earned: 2, max: 2, status: "earned", reason: "Integration by parts used." },
          { code: "A1", earned: 3, max: 3, status: "earned", reason: "Sign verified in handwritten script." },
        ],
        earned_marks: 5,
        matched_keywords: ["integration by parts"],
        missing_keywords: [],
        gap_category: "none",
        feedback_text: "Re-evaluated handwritten working: full marks awarded.",
        examiner_trap_note: null,
        appeal_decision: "upheld",
        appeal_rationale: "Line 2 integration by parts sign is accurate on closer inspection.",
      }),
      usageMetadata: { promptTokenCount: 820, candidatesTokenCount: 150 },
    });

    setGeminiClientForTesting({
      models: { generateContent: appealMock },
    } as unknown as GoogleGenAI);

    const appealRes = await app.request("/api/responses/resp-q1/appeal", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: token,
      },
      body: JSON.stringify({
        disputeNote: "I used integration by parts in line 2 and the negative sign canceled out.",
      }),
    });

    expect(appealRes.status).toBe(200);
    const appealBody = (await appealRes.json()) as {
      response: {
        earned_marks: number;
        model_used: string;
        appeal_history: Array<{ decision: string; previous_marks: number; new_marks: number }>;
      };
      attempt: {
        total_score: number;
        predicted_grade: string;
      };
    };

    expect(appealBody.response.earned_marks).toBe(5);
    expect(appealBody.response.model_used).toBe("gemini-3.5-flash");
    expect(appealBody.response.appeal_history).toHaveLength(1);
    expect(appealBody.response.appeal_history[0]?.decision).toBe("upheld");
    expect(appealBody.response.appeal_history[0]?.previous_marks).toBe(3);
    expect(appealBody.attempt.total_score).toBe(9);
    expect(appealBody.attempt.predicted_grade).toBe("A*");

    // Verify appeal call routed to gemini-3.5-flash
    const appealCallModel = (appealMock.mock.calls[0]?.[0] as { model: string }).model;
    expect(appealCallModel).toBe("gemini-3.5-flash");
  });

  it("returns 403 FORBIDDEN when grading an attempt containing cross-user R2 answer keys", async () => {
    const responses = devResponsesStore.get(attemptId) ?? [];
    responses[0] = {
      ...responses[0]!,
      answer_object_keys: ["another-user/answers/att/q/stolen.webp"],
    };
    devResponsesStore.set(attemptId, responses);

    const res = await app.request(`/api/attempts/${attemptId}/grade`, {
      method: "POST",
      headers: { Authorization: token },
    });

    expect(res.status).toBe(403);
    const errBody = (await res.json()) as { error: { code: string } };
    expect(errBody.error.code).toBe("FORBIDDEN");
  });

  it("returns 404 when appealing another user's response", async () => {
    const res = await app.request("/api/responses/resp-q1/appeal", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer test-token-user-intruder",
      },
      body: JSON.stringify({ disputeNote: "Please upgrade my score" }),
    });

    expect(res.status).toBe(404);
  });
});
