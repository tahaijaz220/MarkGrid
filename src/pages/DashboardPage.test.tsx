import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { ThemeProvider } from "@/theme/ThemeContext.tsx";
import { AuthContext } from "@/contexts/AuthContext.tsx";
import { DashboardPage } from "./DashboardPage.tsx";
import { apiClient } from "@/lib/apiClient.ts";

vi.mock("@/lib/apiClient.ts", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("Personalized Dashboard & Onboarding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("displays days until exam, questions solved, and opens onboarding for new student", async () => {
    vi.mocked(apiClient.get).mockImplementation(async (url: string) => {
      if (url === "/api/profile") {
        return {
          profile: {
            display_name: "Amina",
            study_level: "Full A-Level",
            exam_series: "May/June 2027",
            exam_date: "2027-05-03",
            target_grade: "A*",
            daily_question_goal: 12,
            weekly_paper_goal: 3,
            preferred_input_mode: "canvas",
            onboarding_completed: false,
          },
        };
      }
      if (url.startsWith("/api/analytics")) {
        return {
          summary: {
            gradedAttemptsCount: 2,
            averagePct: 84,
            totalMarksLost: 11,
            dominantGapCategory: "missing_keyword",
          },
          weakestTopics: [
            {
              topicTag: "Kinematics",
              subjectCode: "9702",
              questionsCount: 9,
              accuracyPct: 72,
              marksLost: 6,
            },
            {
              topicTag: "Integration",
              subjectCode: "9709",
              questionsCount: 6,
              accuracyPct: 91,
              marksLost: 5,
            },
          ],
        };
      }
      if (url === "/api/redemption") {
        return { summary: { dueCount: 3, activeCount: 5, masteredCount: 2 } };
      }
      if (url === "/api/papers") {
        return { papers: [{ id: "p1", paper_code: "9702/22/M/J/25" }] };
      }
      if (url === "/api/attempts?status=graded") {
        return { attempts: [] };
      }
      if (url === "/api/subjects") {
        return { subjects: [] };
      }
      return {};
    });

    render(
      <ThemeProvider>
        <AuthContext.Provider
          value={{
            user: {
              id: "user_dash_1",
              email: "amina@example.com",
              fullName: "Amina Khan",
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
          <MemoryRouter>
            <DashboardPage />
          </MemoryRouter>
        </AuthContext.Provider>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Amina/)).toBeInTheDocument();
      expect(screen.getByTestId("questions-solved-count")).toHaveTextContent("15");
      expect(screen.getByTestId("days-until-exam")).toHaveTextContent(/\d+d/);
    });

    // Auto-opened onboarding modal for first-time user
    expect(screen.getByText("Personalize Your Study Workspace")).toBeInTheDocument();

    // Advance through onboarding steps cleanly
    fireEvent.click(screen.getByRole("button", { name: /Next: Subjects/i }));
    expect(screen.getByText(/Select your active Cambridge A-Level subjects/i)).toBeInTheDocument();
  });
});
