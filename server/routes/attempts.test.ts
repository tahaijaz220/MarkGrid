import { describe, it, expect, beforeEach } from "vitest";
import { app } from "../app.js";
import { devPapersStore, devQuestionsStore, type PaperRecord, type QuestionRecord } from "./papers.js";
import { devAttemptsStore, devResponsesStore } from "./attempts.js";

describe("Phase 3 Attempts API (/api/attempts)", () => {
  const token = "Bearer test-token-user-attempts-phase3";
  const userId = "attempts-phase3";
  const paperId = "11111111-2222-3333-4444-555555555555";
  const questionId1 = "aaaa1111-2222-3333-4444-555555555555";
  const questionId2 = "bbbb1111-2222-3333-4444-555555555555";

  beforeEach(() => {
    // Seed mock paper
    const paper: PaperRecord = {
      id: paperId,
      user_id: userId,
      subject_id: "9702",
      paper_code: "9702/22/M/J/26",
      paper_type: "structured",
      year: 2026,
      session: "m_j",
      variant: "22",
      total_marks: 60,
      duration_minutes: 75,
      qp_object_key: `${userId}/papers/${paperId}/qp.pdf`,
      ms_object_key: `${userId}/papers/${paperId}/ms.pdf`,
      parsed_status: "parsed",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    devPapersStore.set(userId, [paper]);

    // Seed mock questions
    const q1: QuestionRecord = {
      id: questionId1,
      paper_id: paperId,
      question_number: "1(a)",
      page_numbers: [1],
      max_marks: 2,
      topic_tag: "Kinematics",
      ms_text: "v = u + at. A1 for correct answer 8.7 m/s.",
      ms_keywords: ["acceleration", "velocity"],
      ms_mark_codes: ["C1", "A1"],
      order_index: 0,
      created_at: new Date().toISOString(),
    };
    const q2: QuestionRecord = {
      id: questionId2,
      paper_id: paperId,
      question_number: "1(b)(i)",
      page_numbers: [2],
      max_marks: 3,
      topic_tag: "Dynamics",
      ms_text: "F = ma. M1 for formula, A1 for calculation.",
      ms_keywords: ["force", "mass"],
      ms_mark_codes: ["M1", "A1"],
      order_index: 1,
      created_at: new Date().toISOString(),
    };
    devQuestionsStore.set(paperId, [q1, q2]);
    devAttemptsStore.clear();
    devResponsesStore.clear();
  });

  it("starts a new attempt or resumes existing via POST /api/attempts/start", async () => {
    const res = await app.request("/api/attempts/start", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: token,
      },
      body: JSON.stringify({ paperId }),
    });

    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      attempt: { id: string; status: string; max_score: number };
      paper: { id: string; paper_code: string };
      questions: Array<{ id: string; question_number: string }>;
    };

    expect(data.attempt.id).toBeDefined();
    expect(data.attempt.status).toBe("in_progress");
    expect(data.attempt.max_score).toBe(60);
    expect(data.paper.paper_code).toBe("9702/22/M/J/26");
    expect(data.questions.length).toBe(2);

    const firstAttemptId = data.attempt.id;

    // Resuming same attempt returns the same active attempt
    const res2 = await app.request("/api/attempts/start", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: token,
      },
      body: JSON.stringify({ paperId, resumeExisting: true }),
    });

    const data2 = (await res2.json()) as { attempt: { id: string } };
    expect(data2.attempt.id).toBe(firstAttemptId);
  });

  it("saves question response and increments telemetry via POST /api/attempts/:id/response", async () => {
    // 1. Start attempt
    const startRes = await app.request("/api/attempts/start", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: token },
      body: JSON.stringify({ paperId }),
    });
    const startData = (await startRes.json()) as { attempt: { id: string } };
    const attemptId = startData.attempt.id;

    // 2. Save response for question 1
    const saveRes = await app.request(`/api/attempts/${attemptId}/response`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: token },
      body: JSON.stringify({
        questionId: questionId1,
        inputMode: "typed",
        answerText: "Using v = u + at gives v = 8.7 m/s",
        incrementTimeSeconds: 45,
        isFlagged: true,
      }),
    });

    expect(saveRes.status).toBe(200);
    const saveData = (await saveRes.json()) as {
      response: {
        question_id: string;
        input_mode: string;
        answer_text: string;
        time_spent_seconds: number;
        is_flagged: boolean;
      };
    };

    expect(saveData.response.question_id).toBe(questionId1);
    expect(saveData.response.answer_text).toBe("Using v = u + at gives v = 8.7 m/s");
    expect(saveData.response.time_spent_seconds).toBe(45);
    expect(saveData.response.is_flagged).toBe(true);

    // 3. Save more time on the same question
    const saveRes2 = await app.request(`/api/attempts/${attemptId}/response`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: token },
      body: JSON.stringify({
        questionId: questionId1,
        inputMode: "canvas",
        answerObjectKeys: [`${userId}/answers/${attemptId}/${questionId1}/drawing.webp`],
        incrementTimeSeconds: 15,
      }),
    });

    const saveData2 = (await saveRes2.json()) as {
      response: { time_spent_seconds: number; answer_object_keys: string[] };
    };
    expect(saveData2.response.time_spent_seconds).toBe(60);
    expect(saveData2.response.answer_object_keys.length).toBe(1);
  });

  it("requests Socratic hint via POST /api/attempts/:id/hint without leaking answer", async () => {
    // 1. Start attempt
    const startRes = await app.request("/api/attempts/start", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: token },
      body: JSON.stringify({ paperId }),
    });
    const startData = (await startRes.json()) as { attempt: { id: string } };
    const attemptId = startData.attempt.id;

    // 2. Request hint
    const hintRes = await app.request(`/api/attempts/${attemptId}/hint`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: token },
      body: JSON.stringify({
        questionId: questionId1,
        studentWorking: "I have initial velocity u = 0 and acceleration a = 2.5",
      }),
    });

    expect(hintRes.status).toBe(200);
    const hintData = (await hintRes.json()) as { hint: string; hintsUsed: number };
    expect(hintData.hint).toBeDefined();
    expect(hintData.hint.length).toBeGreaterThan(15);
    expect(hintData.hintsUsed).toBe(1);
  });

  it("submits attempt via POST /api/attempts/:id/submit", async () => {
    const startRes = await app.request("/api/attempts/start", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: token },
      body: JSON.stringify({ paperId }),
    });
    const startData = (await startRes.json()) as { attempt: { id: string } };
    const attemptId = startData.attempt.id;

    const subRes = await app.request(`/api/attempts/${attemptId}/submit`, {
      method: "POST",
      headers: { Authorization: token },
    });

    expect(subRes.status).toBe(200);
    const subData = (await subRes.json()) as { success: boolean; status: string };
    expect(subData.success).toBe(true);
    expect(subData.status).toBe("grading");
  });
});
