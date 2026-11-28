import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SolveWorkspace, type PaperData, type QuestionData } from "./SolveWorkspace.tsx";

// Mock pdfjs and canvas
vi.mock("@/lib/apiClient.ts", () => ({
  apiClient: {
    post: vi.fn().mockImplementation((_url: string, body?: Record<string, unknown>) => {
      return Promise.resolve({
        response: {
          id: "resp-1",
          question_id: body?.questionId || "q1",
          input_mode: body?.inputMode || "typed",
          answer_text: body?.answerText,
          answer_object_keys: body?.answerObjectKeys || [],
          time_spent_seconds: 10,
          hints_used: 0,
        },
      });
    }),
    get: vi.fn().mockResolvedValue({}),
  },
}));

describe("SolveWorkspace Component", () => {
  const paper: PaperData = {
    id: "p1",
    paper_code: "9702/22/M/J/26",
    paper_type: "structured",
    duration_minutes: 75,
    total_marks: 60,
    qp_object_key: "user/papers/p1/qp.pdf",
  };

  const questions: QuestionData[] = [
    {
      id: "q1",
      question_number: "1(a)",
      page_numbers: [1],
      max_marks: 2,
      topic_tag: "Kinematics",
      ms_text: "Formula and answer",
      ms_keywords: ["speed"],
      ms_mark_codes: ["A1"],
      order_index: 0,
    },
    {
      id: "q2",
      question_number: "1(b)(i)",
      page_numbers: [2],
      max_marks: 3,
      topic_tag: "Dynamics",
      ms_text: "F = ma",
      ms_keywords: ["force"],
      ms_mark_codes: ["M1", "A1"],
      order_index: 1,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders workspace with question navigator and mode tabs", () => {
    render(
      <SolveWorkspace
        attemptId="att-1"
        paper={paper}
        questions={questions}
        initialResponses={[]}
        onExamSubmitted={vi.fn()}
      />,
    );

    expect(screen.getByText("9702/22/M/J/26")).toBeInTheDocument();
    expect(screen.getByText("Q1(a)")).toBeInTheDocument();
    expect(screen.getByText("Pen")).toBeInTheDocument();
    expect(screen.getByText("Highlight")).toBeInTheDocument();
    expect(screen.getByText("Eraser")).toBeInTheDocument();
    expect(screen.getByText("Stylus Protected")).toBeInTheDocument();
    expect(screen.getByText("LaTeX")).toBeInTheDocument();
    expect(screen.getByText("Photo")).toBeInTheDocument();
  });

  it("opens slide-over drawers for LaTeX and Photo when clicked", () => {
    render(
      <SolveWorkspace
        attemptId="att-1"
        paper={paper}
        questions={questions}
        initialResponses={[]}
        onExamSubmitted={vi.fn()}
      />,
    );

    // Click Photo drawer button
    fireEvent.click(screen.getByText("Photo"));
    expect(screen.getByText("Physical Paper Photos • Q1(a)")).toBeInTheDocument();

    // Click LaTeX drawer button
    fireEvent.click(screen.getByText("LaTeX"));
    expect(screen.getByText("Typed / LaTeX Working • Q1(a)")).toBeInTheDocument();
  });

  it("opens submit confirmation dialog when clicking Submit", () => {
    render(
      <SolveWorkspace
        attemptId="att-1"
        paper={paper}
        questions={questions}
        initialResponses={[]}
        onExamSubmitted={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText("Submit"));
    expect(screen.getByText("Submit Past Paper for AI Grading?")).toBeInTheDocument();
    expect(screen.getByText("Confirm & Grade")).toBeInTheDocument();
  });
});
