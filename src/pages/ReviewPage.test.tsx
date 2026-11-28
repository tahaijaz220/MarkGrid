import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReviewPage } from "./ReviewPage.tsx";
import { apiClient } from "@/lib/apiClient.ts";

vi.mock("@/lib/apiClient.ts", () => ({
  getApiBaseUrl: () => "",
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe("ReviewPage Integration (Batch R2, Results Header, & Live Appeal)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function renderWithRouter(initialPath: string) {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route path="/review/:attemptId" element={<ReviewPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it("loads graded attempt, batch presigns R2 images, and updates header & question score on Appeal", async () => {
    vi.mocked(apiClient.get).mockResolvedValue({
      attempt: {
        id: "att-5",
        paper_id: "pap-5",
        status: "graded",
        started_at: "2026-11-25T10:00:00Z",
        submitted_at: "2026-11-25T11:00:00Z",
        total_score: 61,
        max_score: 75,
        predicted_grade: "A",
        paper_insight_summary: {
          boundarySummary: "61/75 - Grade A (4 marks off A*)",
          actionPlanBullets: [
            "Tighten integration by parts limits.",
            "Include mandatory state-change keywords.",
            "Watch pacing on Q2(b).",
          ],
        },
        created_at: "2026-11-25T10:00:00Z",
      },
      paper: {
        id: "pap-5",
        paper_code: "9709/32/O/N/24",
        paper_type: "structured",
        year: 2024,
        session: "o_n",
        variant: "32",
        total_marks: 75,
        duration_minutes: 110,
      },
      questions: [
        {
          id: "q-1",
          paper_id: "pap-5",
          question_number: "1(a)",
          page_numbers: [2],
          max_marks: 5,
          topic_tag: "Integration",
          ms_text: "M1 by parts, A1 exact value",
          ms_keywords: ["integration by parts"],
          ms_mark_codes: ["M1", "A1"],
          order_index: 0,
        },
      ],
      responses: [
        {
          id: "resp-1",
          attempt_id: "att-5",
          question_id: "q-1",
          input_mode: "canvas",
          answer_text: "Used integration by parts on line 2.",
          answer_object_keys: ["user1/answers/att-5/q-1/page1.webp"],
          time_spent_seconds: 120,
          hints_used: 0,
          earned_marks: 3,
          mark_breakdown: {
            mark_items: [
              { code: "M1", earned: 2, max: 2, status: "earned", reason: "Method clear." },
              { code: "A1", earned: 1, max: 3, status: "partial", reason: "Check limit." },
            ],
            earned_marks: 3,
            matched_keywords: ["integration by parts"],
            missing_keywords: [],
            gap_category: "arithmetic_algebra",
            feedback_text: "Partial marks awarded.",
            examiner_trap_note: null,
          },
          missing_keywords: [],
          gap_category: "arithmetic_algebra",
          feedback_text: "Partial marks awarded.",
          appeal_history: [],
        },
      ],
    });

    vi.mocked(apiClient.post).mockImplementation(async (url: string) => {
      if (url === "/api/storage/presign-read") {
        return {
          downloadUrls: {
            "user1/answers/att-5/q-1/page1.webp": "/api/storage/dev-download?key=page1.webp",
          },
        };
      }
      if (url === "/api/responses/resp-1/appeal") {
        return {
          response: {
            id: "resp-1",
            attempt_id: "att-5",
            question_id: "q-1",
            input_mode: "canvas",
            answer_text: "Used integration by parts on line 2.",
            answer_object_keys: ["user1/answers/att-5/q-1/page1.webp"],
            time_spent_seconds: 120,
            hints_used: 0,
            earned_marks: 5,
            mark_breakdown: {
              mark_items: [
                { code: "M1", earned: 2, max: 2, status: "earned", reason: "Method clear." },
                { code: "A1", earned: 3, max: 3, status: "earned", reason: "Exact limit verified." },
              ],
              earned_marks: 5,
              matched_keywords: ["integration by parts"],
              missing_keywords: [],
              gap_category: "none",
              feedback_text: "Full marks upheld on appeal.",
              examiner_trap_note: null,
            },
            missing_keywords: [],
            gap_category: "none",
            feedback_text: "Full marks upheld on appeal.",
            appeal_history: [
              {
                timestamp: "2026-11-25T11:10:00Z",
                dispute_note: "Line 2 arithmetic is exact.",
                previous_marks: 3,
                new_marks: 5,
                decision: "upheld",
                rationale: "Verified exact limit.",
                model_used: "gemini-3.5-flash",
              },
            ],
          },
          appeal: {
            timestamp: "2026-11-25T11:10:00Z",
            dispute_note: "Line 2 arithmetic is exact.",
            previous_marks: 3,
            new_marks: 5,
            decision: "upheld",
            rationale: "Verified exact limit.",
            model_used: "gemini-3.5-flash",
          },
          attempt: {
            id: "att-5",
            paper_id: "pap-5",
            status: "graded",
            started_at: "2026-11-25T10:00:00Z",
            submitted_at: "2026-11-25T11:00:00Z",
            total_score: 65,
            max_score: 75,
            predicted_grade: "A*",
            paper_insight_summary: {
              boundarySummary: "65/75 - Grade A*",
              actionPlanBullets: [
                "Tighten integration by parts limits.",
                "Include mandatory state-change keywords.",
                "Watch pacing on Q2(b).",
              ],
            },
            created_at: "2026-11-25T10:00:00Z",
          },
          summary: null,
        };
      }
      return {};
    });

    renderWithRouter("/review/att-5");

    // 1. Verify initial results header & batch presigned image load
    await waitFor(() => {
      expect(screen.getByTestId("results-score")).toHaveTextContent("61/75");
      expect(screen.getByTestId("results-grade-badge")).toHaveTextContent("A");
      expect(screen.getByTestId("results-boundary-delta")).toHaveTextContent("4 marks off A*");
    });

    expect(apiClient.post).toHaveBeenCalledWith("/api/storage/presign-read", {
      objectKeys: ["user1/answers/att-5/q-1/page1.webp"],
    });

    // 2. Open Appeal Drawer & Submit
    fireEvent.click(screen.getByText("Appeal This Mark"));
    const textarea = screen.getByPlaceholderText(/Explain your working/i);
    fireEvent.change(textarea, { target: { value: "Line 2 arithmetic is exact." } });
    fireEvent.click(screen.getByText("Submit Appeal"));

    // 3. Verify both Question breakdown AND Top Header update immediately
    await waitFor(() => {
      expect(screen.getByTestId("results-score")).toHaveTextContent("65/75");
      expect(screen.getByTestId("results-grade-badge")).toHaveTextContent("A*");
      expect(screen.getByText("Full marks upheld on appeal.")).toBeInTheDocument();
      expect(screen.getByText("Appealed ×1")).toBeInTheDocument();
    });
  });
});
