import { describe, it, expect, beforeEach } from "vitest";
import { app } from "../app.js";
import { devSubjectsStore, type SubjectRecord } from "./subjects.js";
import {
  devPapersStore,
  devQuestionsStore,
  type PaperRecord,
  type QuestionRecord,
} from "./papers.js";
import {
  devAttemptsStore,
  devResponsesStore,
  type AttemptRecord,
  type QuestionResponseRecord,
} from "./attempts.js";
import { devRedemptionStore } from "../repositories/redemptionRepository.js";
import { runAttemptGradingPipeline } from "../services/gradingPipeline.js";
import { evaluateRetryProgression, type RedemptionQueueListDto, type RedemptionRetryResultDto } from "../services/redemptionService.js";

describe("Phase 7 Spaced-Repetition Redemption Queue (/api/redemption)", () => {
  const userId = "phase7-redemption-user";
  const token = `Bearer test-token-user-${userId}`;
  const otherToken = "Bearer test-token-user-phase7-other-user";

  const paperId = "11111111-1111-4111-8111-777777777777";
  const attemptId = "22222222-2222-4222-8222-777777777777";
  const qWeakId = "33333333-3333-4333-8333-777777777771";
  const qStrongId = "33333333-3333-4333-8333-777777777772";

  beforeEach(() => {
    devSubjectsStore.clear();
    devPapersStore.clear();
    devQuestionsStore.clear();
    devAttemptsStore.clear();
    devResponsesStore.clear();
    devRedemptionStore.clear();

    const subject: SubjectRecord = {
      id: "sub-9702",
      user_id: userId,
      code: "9702",
      name: "Physics",
      syllabus_topics: ["Kinematics", "Waves"],
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
    };
    devSubjectsStore.set(userId, [subject]);

    const paper: PaperRecord = {
      id: paperId,
      user_id: userId,
      subject_id: "9702",
      paper_code: "9702/12/M/J/25",
      paper_type: "mcq",
      year: 2025,
      session: "m_j",
      variant: "12",
      total_marks: 2,
      duration_minutes: 30,
      qp_object_key: `${userId}/papers/${paperId}/qp.pdf`,
      ms_object_key: `${userId}/papers/${paperId}/ms.pdf`,
      parsed_status: "parsed",
      created_at: "2026-11-10T09:00:00Z",
      updated_at: "2026-11-10T09:00:00Z",
    };
    devPapersStore.set(userId, [paper]);

    const qWeak: QuestionRecord = {
      id: qWeakId,
      paper_id: paperId,
      question_number: "1",
      page_numbers: [2],
      max_marks: 1,
      topic_tag: "Kinematics",
      ms_text: "Key is C: constant downward acceleration g.",
      ms_keywords: ["acceleration"],
      ms_mark_codes: ["B1"],
      mcq_correct_option: "C",
      order_index: 0,
      created_at: "2026-11-10T09:00:00Z",
    };

    const qStrong: QuestionRecord = {
      id: qStrongId,
      paper_id: paperId,
      question_number: "2",
      page_numbers: [2],
      max_marks: 1,
      topic_tag: "Waves",
      ms_text: "Key is B: transverse waves oscillate perpendicular.",
      ms_keywords: ["perpendicular"],
      ms_mark_codes: ["B1"],
      mcq_correct_option: "B",
      order_index: 1,
      created_at: "2026-11-10T09:00:00Z",
    };

    devQuestionsStore.set(paperId, [qWeak, qStrong]);

    const attempt: AttemptRecord = {
      id: attemptId,
      user_id: userId,
      paper_id: paperId,
      status: "in_progress",
      started_at: "2026-11-20T10:00:00Z",
      max_score: 2,
      created_at: "2026-11-20T10:00:00Z",
    };
    devAttemptsStore.set(userId, [attempt]);

    const respWeak: QuestionResponseRecord = {
      id: "resp-weak",
      attempt_id: attemptId,
      question_id: qWeakId,
      input_mode: "mcq",
      answer_text: "A", // Wrong! -> 0/1 (0% < 70%)
      answer_object_keys: [],
      time_spent_seconds: 30,
      hints_used: 0,
      missing_keywords: [],
      gap_category: "none",
      appeal_history: [],
      created_at: "2026-11-20T10:01:00Z",
    };

    const respStrong: QuestionResponseRecord = {
      id: "resp-strong",
      attempt_id: attemptId,
      question_id: qStrongId,
      input_mode: "mcq",
      answer_text: "B", // Right! -> 1/1 (100%)
      answer_object_keys: [],
      time_spent_seconds: 95,
      hints_used: 0,
      missing_keywords: [],
      gap_category: "none",
      appeal_history: [],
      created_at: "2026-11-20T10:02:00Z",
    };

    devResponsesStore.set(attemptId, [respWeak, respStrong]);
  });

  it("auto-clips sub-70% questions into Box 1 (2 days) on grading completion and strips spoilers from GET /api/redemption", async () => {
    const paper = devPapersStore.get(userId)![0]!;
    const questions = devQuestionsStore.get(paperId)!;
    const attempt = devAttemptsStore.get(userId)![0]!;
    const responses = devResponsesStore.get(attemptId)!;

    await runAttemptGradingPipeline({
      userId,
      attemptId,
      attempt,
      paper,
      questions,
      responses,
    });

    const listRes = await app.request("/api/redemption", {
      headers: { Authorization: token },
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as RedemptionQueueListDto;

    // Only Q1 (<70%) was auto-clipped; Q2 (100%) was NOT auto-clipped
    expect(listBody.items).toHaveLength(1);
    expect(listBody.items[0]?.questionId).toBe(qWeakId);
    expect(listBody.items[0]?.boxLevel).toBe(1);
    expect(listBody.items[0]?.mastered).toBe(false);
    expect(listBody.items[0]?.lastScorePct).toBe(0);

    // Next review scheduled ~2 days ahead
    const deltaDays =
      (new Date(listBody.items[0]!.nextReviewAt).getTime() - Date.now()) /
      (24 * 60 * 60 * 1000);
    expect(deltaDays).toBeGreaterThan(1.9);
    expect(deltaDays).toBeLessThan(2.1);

    // Blank practice payload must NEVER leak prior answerText, msText, or feedbackText
    const rawJson = JSON.stringify(listBody);
    expect(rawJson).not.toContain("constant downward acceleration g");
    expect(rawJson).not.toContain("resp-weak");
  });

  it("supports manual enqueue (including 100% questions), blocks cross-user access, and advances Leitner boxes on blank retry", async () => {
    // Manual enqueue for 100% question
    const enqueueRes = await app.request("/api/redemption/enqueue", {
      method: "POST",
      headers: {
        Authorization: token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        questionId: qStrongId,
        responseId: "resp-strong",
      }),
    });
    expect(enqueueRes.status).toBe(201);
    const enqueueData = (await enqueueRes.json()) as {
      item: { id: string; boxLevel: number; isDue: boolean };
    };
    expect(enqueueData.item.boxLevel).toBe(1);
    expect(enqueueData.item.isDue).toBe(true);

    // Cross-user enqueue denied
    const crossRes = await app.request("/api/redemption/enqueue", {
      method: "POST",
      headers: {
        Authorization: otherToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ questionId: qStrongId }),
    });
    expect(crossRes.status).toBe(404);

    // Submit failing retry first (<70%) -> stays/resets Box 1
    const failRetryRes = await app.request(`/api/redemption/${enqueueData.item.id}/retry`, {
      method: "POST",
      headers: {
        Authorization: token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inputMode: "mcq",
        answerText: "D",
        timeSpentSeconds: 20,
      }),
    });
    expect(failRetryRes.status).toBe(200);
    const failBody = (await failRetryRes.json()) as RedemptionRetryResultDto;
    expect(failBody.progression.boxLevel).toBe(1);
    expect(failBody.progression.outcome).toBe("repeated");
    expect(failBody.progression.intervalDays).toBe(2);

    // Submit passing retry (>=85%) -> advances Box 1 -> Box 2 (5 days)
    const passRetry1 = await app.request(`/api/redemption/${enqueueData.item.id}/retry`, {
      method: "POST",
      headers: {
        Authorization: token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inputMode: "mcq",
        answerText: "B",
        timeSpentSeconds: 18,
      }),
    });
    expect(passRetry1.status).toBe(200);
    const pass1Body = (await passRetry1.json()) as RedemptionRetryResultDto;
    expect(pass1Body.progression.boxLevel).toBe(2);
    expect(pass1Body.progression.intervalDays).toBe(5);
    expect(pass1Body.progression.outcome).toBe("fixed");
    expect(pass1Body.progression.comparisonSummary).toContain("This time you fixed it");

    // Advance Box 2 -> Box 3 (12d) -> Box 4 (Mastered)
    const passRetry2 = await app.request(`/api/redemption/${enqueueData.item.id}/retry`, {
      method: "POST",
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify({ inputMode: "mcq", answerText: "B" }),
    });
    const pass2Body = (await passRetry2.json()) as RedemptionRetryResultDto;
    expect(pass2Body.progression.boxLevel).toBe(3);
    expect(pass2Body.progression.intervalDays).toBe(12);
    expect(pass2Body.progression.mastered).toBe(false);

    const passRetry3 = await app.request(`/api/redemption/${enqueueData.item.id}/retry`, {
      method: "POST",
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify({ inputMode: "mcq", answerText: "B" }),
    });
    const pass3Body = (await passRetry3.json()) as RedemptionRetryResultDto;
    expect(pass3Body.progression.boxLevel).toBe(4);
    expect(pass3Body.progression.mastered).toBe(true);
  });

  it("resets Box 3 to Box 1 (2 days) on <70% retry via pure Leitner evaluator", () => {
    const res = evaluateRetryProgression({
      currentBox: 3,
      previousGap: "missing_keyword",
      maxMarks: 4,
      earnedMarks: 2, // 50% < 70%
      newGap: "missing_keyword",
    });

    expect(res.boxLevel).toBe(1);
    expect(res.mastered).toBe(false);
    expect(res.intervalDays).toBe(2);
    expect(res.outcome).toBe("repeated");
    expect(res.comparisonSummary).toBe(
      "Last time you missed Missing Keyword -> This time you repeated it (50%).",
    );
  });
});
