import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { PapersPage } from "./PapersPage.tsx";
import { AuthContext } from "@/contexts/AuthContext.tsx";
import { apiClient } from "@/lib/apiClient.ts";

describe("PapersPage R2 Catalog Browser", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders populated A-Level catalog papers and filters by subject, year, and variant", async () => {
    const user = userEvent.setup();

    vi.spyOn(apiClient, "get").mockImplementation(async (endpoint: string) => {
      if (endpoint === "/api/catalog") {
        return {
          bucket: "lockedin",
          generatedAt: "2026-11-27T15:00:00.000Z",
          totalCount: 3,
          cachedCount: 2,
          onDemandCount: 1,
          facets: {
            subjects: [
              { code: "9706", name: "Accounting", count: 1, cachedCount: 1 },
              { code: "9702", name: "Physics", count: 1, cachedCount: 1 },
              { code: "9990", name: "Psychology", count: 1, cachedCount: 0 },
            ],
            years: [2024, 2023, 2021],
            variants: ["12", "22"],
            sessions: [
              { value: "m_j", label: "May/June" },
              { value: "o_n", label: "Oct/Nov" },
            ],
          },
          papers: [
            {
              id: "9706-2024-m_j-12",
              subjectCode: "9706",
              subjectName: "Accounting",
              paperCode: "9706/12/M/J/24",
              paperNumber: "1",
              paperType: "mcq",
              year: 2024,
              session: "m_j",
              sessionLabel: "May/June",
              variant: "12",
              qpObjectKey: "catalog/9706/2024/m_j/9706_s24_qp_12.pdf",
              msObjectKey: "catalog/9706/2024/m_j/9706_s24_ms_12.pdf",
              cachedInR2: true,
              qpSizeBytes: 1514018,
              totalMarks: 30,
              durationMinutes: 60,
            },
            {
              id: "9702-2023-o_n-22",
              subjectCode: "9702",
              subjectName: "Physics",
              paperCode: "9702/22/O/N/23",
              paperNumber: "2",
              paperType: "structured",
              year: 2023,
              session: "o_n",
              sessionLabel: "Oct/Nov",
              variant: "22",
              qpObjectKey: "catalog/9702/2023/o_n/9702_w23_qp_22.pdf",
              msObjectKey: "catalog/9702/2023/o_n/9702_w23_ms_22.pdf",
              cachedInR2: true,
              qpSizeBytes: 512000,
              totalMarks: 60,
              durationMinutes: 75,
            },
            {
              id: "9990-2021-m_j-12",
              subjectCode: "9990",
              subjectName: "Psychology",
              paperCode: "9990/12/M/J/21",
              paperNumber: "1",
              paperType: "structured",
              year: 2021,
              session: "m_j",
              sessionLabel: "May/June",
              variant: "12",
              qpObjectKey: "catalog/9990/2021/m_j/9990_s21_qp_12.pdf",
              msObjectKey: "catalog/9990/2021/m_j/9990_s21_ms_12.pdf",
              cachedInR2: false,
              totalMarks: 60,
              durationMinutes: 90,
            },
          ],
        };
      }
      return { papers: [], attempts: [] };
    });

    render(
      <AuthContext.Provider
        value={{
          user: null,
          loading: false,
          isClerkEnabled: false,
          signOut: vi.fn(),
          openSignIn: vi.fn(),
          openSignUp: vi.fn(),
          openUserProfile: vi.fn(),
        }}
      >
        <MemoryRouter>
          <PapersPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText("9706/12/M/J/24")).toBeInTheDocument();
      expect(screen.getByText("9702/22/O/N/23")).toBeInTheDocument();
      expect(screen.getByText("9990/12/M/J/21")).toBeInTheDocument();
    });

    // Filter by Subject pill (Accounting)
    await user.click(screen.getByRole("button", { name: /Accounting/i }));
    expect(screen.getByText("9706/12/M/J/24")).toBeInTheDocument();
    expect(screen.queryByText("9702/22/O/N/23")).not.toBeInTheDocument();

    // Reset to All Subjects, then filter by Year 2023 and Variant 22
    await user.click(screen.getByRole("button", { name: /All Subjects/i }));
    await user.selectOptions(screen.getByLabelText("Filter by year"), "2023");
    await user.selectOptions(screen.getByLabelText("Filter by variant"), "22");

    expect(screen.getByText("9702/22/O/N/23")).toBeInTheDocument();
    expect(screen.queryByText("9706/12/M/J/24")).not.toBeInTheDocument();
  });
});
