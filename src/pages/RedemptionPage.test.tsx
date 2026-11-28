import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RedemptionPage } from "./RedemptionPage.tsx";
import { apiClient } from "@/lib/apiClient.ts";

vi.mock("@/lib/apiClient.ts", () => ({
  getApiBaseUrl: () => "",
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

// Keep PdfQuestionViewer lightweight in jsdom unit test
vi.mock("@/components/solve/PdfQuestionViewer.tsx", () => ({
  PdfQuestionViewer: ({
    qpObjectKey,
    activeQuestionId,
  }: {
    qpObjectKey: string;
    activeQuestionId: string;
  }) => (
    <div data-testid="mock-blank-pdf-viewer">
      Blank Paper View ({qpObjectKey} / {activeQuestionId})
    </div>
  ),
}));

describe("Phase 7 RedemptionPage & Blank Practice Retry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function renderRedemption() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/redemption"]}>
          <Routes>
            <Route path="/redemption" element={<RedemptionPage />} />
            <Route path="/papers" element={<div>Papers</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it("serves due/active questions blank and shows side-by-side gap comparison after retry grading", async () => {
    vi.mocked(apiClient.get).mockResolvedValue({
      items: [
        {
          id: "rq-1",
          questionId: "q-1",
          paperId: "pap-1",
          paperCode: "9702/42/M/J/25",
          paperType: "structured",
          subjectCode: "9702",
          subjectName: "Physics",
          questionNumber: "2(a)",
          topicTag: "Electric Fields",
          maxMarks: 4,
          pageNumbers: [3],
          qpObjectKey: "u1/papers/pap-1/qp.pdf",
          boxLevel: 1,
          nextReviewAt: "2026-11-25T10:00:00Z",
          isDue: true,
          mastered: false,
          lastScorePct: 25,
          lastGapCategory: "missing_keyword",
          createdAt: "2026-11-23T10:00:00Z",
        },
      ],
      summary: {
        dueCount: 1,
        activeCount: 1,
        masteredCount: 0,
      },
    });

    vi.mocked(apiClient.post).mockResolvedValue({
      queueItem: {
        id: "rq-1",
        questionId: "q-1",
        paperId: "pap-1",
        paperCode: "9702/42/M/J/25",
        paperType: "structured",
        subjectCode: "9702",
        subjectName: "Physics",
        questionNumber: "2(a)",
        topicTag: "Electric Fields",
        maxMarks: 4,
        pageNumbers: [3],
        qpObjectKey: "u1/papers/pap-1/qp.pdf",
        boxLevel: 2,
        nextReviewAt: "2026-11-30T10:00:00Z",
        isDue: false,
        mastered: false,
        lastScorePct: 25,
        lastGapCategory: "missing_keyword",
        createdAt: "2026-11-23T10:00:00Z",
      },
      progression: {
        boxLevel: 2,
        mastered: false,
        intervalDays: 5,
        nextReviewAt: "2026-11-30T10:00:00Z",
        scorePct: 100,
        outcome: "fixed",
        comparisonSummary:
          "Last time you missed Missing Keyword -> This time you fixed it (100%).",
      },
      retryGrade: {
        earnedMarks: 4,
        maxMarks: 4,
        scorePct: 100,
        gapCategory: "none",
        markBreakdown: {
          mark_items: [
            { code: "B1", earned: 4, max: 4, status: "earned", reason: "Exact definition." },
          ],
          earned_marks: 4,
          matched_keywords: ["unit positive charge"],
          missing_keywords: [],
          gap_category: "none",
          feedback_text: "Complete and exact phrasing.",
          examiner_trap_note: null,
        },
        missingKeywords: [],
        feedbackText: "Complete and exact phrasing.",
        examinerTrapNote: null,
        modelUsed: "gemini-3.5-flash",
      },
      officialMarkScheme: {
        msText: "Work done per unit positive charge from infinity.",
        msMarkCodes: ["B1"],
        msKeywords: ["unit positive charge"],
        mcqCorrectOption: null,
      },
      previousContext: {
        previousEarnedMarks: 1,
        previousScorePct: 25,
        previousGapCategory: "missing_keyword",
        previousAnswerText: "Work done on a charge.",
        previousFeedbackText: "You missed unit positive test charge.",
      },
    });

    renderRedemption();

    await waitFor(() => {
      expect(screen.getByText(/9702\/42\/M\/J\/25/)).toBeInTheDocument();
    });
    expect(screen.getByText("Box 1 · 2d")).toBeInTheDocument();

    // Enter Blank Practice mode
    fireEvent.click(screen.getByRole("button", { name: "Practice Blank" }));

    await waitFor(() => {
      expect(screen.getByTestId("mock-blank-pdf-viewer")).toBeInTheDocument();
    });

    // Previous answer & old feedback are NOT rendered in Blank mode
    expect(screen.queryByText("Work done on a charge.")).not.toBeInTheDocument();
    expect(screen.queryByText("You missed unit positive test charge.")).not.toBeInTheDocument();

    // Open typed answer drawer & submit retry
    fireEvent.click(screen.getByRole("button", { name: "Type Answer" }));
    const textarea = await screen.findByRole("textbox");
    fireEvent.change(textarea, {
      target: { value: "Work done per unit positive charge from infinity." },
    });

    fireEvent.click(screen.getByRole("button", { name: "Submit Blank Retry" }));

    await waitFor(() => {
      expect(screen.getByTestId("redemption-comparison-banner")).toBeInTheDocument();
    });

    expect(
      screen.getByText(
        "Last time you missed Missing Keyword -> This time you fixed it (100%).",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Box 2/)).toBeInTheDocument();
    expect(screen.getByText("Work done on a charge.")).toBeInTheDocument();
    expect(screen.getByText("Complete and exact phrasing.")).toBeInTheDocument();
  });
});
