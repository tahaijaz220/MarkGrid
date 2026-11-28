import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { app } from "../app.js";

describe("Phase 2 Real Past Paper Ingestion (Physics 9702/22/M/J/26)", () => {
  const token = "Bearer test-token-user-real-cambridge";
  const qpPath = path.resolve(process.cwd(), "paper/9702_s26_qp_22.pdf");
  const msPath = path.resolve(process.cwd(), "paper/9702_s26_ms_22.pdf");

  it("verifies sample PDF files exist in C:/Newfolder/lockedin/paper/", () => {
    expect(fs.existsSync(qpPath)).toBe(true);
    expect(fs.existsSync(msPath)).toBe(true);
  });

  it("extracts text layer from real 9702 QP and MS, and runs through /api/papers/ingest", async () => {
    // 1. Extract text from real QP
    const qpBytes = new Uint8Array(fs.readFileSync(qpPath));
    const qpDoc = await pdfjsLib.getDocument({ data: qpBytes }).promise;
    expect(qpDoc.numPages).toBe(20);

    const qpPagesText: string[] = [];
    for (let i = 1; i <= Math.min(6, qpDoc.numPages); i++) {
      const page = await qpDoc.getPage(i);
      const text = await page.getTextContent();
      const strings = text.items.map((it) => ("str" in it ? it.str : "")).filter(Boolean);
      qpPagesText.push(strings.join(" "));
    }

    // 2. Extract text from real MS
    const msBytes = new Uint8Array(fs.readFileSync(msPath));
    const msDoc = await pdfjsLib.getDocument({ data: msBytes }).promise;
    expect(msDoc.numPages).toBe(21);

    const msPagesText: string[] = [];
    for (let i = 1; i <= Math.min(6, msDoc.numPages); i++) {
      const page = await msDoc.getPage(i);
      const text = await page.getTextContent();
      const strings = text.items.map((it) => ("str" in it ? it.str : "")).filter(Boolean);
      msPagesText.push(strings.join(" "));
    }

    // 3. Ingest real extracted paper via Hono API
    const res = await app.request("/api/papers/ingest", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: token,
      },
      body: JSON.stringify({
        subjectId: "9702",
        paperCode: "9702/22/M/J/26",
        paperType: "structured",
        year: 2026,
        session: "m_j",
        variant: "22",
        durationMinutes: 75,
        qpObjectKey: "real-cambridge/papers/9702-s26-22/qp.pdf",
        msObjectKey: "real-cambridge/papers/9702-s26-22/ms.pdf",
        gradeThresholds: { A: 44, B: 38, C: 32, D: 26, E: 20 },
        qpTextPages: qpPagesText,
        msTextPages: msPagesText,
      }),
    });

    expect(res.status).toBe(201);
    const data = (await res.json()) as {
      paper: { id: string; paper_code: string; total_marks: number };
      questions: Array<{ id: string; question_number: string; max_marks: number; ms_mark_codes: string[] }>;
    };

    expect(data.paper.paper_code).toBe("9702/22/M/J/26");
    expect(data.questions.length).toBeGreaterThanOrEqual(4);
    expect(data.paper.total_marks).toBeGreaterThan(0);

    // Verify first question properties
    const q1 = data.questions[0]!;
    expect(q1.question_number).toBeDefined();
    expect(q1.max_marks).toBeGreaterThan(0);

    // Verify manual edit override on this real ingested question
    const patchRes = await app.request(`/api/papers/${data.paper.id}/questions/${q1.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: token,
      },
      body: JSON.stringify({
        question_number: "1(a)",
        max_marks: 2,
        topic_tag: "SI Base Units",
      }),
    });

    expect(patchRes.status).toBe(200);
    const patchData = (await patchRes.json()) as { question: { question_number: string; max_marks: number } };
    expect(patchData.question.question_number).toBe("1(a)");
    expect(patchData.question.max_marks).toBe(2);
  }, 15000);
});
