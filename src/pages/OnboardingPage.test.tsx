import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { ThemeProvider } from "@/theme/ThemeContext.tsx";
import { AuthContext } from "@/contexts/AuthContext.tsx";
import { OnboardingPage } from "./OnboardingPage.tsx";
import { apiClient } from "@/lib/apiClient.ts";

const mockNavigate = vi.fn();

vi.mock("react-router", async () => {
  const actual = await vi.importActual<typeof import("react-router")>("react-router");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("@/lib/apiClient.ts", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

function renderOnboarding(onCompleted = vi.fn()) {
  return render(
    <ThemeProvider>
      <AuthContext.Provider
        value={{
          user: {
            id: "user_onboard_1",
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
        <MemoryRouter>
          <OnboardingPage onCompleted={onCompleted} />
        </MemoryRouter>
      </AuthContext.Provider>
    </ThemeProvider>,
  );
}

describe("OnboardingPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    vi.mocked(apiClient.get).mockImplementation(async (url: string) => {
      if (url === "/api/profile") {
        return {
          profile: {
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
          },
        };
      }
      if (url === "/api/subjects") {
        return { subjects: [{ id: "sub_1", code: "9709", name: "Mathematics" }] };
      }
      return {};
    });

    vi.mocked(apiClient.post).mockResolvedValue({ subject: { id: "sub_new" } });
    vi.mocked(apiClient.put).mockImplementation(async (_url: string, body: unknown) => ({
      profile: body,
    }));
  });

  it("auto-resolves exam zone & school suggestions from city selection", async () => {
    renderOnboarding();

    await waitFor(() => {
      expect(screen.getByLabelText("Preferred Name")).toHaveValue("Zara Malik");
    });

    // Click London quick-pick -> Zone 3, Variant 1, UK school suggestions
    fireEvent.click(screen.getByRole("button", { name: "London" }));
    expect(screen.getByTestId("exam-zone-preview")).toHaveTextContent("Zone 3 · Variant 1");
    expect(screen.getByRole("button", { name: "Westminster School" })).toBeInTheDocument();

    // Click Mumbai quick-pick -> Zone 4, Variant 2, Feb/March Eligible
    fireEvent.click(screen.getByRole("button", { name: "Mumbai" }));
    expect(screen.getByTestId("exam-zone-preview")).toHaveTextContent("Zone 4 · Variant 2");
    expect(screen.getByTestId("exam-zone-preview")).toHaveTextContent("Feb/March Eligible");

    // Type custom school
    const schoolInput = screen.getByLabelText("School or Institution");
    fireEvent.change(schoolInput, { target: { value: "Custom International Academy" } });
    expect(schoolInput).toHaveValue("Custom International Academy");
  });

  it("switches syllabus catalog dynamically and auto-calculates exam dates on session change", async () => {
    renderOnboarding();

    // Step 1 -> Step 2
    fireEvent.click(screen.getByRole("button", { name: /Lahore/i }));
    fireEvent.click(screen.getByRole("button", { name: /Private Candidate/i }));
    fireEvent.click(screen.getByRole("button", { name: /Next: Syllabus & Subjects/i }));

    // Default CAIE A-Level subjects visible
    expect(screen.getByText("9709")).toBeInTheDocument();
    expect(screen.getByText("9702")).toBeInTheDocument();

    // Switch to Pearson Edexcel IAL
    fireEvent.click(screen.getByRole("button", { name: /Pearson Edexcel IAL/i }));
    expect(screen.getByText("WMA11")).toBeInTheDocument();
    expect(screen.getByText("WPH11")).toBeInTheDocument();

    // Step 2 -> Step 3
    fireEvent.click(screen.getByRole("button", { name: /Next: Exam Session & Targets/i }));

    // Calculated dates panel is populated
    const panel = screen.getByTestId("calculated-dates-panel");
    expect(panel).toBeInTheDocument();
    expect(screen.getByTestId("countdown-summary")).toHaveTextContent(/\d+ days/);
    expect(screen.getByTestId("recommended-pace-badge")).toHaveTextContent(/papers\/wk pace/);

    const initialWindow = screen.getByTestId("calc-exam-window").textContent;

    // Click a different session (e.g. Oct/Nov) and verify calculated dates update
    const octNovBtn = screen.getAllByRole("button", { name: /Oct\/Nov/i })[0];
    expect(octNovBtn).toBeDefined();
    if (octNovBtn) {
      fireEvent.click(octNovBtn);
    }

    await waitFor(() => {
      expect(screen.getByTestId("calc-exam-window").textContent).not.toBe(initialWindow);
    });
  });

  it("saves full StudentProfile, provisions deduplicated subjects, and navigates to /", async () => {
    const onCompleted = vi.fn();
    renderOnboarding(onCompleted);

    // Step 1: Select Lahore & Lahore Grammar School (LGS)
    fireEvent.click(screen.getByRole("button", { name: "Lahore" }));
    fireEvent.click(screen.getByRole("button", { name: "Lahore Grammar School (LGS)" }));
    fireEvent.click(screen.getByRole("button", { name: /Next: Syllabus & Subjects/i }));

    // Step 2: Keep CAIE AS & A-Level (9709 already exists, 9702 is new) and also select 9701 Chemistry
    fireEvent.click(screen.getByRole("button", { name: /9701/i }));
    fireEvent.click(screen.getByRole("button", { name: /Next: Exam Session & Targets/i }));

    // Step 3: Complete setup
    fireEvent.click(screen.getByRole("button", { name: /Complete Setup/i }));

    await waitFor(() => {
      expect(apiClient.put).toHaveBeenCalledWith(
        "/api/profile",
        expect.objectContaining({
          city: "Lahore",
          exam_zone: "Zone 4",
          syllabus: "caie-alevel",
          school: "Lahore Grammar School (LGS)",
          onboarding_completed: true,
          selected_subject_codes: expect.arrayContaining(["9709", "9702", "9701"]),
          exam_window_end: expect.any(String),
          registration_deadline: expect.any(String),
          results_date: expect.any(String),
        }),
      );
    });

    // 9709 already exists in mocked /api/subjects, so only 9702 and 9701 should be POSTed
    const postCalls = vi.mocked(apiClient.post).mock.calls;
    const postedCodes = postCalls.map((c) => (c[1] as { code: string }).code);
    expect(postedCodes).not.toContain("9709");
    expect(postedCodes).toContain("9702");
    expect(postedCodes).toContain("9701");

    expect(onCompleted).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith("/");
  });
});
