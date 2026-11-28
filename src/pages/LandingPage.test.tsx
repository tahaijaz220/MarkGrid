import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { ThemeProvider } from "@/theme/ThemeContext.tsx";
import { AuthContext, type AuthContextType } from "@/contexts/AuthContext.tsx";
import { LandingPage, type LandingPageProps } from "./LandingPage.tsx";
import {
  computeScrollResistanceProgress,
  stageFromProgress,
} from "@/components/landing/ScrollResistancePipeline.tsx";

const mockNavigate = vi.fn();

vi.mock("react-router", async () => {
  const actual = await vi.importActual<typeof import("react-router")>("react-router");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

function createAuthValue(overrides: Partial<AuthContextType> = {}): AuthContextType {
  return {
    user: null,
    loading: false,
    isClerkEnabled: false,
    signOut: vi.fn().mockResolvedValue(undefined),
    openSignIn: vi.fn(),
    openSignUp: vi.fn(),
    openUserProfile: vi.fn(),
    ...overrides,
  };
}

function renderLanding(
  props: LandingPageProps = {},
  authOverrides: Partial<AuthContextType> = {},
) {
  const authValue = createAuthValue(authOverrides);
  return {
    authValue,
    ...render(
      <ThemeProvider>
        <AuthContext.Provider value={authValue}>
          <MemoryRouter>
            <LandingPage {...props} />
          </MemoryRouter>
        </AuthContext.Provider>
      </ThemeProvider>,
    ),
  };
}

describe("LandingPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  it("renders hero headline, authentic Cambridge paper codes, and 3D exam stack", () => {
    renderLanding();

    expect(
      screen.getByRole("heading", {
        name: /Past papers graded like a senior examiner sits beside you/i,
      }),
    ).toBeInTheDocument();

    expect(screen.getAllByText(/9709\/32\/M\/J\/25/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId("hero-3d-stage")).toBeInTheDocument();
    expect(screen.getAllByText("[M1]").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("[A1]").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("[B1]").length).toBeGreaterThanOrEqual(1);
  });

  it("supports Paper Desk (light) and Obsidian Studio (dark) theme toggling", () => {
    renderLanding();

    expect(document.documentElement.classList.contains("dark")).toBe(false);

    const [toggleButton] = screen.getAllByRole("button", {
      name: /Switch to Obsidian Studio \(Dark\)/i,
    });
    expect(toggleButton).toBeDefined();
    if (toggleButton) {
      fireEvent.click(toggleButton);
    }

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("markgrid.theme")).toBe("dark");
  });

  it("switches scroll-resistance pipeline stages via chapter tabs and updates live score", () => {
    renderLanding();

    const pipeline = screen.getByTestId("scroll-resistance-pipeline");
    expect(pipeline).toHaveAttribute("data-active-stage", "0");
    expect(screen.getByTestId("pipeline-live-score")).toHaveTextContent("18:40 elapsed");

    const stage2Tab = screen.getByRole("tab", {
      name: /Line-by-line mark scheme check/i,
    });
    fireEvent.click(stage2Tab);

    expect(pipeline).toHaveAttribute("data-active-stage", "1");
    expect(stage2Tab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("pipeline-live-score")).toHaveTextContent("3 / 4 marks");

    const stage3Tab = screen.getByRole("tab", {
      name: /Targeted mistake recovery/i,
    });
    fireEvent.click(stage3Tab);

    expect(pipeline).toHaveAttribute("data-active-stage", "2");
    expect(screen.getByTestId("pipeline-live-score")).toHaveTextContent("4 / 4 redeemed");
  });

  it("computes damped scroll-resistance detents across stage thresholds", () => {
    expect(computeScrollResistanceProgress(0)).toBe(0);
    expect(computeScrollResistanceProgress(1)).toBe(1);
    // Near detent center 0.5, resistance keeps progress close to 0.5
    const nearMid = computeScrollResistanceProgress(0.54);
    expect(Math.abs(nearMid - 0.5)).toBeLessThan(0.04);

    expect(stageFromProgress(0.16)).toBe(0);
    expect(stageFromProgress(0.5)).toBe(1);
    expect(stageFromProgress(0.84)).toBe(2);
  });

  it("fires explicit CTA callbacks when provided", () => {
    const onGetStarted = vi.fn();
    const onSignIn = vi.fn();
    const onExploreWorkspace = vi.fn();

    renderLanding({ onGetStarted, onSignIn, onExploreWorkspace });

    fireEvent.click(screen.getByTestId("hero-get-started"));
    expect(onGetStarted).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("hero-explore-workspace"));
    expect(onExploreWorkspace).toHaveBeenCalledTimes(1);

    const [signInButton] = screen.getAllByRole("button", { name: /^Sign in$/i });
    expect(signInButton).toBeDefined();
    if (signInButton) {
      fireEvent.click(signInButton);
    }
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });

  it("falls back to AuthContext openSignUp/openSignIn when Clerk is enabled and props are omitted", () => {
    const { authValue } = renderLanding({}, { isClerkEnabled: true });

    fireEvent.click(screen.getByTestId("hero-get-started"));
    expect(authValue.openSignUp).toHaveBeenCalledTimes(1);

    const [signInButton] = screen.getAllByRole("button", { name: /^Sign in$/i });
    expect(signInButton).toBeDefined();
    if (signInButton) {
      fireEvent.click(signInButton);
    }
    expect(authValue.openSignIn).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("hero-explore-workspace"));
    expect(mockNavigate).toHaveBeenCalledWith("/dashboard");
  });

  it("falls back to /onboarding and /dashboard navigation when Clerk is disabled", () => {
    renderLanding({}, { isClerkEnabled: false });

    fireEvent.click(screen.getByTestId("hero-get-started"));
    expect(mockNavigate).toHaveBeenCalledWith("/onboarding");

    const [signInButton] = screen.getAllByRole("button", { name: /^Sign in$/i });
    expect(signInButton).toBeDefined();
    if (signInButton) {
      fireEvent.click(signInButton);
    }
    expect(mockNavigate).toHaveBeenCalledWith("/dashboard");
  });

  it("disables CursorField cleanly when prefers-reduced-motion is active", () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      renderLanding();
      expect(screen.queryByTestId("cursor-field")).not.toBeInTheDocument();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
