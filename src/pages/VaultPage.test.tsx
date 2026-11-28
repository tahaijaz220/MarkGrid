import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { VaultPage, type MistakeVaultDto } from "./VaultPage.tsx";
import { apiClient } from "@/lib/apiClient.ts";

vi.mock("@/lib/apiClient.ts", () => ({
  getApiBaseUrl: () => "",
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const MOCK_VAULT: MistakeVaultDto = {
  mistakes: [
    {
      responseId: "resp-1",
      attemptId: "att-1",
      paperId: "pap-1",
      paperCode: "9702/42/M/J/25",
      paperType: "structured",
      subjectCode: "9702",
      subjectName: "Physics",
      questionId: "q-1",
      questionNumber: "1(a)",
      topicTag: "Electric Fields",
      maxMarks: 4,
      earnedMarks: 1,
      marksLost: 3,
      gapCategory: "missing_keyword",
      inputMode: "canvas",
      answerText: "Work done moving a charge from infinity.",
      answerObjectKeys: ["user-1/attempts/att-1/q1.png"],
      markBreakdown: {
        matched_keywords: ["infinity"],
        mark_items: [
          {
            code: "B1",
            earned: 1,
            max: 2,
            status: "partial",
            reason: "Mentioned infinity.",
          },
          {
            code: "B1",
            earned: 0,
            max: 2,
            status: "missed",
            reason: "Omitted unit positive test charge.",
          },
        ],
      },
      missingKeywords: ["unit positive charge"],
      msText: "Work done per unit positive charge bringing small test charge from infinity.",
      msKeywords: ["unit positive charge", "infinity"],
      msMarkCodes: ["B1", "B1"],
      mcqCorrectOption: null,
      feedbackText: "Explicitly specify unit positive charge.",
      examinerTrapNote: "Do not write just 'a charge'; specify 'unit positive charge'.",
      timeSpentSeconds: 95,
      submittedAt: "2026-11-11T11:00:00Z",
    },
  ],
  facets: {
    subjects: [{ id: "sub-9702", code: "9702", name: "Physics" }],
    topics: ["Electric Fields"],
    gapCategories: [{ value: "missing_keyword", label: "Missing Keyword" }],
    totalMistakes: 1,
    totalMarksLost: 3,
  },
};

describe("Phase 6 VaultPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function renderVault(initialEntry = "/vault") {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/vault" element={<VaultPage />} />
            <Route path="/analytics" element={<div>Analytics Page</div>} />
            <Route path="/review/:attemptId" element={<div>Paper Review Page</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it("filters mistakes and opens 1-click Official Mark Scheme comparison with R2 working image", async () => {
    vi.mocked(apiClient.get).mockResolvedValue(MOCK_VAULT);
    vi.mocked(apiClient.post).mockResolvedValue({
      downloadUrls: {
        "user-1/attempts/att-1/q1.png": "https://cdn.example.test/q1.png",
      },
    });

    renderVault("/vault?gap=missing_keyword");

    await waitFor(() => {
      expect(screen.getByText(/9702\/42\/M\/J\/25/)).toBeInTheDocument();
    });

    // Verify initial URL query param forwarded to API
    expect(apiClient.get).toHaveBeenCalledWith("/api/vault?gap=missing_keyword");

    // Open 1-click comparison modal
    fireEvent.click(screen.getByRole("button", { name: "Compare MS" }));

    await waitFor(() => {
      expect(screen.getByText("Your Original Attempt")).toBeInTheDocument();
    });

    expect(screen.getByText("Official Mark Scheme")).toBeInTheDocument();
    expect(
      screen.getByText(/Work done per unit positive charge bringing small test charge/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Do not write just 'a charge'; specify 'unit positive charge'./),
    ).toBeInTheDocument();

    // R2 working image presign-read called
    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith("/api/storage/presign-read", {
        objectKeys: ["user-1/attempts/att-1/q1.png"],
      });
    });

    // Search filter updates query
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]!);
    fireEvent.change(screen.getByLabelText("Search mistakes"), {
      target: { value: "infinity" },
    });

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenCalledWith(
        "/api/vault?gap=missing_keyword&q=infinity",
      );
    });
  });
});
