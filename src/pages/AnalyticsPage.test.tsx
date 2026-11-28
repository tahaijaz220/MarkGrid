import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AnalyticsPage, type AnalyticsDashboardDto } from "./AnalyticsPage.tsx";
import { apiClient } from "@/lib/apiClient.ts";

vi.mock("@/lib/apiClient.ts", () => ({
  getApiBaseUrl: () => "",
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const ALL_ANALYTICS: AnalyticsDashboardDto = {
  availableSubjects: [
    { id: "sub-9709", code: "9709", name: "Mathematics" },
    { id: "sub-9702", code: "9702", name: "Physics" },
  ],
  summary: {
    gradedAttemptsCount: 2,
    averagePct: 70,
    totalMarksLost: 6,
    dominantGapCategory: "missing_keyword",
  },
  thresholds: {
    aStarPct: 85,
    aPct: 72,
  },
  scoreTrend: [
    {
      attemptId: "att-1",
      paperId: "pap-1",
      paperCode: "9702/42/M/J/25",
      subjectCode: "9702",
      submittedAt: "2026-11-11T11:00:00Z",
      dateLabel: "11 Nov",
      totalScore: 6,
      maxScore: 10,
      scorePct: 60,
      predictedGrade: "B",
      thresholdAPct: 70,
      thresholdAStarPct: 80,
    },
    {
      attemptId: "att-2",
      paperId: "pap-2",
      paperCode: "9709/32/O/N/25",
      subjectCode: "9709",
      submittedAt: "2026-11-18T11:00:00Z",
      dateLabel: "18 Nov",
      totalScore: 8,
      maxScore: 10,
      scorePct: 80,
      predictedGrade: "A",
      thresholdAPct: 75,
      thresholdAStarPct: 88,
    },
  ],
  gapBreakdown: [
    {
      gapCategory: "missing_keyword",
      label: "Missing Keyword",
      marksLost: 3,
      pctOfLost: 50,
      questionCount: 1,
    },
    {
      gapCategory: "arithmetic_algebra",
      label: "Arithmetic / Algebra",
      marksLost: 2,
      pctOfLost: 33.33,
      questionCount: 1,
    },
    {
      gapCategory: "unit_sigfig",
      label: "Units / SigFigs",
      marksLost: 1,
      pctOfLost: 16.67,
      questionCount: 1,
    },
  ],
  weakestTopics: [
    {
      topicTag: "Electric Fields",
      subjectCode: "9702",
      attemptsCount: 1,
      questionsCount: 1,
      totalEarned: 1,
      totalMax: 4,
      accuracyPct: 25,
      marksLost: 3,
      dominantGapCategory: "missing_keyword",
    },
    {
      topicTag: "Integration",
      subjectCode: "9709",
      attemptsCount: 1,
      questionsCount: 1,
      totalEarned: 8,
      totalMax: 10,
      accuracyPct: 80,
      marksLost: 2,
      dominantGapCategory: "arithmetic_algebra",
    },
  ],
};

describe("Phase 6 AnalyticsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function renderAnalytics(initialEntry = "/analytics") {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/vault" element={<div>Vault Destination</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it("renders subject filter tabs, A*/A threshold badges, ranked gap bars, and weakest topics", async () => {
    vi.mocked(apiClient.get).mockResolvedValue(ALL_ANALYTICS);

    renderAnalytics();

    await waitFor(() => {
      expect(screen.getByText("Gap Analytics")).toBeInTheDocument();
      expect(screen.getByText("A* 85%")).toBeInTheDocument();
    });

    // Threshold legend values for A* and A
    expect(screen.getByText("A 72%")).toBeInTheDocument();

    // Subject filter tabs
    expect(screen.getByRole("tab", { name: "All" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "9709 Maths" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "9702 Physics" })).toBeInTheDocument();

    // Marks Lost by Gap Type ranked rows
    expect(screen.getByText("Marks Lost by Gap Type")).toBeInTheDocument();
    expect(screen.getAllByText("Arithmetic / Algebra").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Units / SigFigs")).toBeInTheDocument();

    // Weakest Syllabus Topics table sorted by lowest accuracy %
    expect(screen.getByText("Electric Fields")).toBeInTheDocument();
    expect(screen.getByText("25%")).toBeInTheDocument();
    expect(screen.getByText("Integration")).toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();

    // Switching subject tab triggers filtered API query
    fireEvent.click(screen.getByRole("tab", { name: "9702 Physics" }));

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenCalledWith("/api/analytics?subject=9702");
    });
  });
});
