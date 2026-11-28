import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { SolvePage } from "./SolvePage.tsx";
import { apiClient } from "@/lib/apiClient.ts";

vi.mock("@/lib/apiClient.ts", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe("SolvePage Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders past papers selection list when no paperId is in query params", async () => {
    vi.mocked(apiClient.get).mockResolvedValue({
      papers: [
        {
          id: "p123",
          paper_code: "9702/22/M/J/26",
          paper_type: "structured",
          year: 2026,
          session: "m_j",
          variant: "22",
          total_marks: 60,
          duration_minutes: 75,
          qp_object_key: "user/papers/p123/qp.pdf",
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/solve"]}>
        <SolvePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Past Paper Solving Workspace")).toBeInTheDocument();
      expect(screen.getByText("9702/22/M/J/26")).toBeInTheDocument();
      expect(screen.getByText("Solve Past Paper")).toBeInTheDocument();
    });
  });

  it("calls /api/attempts/start when paperId is provided in query params", async () => {
    vi.mocked(apiClient.post).mockResolvedValue({
      attempt: {
        id: "att-456",
        paper_id: "p123",
        status: "in_progress",
        started_at: new Date().toISOString(),
      },
      paper: {
        id: "p123",
        paper_code: "9702/22/M/J/26",
        paper_type: "structured",
        duration_minutes: 75,
        total_marks: 60,
        qp_object_key: "user/papers/p123/qp.pdf",
      },
      questions: [
        {
          id: "q1",
          question_number: "1(a)",
          page_numbers: [1],
          max_marks: 2,
          topic_tag: "Kinematics",
          ms_text: "Formula",
          ms_keywords: [],
          ms_mark_codes: ["A1"],
          order_index: 0,
        },
      ],
      responses: [],
    });

    render(
      <MemoryRouter initialEntries={["/solve?paperId=p123"]}>
        <SolvePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith("/api/attempts/start", {
        paperId: "p123",
        resumeExisting: true,
      });
      expect(screen.getByText("Q1(a)")).toBeInTheDocument();
    });
  });
});
