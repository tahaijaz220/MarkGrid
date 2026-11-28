import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach } from "vitest";
import { setR2MediaFetcherForTesting } from "./r2MediaService.js";
import { loadPaperQpContext } from "./qpContextService.js";
import type { PaperRecord, QuestionRecord } from "../routes/papers.js";

describe("Cross-Page QP Context Loader (qpContextService)", () => {
  const userId = "qp-context-user";

  beforeEach(() => {
    setR2MediaFetcherForTesting(null);
  });

  it("pulls earlier Figure 1.1 & parent stems across Pages 4-6 when grading Question 1(b)(v) on Page 6", async () => {
    const qpPath = path.resolve(process.cwd(), "paper/9702_s26_qp_22.pdf");
    const qpBytes = new Uint8Array(fs.readFileSync(qpPath));

    setR2MediaFetcherForTesting(async (key) => {
      if (key === `${userId}/papers/p-9702/qp.pdf`) {
        return { bytes: qpBytes, mimeType: "application/pdf" };
      }
      return null;
    });

    const paper: PaperRecord = {
      id: "p-9702",
      user_id: userId,
      subject_id: "9702",
      paper_code: "9702/22/M/J/26",
      paper_type: "structured",
      year: 2026,
      session: "m_j",
      variant: "22",
      total_marks: 60,
      duration_minutes: 75,
      qp_object_key: `${userId}/papers/p-9702/qp.pdf`,
      ms_object_key: `${userId}/papers/p-9702/ms.pdf`,
      parsed_status: "parsed",
      created_at: "2026-11-27T00:00:00Z",
      updated_at: "2026-11-27T00:00:00Z",
    };

    const q1a: QuestionRecord = {
      id: "q-1a",
      paper_id: paper.id,
      question_number: "1(a)",
      page_numbers: [4],
      max_marks: 2,
      topic_tag: "Scalars and Vectors",
      ms_text: "amplitude and power scalar; force and momentum vector",
      ms_keywords: [],
      ms_mark_codes: ["B1", "B1"],
      order_index: 0,
      created_at: "2026-11-27T00:00:00Z",
    };

    const q1bv: QuestionRecord = {
      id: "q-1bv",
      paper_id: paper.id,
      question_number: "1(b)(v)",
      page_numbers: [6],
      max_marks: 3,
      topic_tag: "Kinematics",
      ms_text: "Peak displacement at t = 40 s; increasing then decreasing gradient on Figure 1.2.",
      ms_keywords: [],
      ms_mark_codes: ["B1", "B1", "B1"],
      order_index: 5,
      created_at: "2026-11-27T00:00:00Z",
    };

    const loader = await loadPaperQpContext({
      userId,
      paper,
      questions: [q1a, q1bv],
    });

    const ctx = loader.getContextForQuestion(q1bv);
    expect(ctx).not.toBeNull();
    expect(ctx!.contextPages).toEqual([4, 5, 6]);
    expect(ctx!.qpStemText).toContain("Figure 1.1 shows the variation with time t of the velocity v");
    expect(ctx!.qpStemText).toContain("constant acceleration of");
    expect(ctx!.qpStemText).toContain("On Figure 1.2, sketch");
    expect(ctx!.pdfBase64).toBeDefined();
  }, 15000);
});
