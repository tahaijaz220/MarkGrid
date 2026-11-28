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
import type { AnalyticsDashboardDto, MistakeVaultDto } from "../services/analyticsService.js";

describe("Phase 6 Analytics & Mistake Vault API (/api/analytics, /api/vault)", () => {
  const userId = "phase6-analytics-user";
  const token = `Bearer test-token-user-${userId}`;
  const otherUserId = "phase6-other-user";

  const physPaperId = "11111111-1111-4111-8111-111111111111";
  const mathPaperId = "22222222-2222-4222-8222-222222222222";
  const otherPaperId = "33333333-3333-4333-8333-333333333333";

  beforeEach(() => {
    devSubjectsStore.clear();
    devPapersStore.clear();
    devQuestionsStore.clear();
    devAttemptsStore.clear();
    devResponsesStore.clear();

    const subjects: SubjectRecord[] = [
      {
        id: "sub-9702",
        user_id: userId,
        code: "9702",
        name: "Physics",
        syllabus_topics: ["Kinematics", "Electric Fields"],
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
      },
      {
        id: "sub-9709",
        user_id: userId,
        code: "9709",
        name: "Mathematics",
        syllabus_topics: ["Integration"],
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
      },
    ];
    devSubjectsStore.set(userId, subjects);

    const physPaper: PaperRecord = {
      id: physPaperId,
      user_id: userId,
      subject_id: "9702",
      paper_code: "9702/42/M/J/25",
      paper_type: "structured",
      year: 2025,
      session: "m_j",
      variant: "42",
      total_marks: 10,
      duration_minutes: 60,
      qp_object_key: `${userId}/papers/${physPaperId}/qp.pdf`,
      ms_object_key: `${userId}/papers/${physPaperId}/ms.pdf`,
      grade_thresholds: { "A*": 8, A: 7 },
      parsed_status: "parsed",
      created_at: "2026-11-10T09:00:00Z",
      updated_at: "2026-11-10T09:00:00Z",
    };

    const mathPaper: PaperRecord = {
      id: mathPaperId,
      user_id: userId,
      subject_id: "9709",
      paper_code: "9709/32/O/N/25",
      paper_type: "structured",
      year: 2025,
      session: "o_n",
      variant: "32",
      total_marks: 10,
      duration_minutes: 60,
      qp_object_key: `${userId}/papers/${mathPaperId}/qp.pdf`,
      ms_object_key: `${userId}/papers/${mathPaperId}/ms.pdf`,
      grade_thresholds: { "A*": 9, A: 8 },
      parsed_status: "parsed",
      created_at: "2026-11-15T09:00:00Z",
      updated_at: "2026-11-15T09:00:00Z",
    };

    const otherPaper: PaperRecord = {
      ...physPaper,
      id: otherPaperId,
      user_id: otherUserId,
      paper_code: "9702/22/M/J/25",
    };

    devPapersStore.set(userId, [physPaper, mathPaper]);
    devPapersStore.set(otherUserId, [otherPaper]);

    const physQ1: QuestionRecord = {
      id: "q-phys-1",
      paper_id: physPaperId,
      question_number: "1(a)",
      page_numbers: [2],
      max_marks: 4,
      topic_tag: "Electric Fields",
      ms_text: "Work done per unit positive charge in bringing small test charge from infinity.",
      ms_keywords: ["unit positive charge", "infinity"],
      ms_mark_codes: ["B1", "B1"],
      er_commentary: "Students frequently omit 'unit positive' test charge.",
      order_index: 0,
      created_at: "2026-11-10T09:00:00Z",
    };

    const physQ2: QuestionRecord = {
      id: "q-phys-2",
      paper_id: physPaperId,
      question_number: "2(b)",
      page_numbers: [3],
      max_marks: 6,
      topic_tag: "Kinematics",
      ms_text: "v^2 = u^2 + 2as; A1 14.0 m s^-1.",
      ms_keywords: ["constant acceleration"],
      ms_mark_codes: ["C1", "A1"],
      order_index: 1,
      created_at: "2026-11-10T09:00:00Z",
    };

    const mathQ1: QuestionRecord = {
      id: "q-math-1",
      paper_id: mathPaperId,
      question_number: "3(a)",
      page_numbers: [4],
      max_marks: 10,
      topic_tag: "Integration",
      ms_text: "Apply integration by parts twice and evaluate definite limits.",
      ms_keywords: ["integration by parts", "constant of integration"],
      ms_mark_codes: ["M1", "A1"],
      order_index: 0,
      created_at: "2026-11-15T09:00:00Z",
    };

    const otherQ1: QuestionRecord = {
      ...physQ1,
      id: "q-other-1",
      paper_id: otherPaperId,
      topic_tag: "Secret Other Topic",
    };

    devQuestionsStore.set(physPaperId, [physQ1, physQ2]);
    devQuestionsStore.set(mathPaperId, [mathQ1]);
    devQuestionsStore.set(otherPaperId, [otherQ1]);

    // Attempt 1 (Physics): Q1 earned 1/4 (-3 missing_keyword), Q2 earned 5/6 (-1 unit_sigfig) => 6/10 (60%)
    const att1: AttemptRecord = {
      id: "att-phys-1",
      paper_id: physPaperId,
      user_id: userId,
      status: "graded",
      started_at: "2026-11-11T10:00:00Z",
      submitted_at: "2026-11-11T11:00:00Z",
      total_score: 6,
      max_score: 10,
      predicted_grade: "B",
      created_at: "2026-11-11T10:00:00Z",
    };

    // Attempt 2 (Mathematics): Q1 earned 8/10 (-2 arithmetic_algebra) => 8/10 (80%)
    const att2: AttemptRecord = {
      id: "att-math-1",
      paper_id: mathPaperId,
      user_id: userId,
      status: "graded",
      started_at: "2026-11-18T10:00:00Z",
      submitted_at: "2026-11-18T11:00:00Z",
      total_score: 8,
      max_score: 10,
      predicted_grade: "A",
      created_at: "2026-11-18T10:00:00Z",
    };

    const otherAtt: AttemptRecord = {
      id: "att-other-1",
      paper_id: otherPaperId,
      user_id: otherUserId,
      status: "graded",
      started_at: "2026-11-12T10:00:00Z",
      submitted_at: "2026-11-12T11:00:00Z",
      total_score: 0,
      max_score: 4,
      predicted_grade: "U",
      created_at: "2026-11-12T10:00:00Z",
    };

    devAttemptsStore.set(userId, [att1, att2]);
    devAttemptsStore.set(otherUserId, [otherAtt]);

    const respPhys1: QuestionResponseRecord = {
      id: "resp-phys-1",
      attempt_id: att1.id,
      question_id: physQ1.id,
      input_mode: "typed",
      answer_text: "Work done per charge from far away.",
      answer_object_keys: [`${userId}/attempts/${att1.id}/q1.png`],
      is_flagged: false,
      time_spent_seconds: 120,
      hints_used: 0,
      earned_marks: 1,
      mark_breakdown: {
        matched_keywords: ["infinity"],
        mark_items: [
          { code: "B1", earned: 1, max: 2, status: "partial", reason: "Mentioned distance from infinity." },
          { code: "B1", earned: 0, max: 2, status: "missed", reason: "Missing 'unit positive charge'." },
        ],
      },
      missing_keywords: ["unit positive charge"],
      gap_category: "missing_keyword",
      feedback_text: "State unit positive test charge explicitly.",
      examiner_trap_note: "Students frequently omit 'unit positive' test charge.",
      appeal_history: [],
      created_at: "2026-11-11T11:01:00Z",
    };

    const respPhys2: QuestionResponseRecord = {
      id: "resp-phys-2",
      attempt_id: att1.id,
      question_id: physQ2.id,
      input_mode: "canvas",
      answer_text: "14 m/s",
      answer_object_keys: [],
      is_flagged: false,
      time_spent_seconds: 90,
      hints_used: 0,
      earned_marks: 5,
      mark_breakdown: null,
      missing_keywords: [],
      gap_category: "unit_sigfig",
      feedback_text: "Give speed to 3 significant figures (14.0).",
      appeal_history: [],
      created_at: "2026-11-11T11:01:00Z",
    };

    const respMath1: QuestionResponseRecord = {
      id: "resp-math-1",
      attempt_id: att2.id,
      question_id: mathQ1.id,
      input_mode: "typed",
      answer_text: "Applied by parts, sign slip on final term.",
      answer_object_keys: [],
      is_flagged: false,
      time_spent_seconds: 240,
      hints_used: 0,
      earned_marks: 8,
      mark_breakdown: null,
      missing_keywords: [],
      gap_category: "arithmetic_algebra",
      feedback_text: "Sign error when subtracting second integral.",
      appeal_history: [],
      created_at: "2026-11-18T11:01:00Z",
    };

    const respOther1: QuestionResponseRecord = {
      ...respPhys1,
      id: "resp-other-1",
      attempt_id: otherAtt.id,
      question_id: otherQ1.id,
      earned_marks: 0,
      gap_category: "conceptual",
    };

    devResponsesStore.set(att1.id, [respPhys1, respPhys2]);
    devResponsesStore.set(att2.id, [respMath1]);
    devResponsesStore.set(otherAtt.id, [respOther1]);
  });

  it("computes exact Analytics metrics across two attempts and supports subject filtering", async () => {
    const resAll = await app.request("/api/analytics?subject=all", {
      headers: { Authorization: token },
    });
    expect(resAll.status).toBe(200);
    const allBody = (await resAll.json()) as AnalyticsDashboardDto;

    // 2 attempts: Physics (6/10 = 60%) and Maths (8/10 = 80%) => total 14/20 = 70%, total lost = 6
    expect(allBody.summary.gradedAttemptsCount).toBe(2);
    expect(allBody.summary.averagePct).toBe(70);
    expect(allBody.summary.totalMarksLost).toBe(6);
    expect(allBody.summary.dominantGapCategory).toBe("missing_keyword");

    // Chronological trend
    expect(allBody.scoreTrend).toHaveLength(2);
    expect(allBody.scoreTrend[0]?.paperCode).toBe("9702/42/M/J/25");
    expect(allBody.scoreTrend[0]?.scorePct).toBe(60);
    expect(allBody.scoreTrend[1]?.paperCode).toBe("9709/32/O/N/25");
    expect(allBody.scoreTrend[1]?.scorePct).toBe(80);

    // Gap breakdown ranked descending: missing_keyword (3), arithmetic_algebra (2), unit_sigfig (1)
    expect(allBody.gapBreakdown.map((g) => [g.gapCategory, g.marksLost])).toEqual([
      ["missing_keyword", 3],
      ["arithmetic_algebra", 2],
      ["unit_sigfig", 1],
    ]);

    // Weakest topics sorted by lowest accuracy %:
    // Electric Fields: 1/4 = 25%, Integration: 8/10 = 80%, Kinematics: 5/6 = 83.3%
    expect(allBody.weakestTopics.map((t) => [t.topicTag, t.accuracyPct])).toEqual([
      ["Electric Fields", 25],
      ["Integration", 80],
      ["Kinematics", 83.3],
    ]);

    // Subject filter: 9702 Physics only (6/10, A* = 80%, A = 70%)
    const resPhys = await app.request("/api/analytics?subject=9702", {
      headers: { Authorization: token },
    });
    expect(resPhys.status).toBe(200);
    const physBody = (await resPhys.json()) as AnalyticsDashboardDto;

    expect(physBody.summary.gradedAttemptsCount).toBe(1);
    expect(physBody.summary.averagePct).toBe(60);
    expect(physBody.summary.totalMarksLost).toBe(4);
    expect(physBody.thresholds).toEqual({ aStarPct: 80, aPct: 70 });
    expect(physBody.weakestTopics.map((t) => t.topicTag)).toEqual([
      "Electric Fields",
      "Kinematics",
    ]);
  });

  it("filters Mistake Vault accurately by subject, topic, gap, and search query without cross-user leaks", async () => {
    const resAll = await app.request("/api/vault", {
      headers: { Authorization: token },
    });
    expect(resAll.status).toBe(200);
    const allVault = (await resAll.json()) as MistakeVaultDto;

    expect(allVault.facets.totalMistakes).toBe(3);
    expect(allVault.facets.totalMarksLost).toBe(6);
    expect(allVault.mistakes.some((m) => m.topicTag === "Secret Other Topic")).toBe(false);

    // Filter by topic=Integration
    const resTopic = await app.request("/api/vault?topic=Integration", {
      headers: { Authorization: token },
    });
    const topicVault = (await resTopic.json()) as MistakeVaultDto;
    expect(topicVault.facets.totalMistakes).toBe(1);
    expect(topicVault.mistakes[0]?.paperCode).toBe("9709/32/O/N/25");
    expect(topicVault.mistakes[0]?.marksLost).toBe(2);

    // Filter by gap=missing_keyword
    const resGap = await app.request("/api/vault?gap=missing_keyword", {
      headers: { Authorization: token },
    });
    const gapVault = (await resGap.json()) as MistakeVaultDto;
    expect(gapVault.facets.totalMistakes).toBe(1);
    expect(gapVault.mistakes[0]?.topicTag).toBe("Electric Fields");
    expect(gapVault.mistakes[0]?.examinerTrapNote).toContain("unit positive");

    // Search by keyword "significant figures"
    const resSearch = await app.request("/api/vault?q=significant%20figures", {
      headers: { Authorization: token },
    });
    const searchVault = (await resSearch.json()) as MistakeVaultDto;
    expect(searchVault.facets.totalMistakes).toBe(1);
    expect(searchVault.mistakes[0]?.topicTag).toBe("Kinematics");
  });
});
