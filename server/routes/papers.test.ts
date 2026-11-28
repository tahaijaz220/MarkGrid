import { describe, it, expect } from "vitest";
import { app } from "../app.js";

describe("Paper Ingestion and Management Routes", () => {
  const token = "Bearer test-token-user-teacher-smith";

  it("requires authentication for all paper endpoints", async () => {
    const res = await app.request("/api/papers");
    expect(res.status).toBe(401);

    const ingestRes = await app.request("/api/papers/ingest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(ingestRes.status).toBe(401);
  });

  it("ingests a structured past paper, calculates total marks, and creates questions", async () => {
    const payload = {
      subjectId: "sub-9702",
      paperCode: "9702/22/M/J/26",
      paperType: "structured",
      year: 2026,
      session: "m_j",
      variant: "22",
      durationMinutes: 75,
      qpObjectKey: "teacher-smith/papers/paper-1/qp.pdf",
      msObjectKey: "teacher-smith/papers/paper-1/ms.pdf",
      gradeThresholds: { A: 44, B: 38, C: 32, D: 26, E: 20 },
      qpTextPages: [
        "Page 1 Cover",
        "Question 1 (a) Define velocity. [1]\n(b) Calculate speed. [2]",
        "Question 2 (a) State Newton's first law. [2]",
      ],
      msTextPages: [
        "MS Cover",
        "1(a) rate of change of displacement B1 [1]\n1(b) v = d/t M1\nans = 12 m/s A1 [2]",
        "2(a) body remains at rest or constant velocity unless acted on by resultant force B2 [2]",
      ],
    };

    const res = await app.request("/api/papers/ingest", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: token,
      },
      body: JSON.stringify(payload),
    });

    expect(res.status).toBe(201);
    const data = (await res.json()) as {
      paper: { id: string; paper_code: string; total_marks: number };
      questions: Array<{ id: string; question_number: string; max_marks: number }>;
    };

    expect(data.paper.id).toBeDefined();
    expect(data.paper.paper_code).toBe("9702/22/M/J/26");
    expect(data.questions.length).toBeGreaterThanOrEqual(2);

    const paperId = data.paper.id;
    const firstQuestion = data.questions[0]!;

    // 2. Fetch paper details by ID
    const getRes = await app.request(`/api/papers/${paperId}`, {
      headers: { Authorization: token },
    });
    expect(getRes.status).toBe(200);
    const getData = (await getRes.json()) as {
      paper: { id: string };
      questions: Array<{ id: string }>;
    };
    expect(getData.paper.id).toBe(paperId);
    expect(getData.questions.length).toBe(data.questions.length);

    // 3. Manual Edit Override on a Question (PATCH)
    const patchRes = await app.request(`/api/papers/${paperId}/questions/${firstQuestion.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: token,
      },
      body: JSON.stringify({
        question_number: "1(a)(i)",
        max_marks: 3,
        topic_tag: "Kinematics Definition",
        ms_mark_codes: ["B1", "M1", "A1"],
      }),
    });

    expect(patchRes.status).toBe(200);
    const patchData = (await patchRes.json()) as {
      question: { question_number: string; max_marks: number; topic_tag: string };
    };
    expect(patchData.question.question_number).toBe("1(a)(i)");
    expect(patchData.question.max_marks).toBe(3);
    expect(patchData.question.topic_tag).toBe("Kinematics Definition");

    // 4. Delete paper
    const delRes = await app.request(`/api/papers/${paperId}`, {
      method: "DELETE",
      headers: { Authorization: token },
    });
    expect(delRes.status).toBe(200);
  });

  it("ingests an MCQ past paper with deterministic answer table", async () => {
    let mcqMs = "Question | Key\n";
    for (let i = 1; i <= 40; i++) {
      mcqMs += `${i}\tA\n`;
    }

    const payload = {
      subjectId: "sub-9702",
      paperCode: "9702/12/M/J/26",
      paperType: "mcq",
      year: 2026,
      session: "m_j",
      variant: "12",
      durationMinutes: 75,
      qpObjectKey: "teacher-smith/papers/paper-mcq/qp.pdf",
      msObjectKey: "teacher-smith/papers/paper-mcq/ms.pdf",
      qpTextPages: ["Cover", "Questions 1-40"],
      msTextPages: [mcqMs],
    };

    const res = await app.request("/api/papers/ingest", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: token,
      },
      body: JSON.stringify(payload),
    });

    expect(res.status).toBe(201);
    const data = (await res.json()) as {
      paper: { paper_type: string; total_marks: number };
      questions: Array<{ question_number: string; mcq_correct_option: string }>;
    };

    expect(data.paper.paper_type).toBe("mcq");
    expect(data.paper.total_marks).toBe(40);
    expect(data.questions.length).toBe(40);
    expect(data.questions[0]?.mcq_correct_option).toBe("A");
  });
});
