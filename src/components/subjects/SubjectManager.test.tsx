import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { SubjectManager } from "./SubjectManager.tsx";
import { AuthContext, type AuthUserProfile } from "@/contexts/AuthContext.tsx";
import { apiClient } from "@/lib/apiClient.ts";

describe("SubjectManager Component", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const testUser: AuthUserProfile = {
    id: "user-1",
    email: "student@example.com",
    fullName: "Test Student",
    imageUrl: null,
  };

  it("prompts user to sign in when unauthenticated", () => {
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
        <SubjectManager />
      </AuthContext.Provider>,
    );

    expect(
      screen.getByText(/Sign in above to manage your subjects and past papers/i),
    ).toBeInTheDocument();
  });

  it("loads and displays subjects for authenticated user", async () => {
    vi.spyOn(apiClient, "get").mockResolvedValue({
      subjects: [
        {
          id: "sub-1",
          code: "9709",
          name: "Mathematics",
          syllabus_topics: ["Pure 1", "Pure 3"],
        },
      ],
    });

    await act(async () => {
      render(
        <AuthContext.Provider
          value={{
            user: testUser,
            loading: false,
            isClerkEnabled: false,
            signOut: vi.fn(),
            openSignIn: vi.fn(),
            openSignUp: vi.fn(),
            openUserProfile: vi.fn(),
          }}
        >
          <SubjectManager />
        </AuthContext.Provider>,
      );
    });

    expect(screen.getByText("9709")).toBeInTheDocument();
    expect(screen.getByText("Mathematics")).toBeInTheDocument();
  });

  it("installs 1-Click Cambridge templates on button click", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "get").mockResolvedValue({ subjects: [] });
    const postSpy = vi.spyOn(apiClient, "post").mockResolvedValue({
      subjects: [
        { id: "1", code: "9709", name: "Mathematics", syllabus_topics: [] },
        { id: "2", code: "9702", name: "Physics", syllabus_topics: [] },
        { id: "3", code: "9618", name: "Computer Science", syllabus_topics: [] },
        { id: "4", code: "9701", name: "Chemistry", syllabus_topics: [] },
      ],
    });

    await act(async () => {
      render(
        <AuthContext.Provider
          value={{
            user: testUser,
            loading: false,
            isClerkEnabled: false,
            signOut: vi.fn(),
            openSignIn: vi.fn(),
            openSignUp: vi.fn(),
            openUserProfile: vi.fn(),
          }}
        >
          <SubjectManager />
        </AuthContext.Provider>,
      );
    });

    const tmplBtn = screen.getByRole("button", {
      name: /1-Click Cambridge Templates/i,
    });
    await user.click(tmplBtn);

    expect(postSpy).toHaveBeenCalledWith("/api/subjects/templates");
    expect(screen.getByText("9709")).toBeInTheDocument();
    expect(screen.getByText("9702")).toBeInTheDocument();
    expect(screen.getByText("9618")).toBeInTheDocument();
    expect(screen.getByText("9701")).toBeInTheDocument();
  });
});
