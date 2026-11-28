import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QuestionReviewCard } from "./QuestionReviewCard.tsx";
import type { ReviewQuestion, ReviewResponse } from "./types.ts";

describe("QuestionReviewCard Component", () => {
  const baseQuestion: ReviewQuestion = {
    id: "q-1",
    paper_id: "p-1",
    question_number: "3(a)",
    page_numbers: [4],
    max_marks: 2,
    topic_tag: "Superposition",
    ms_text: "C1: constant phase difference; A1: constructive interference occurs.",
    ms_keywords: ["constant phase difference"],
    ms_mark_codes: ["C1", "A1"],
    er_commentary: "Many students forgot constant phase difference.",
    order_index: 0,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders pacing trap warning ONLY when full marks are earned AND time > 2x budget (max_marks * 144s)", () => {
    // 2 marks -> 2x budget = 288s. Student spent 310s and earned 2/2 -> Pacing Trap MUST show
    const slowFullResponse: ReviewResponse = {
      id: "r-slow",
      attempt_id: "att-1",
      question_id: "q-1",
      input_mode: "canvas",
      answer_text: "Waves have constant phase difference.",
      answer_object_keys: ["u1/answers/att-1/q-1/ink.webp"],
      time_spent_seconds: 310,
      hints_used: 0,
      earned_marks: 2,
      mark_breakdown: {
        mark_items: [
          { code: "C1", earned: 1, max: 1, status: "earned", reason: "Correct phrase." },
          { code: "A1", earned: 1, max: 1, status: "earned", reason: "Correct conclusion." },
        ],
        earned_marks: 2,
        matched_keywords: ["constant phase difference"],
        missing_keywords: [],
        gap_category: "none",
        feedback_text: "Full marks.",
        examiner_trap_note: null,
      },
      missing_keywords: [],
      gap_category: "none",
      feedback_text: "Full marks.",
      examiner_trap_note: null,
      appeal_history: [],
    };

    render(
      <QuestionReviewCard
        question={baseQuestion}
        response={slowFullResponse}
        paperType="structured"
        signedImageUrls={{
          "u1/answers/att-1/q-1/ink.webp": "https://r2.example.com/signed.webp",
        }}
        loadingImages={false}
        onAppealSuccess={vi.fn()}
      />,
    );

    expect(screen.getByTestId("pacing-warning-3(a)")).toBeInTheDocument();
    expect(screen.getByAltText(/Student working for Q3\(a\)/i)).toHaveAttribute(
      "src",
      "https://r2.example.com/signed.webp",
    );
    // Examiner trap callout must NOT appear when examiner_trap_note is null
    expect(screen.queryByTestId("examiner-trap-3(a)")).not.toBeInTheDocument();
  });

  it("renders Examiner Report callout when examiner_trap_note is present and toggles Appeal drawer", () => {
    const partialResponse: ReviewResponse = {
      id: "r-part",
      attempt_id: "att-1",
      question_id: "q-1",
      input_mode: "typed",
      answer_text: "Waves are in phase initially.",
      answer_object_keys: [],
      time_spent_seconds: 350, // > 2x budget, BUT only 1/2 marks -> NOT a slow full-marks trap
      hints_used: 0,
      earned_marks: 1,
      mark_breakdown: {
        mark_items: [
          { code: "C1", earned: 0, max: 1, status: "missed", reason: "Missed keyword." },
          { code: "FT1", earned: 1, max: 1, status: "partial", reason: "Follow through awarded." },
        ],
        earned_marks: 1,
        matched_keywords: [],
        missing_keywords: ["constant phase difference"],
        gap_category: "missing_keyword",
        feedback_text: "Stated initial phase instead of constant phase difference.",
        examiner_trap_note: "Chief Examiner noted candidates omit the word 'constant'.",
      },
      missing_keywords: ["constant phase difference"],
      gap_category: "missing_keyword",
      feedback_text: "Stated initial phase instead of constant phase difference.",
      examiner_trap_note: "Chief Examiner noted candidates omit the word 'constant'.",
      appeal_history: [],
    };

    render(
      <QuestionReviewCard
        question={baseQuestion}
        response={partialResponse}
        paperType="structured"
        signedImageUrls={{}}
        loadingImages={false}
        onAppealSuccess={vi.fn()}
      />,
    );

    expect(screen.queryByTestId("pacing-warning-3(a)")).not.toBeInTheDocument();
    expect(screen.getByTestId("examiner-trap-3(a)")).toBeInTheDocument();
    expect(screen.getByText(/Chief Examiner noted candidates omit/i)).toBeInTheDocument();
    expect(screen.getByText("FT1 1/1")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Appeal This Mark"));
    expect(screen.getByText(/Appeal Q3\(a\) Mark \(1\/2\)/i)).toBeInTheDocument();
  });
});
