import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "@/theme/ThemeContext.tsx";
import { AuthContext } from "@/contexts/AuthContext.tsx";
import { AppRoutes } from "@/App.tsx";
import { apiClient } from "@/lib/apiClient.ts";

vi.mock("@/lib/apiClient.ts", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
}

describe("AppFlow: Landing -> Sign Up -> Onboarding -> Dashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("renders LandingPage (without AppShell) for a signed-out user at '/'", () => {
    vi.mocked(apiClient.get).mockResolvedValue({ status: "ok" });

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <ThemeProvider>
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
            <MemoryRouter initialEntries={["/"]}>
              <AppRoutes />
            </MemoryRouter>
          </AuthContext.Provider>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByLabelText("Primary landing navigation")).toBeInTheDocument();
    expect(screen.getByTestId("cursor-field")).toBeInTheDocument();
    expect(screen.queryByLabelText("Mobile Navigation")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Collapse sidebar")).not.toBeInTheDocument();
  });

  it("auto-redirects a newly signed-up user with onboarding_completed=false from '/' to OnboardingPage, then transitions to Dashboard on completion", async () => {
    let savedProfile: Record<string, unknown> = {
      display_name: "",
      study_level: "Full A-Level",
      exam_series: "May/June 2027",
      exam_date: "2027-05-03",
      target_grade: "A*",
      daily_question_goal: 10,
      weekly_paper_goal: 3,
      preferred_input_mode: "canvas",
      onboarding_completed: false,
      city: "",
      exam_zone: "Zone 4",
      syllabus: "caie-alevel",
      school: "",
      exam_window_end: "2027-06-11",
      registration_deadline: "2027-02-21",
      results_date: "2027-08-12",
      selected_subject_codes: ["9709", "9702"],
    };

    vi.mocked(apiClient.get).mockImplementation(async (url: string) => {
      if (url === "/api/profile") {
        return { profile: savedProfile };
      }
      if (url === "/api/subjects") {
        return { subjects: [] };
      }
      if (url === "/api/papers") {
        return { papers: [] };
      }
      if (url === "/api/attempts?status=graded") {
        return { attempts: [] };
      }
      if (url.startsWith("/api/analytics")) {
        return {
          summary: {
            gradedAttemptsCount: 0,
            averagePct: 0,
            totalMarksLost: 0,
            dominantGapCategory: "none",
          },
          weakestTopics: [],
        };
      }
      if (url === "/api/redemption") {
        return { summary: { dueCount: 0, activeCount: 0, masteredCount: 0 } };
      }
      if (url === "/api/health") {
        return { status: "ok", timestamp: "2026-11-28T00:00:00.000Z" };
      }
      return {};
    });

    vi.mocked(apiClient.post).mockResolvedValue({ subject: { id: "sub_new" } });
    vi.mocked(apiClient.put).mockImplementation(async (_url: string, body: unknown) => {
      savedProfile = body as Record<string, unknown>;
      return { profile: savedProfile };
    });

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <ThemeProvider>
          <AuthContext.Provider
            value={{
              user: {
                id: "user_flow_1",
                email: "zara@example.com",
                fullName: "Zara Malik",
                imageUrl: null,
              },
              loading: false,
              isClerkEnabled: false,
              signOut: vi.fn(),
              openSignIn: vi.fn(),
              openSignUp: vi.fn(),
              openUserProfile: vi.fn(),
            }}
          >
            <MemoryRouter initialEntries={["/"]}>
              <AppRoutes />
            </MemoryRouter>
          </AuthContext.Provider>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    // 1. Automatically redirected from "/" to OnboardingPage
    await waitFor(
      () => {
        expect(screen.getByLabelText("Preferred Name")).toHaveValue("Zara Malik");
      },
      { timeout: 5000 },
    );
    expect(screen.queryByLabelText("Mobile Navigation")).not.toBeInTheDocument();

    // 2. Complete Step 1 (City & School) -> Step 2 (Syllabus) -> Step 3 (Exam Session) -> Finish
    fireEvent.click(screen.getByRole("button", { name: "Lahore" }));
    fireEvent.click(screen.getByRole("button", { name: "Lahore Grammar School (LGS)" }));
    fireEvent.click(screen.getByRole("button", { name: /Next: Syllabus & Subjects/i }));

    fireEvent.click(screen.getByRole("button", { name: /Next: Exam Session & Targets/i }));

    fireEvent.click(screen.getByRole("button", { name: /Complete Setup/i }));

    // 3. Transitions to Dashboard inside AppShell with persisted city, school, syllabus, and countdown
    await waitFor(
      () => {
        expect(screen.getByTestId("days-until-exam")).toHaveTextContent(/\d+d/);
        expect(screen.getByLabelText("Mobile Navigation")).toBeInTheDocument();
        expect(screen.getAllByText(/Lahore/i).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/Lahore Grammar School \(LGS\)/i).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/CAIE A-Level/i).length).toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );
  });
});
