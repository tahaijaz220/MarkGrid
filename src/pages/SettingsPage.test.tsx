import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "@/theme/ThemeContext.tsx";
import { SettingsPage } from "./SettingsPage.tsx";
import { apiClient } from "@/lib/apiClient.ts";

vi.mock("@/lib/apiClient.ts", () => ({
  getApiBaseUrl: () => "",
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("@/contexts/AuthContext.tsx", () => ({
  useAuth: () => ({
    user: { id: "user-settings-1", email: "student@example.com", fullName: "Student", imageUrl: null },
    loading: false,
    isClerkEnabled: false,
    signOut: vi.fn(),
    openSignIn: vi.fn(),
    openSignUp: vi.fn(),
    openUserProfile: vi.fn(),
  }),
}));

describe("Phase 8 SettingsPage Usage & Billing Panel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders monthly Gemini tokens, estimated USD spend, and per-model breakdown", async () => {
    vi.mocked(apiClient.get).mockImplementation(async (url: string) => {
      if (url === "/api/usage") {
        return {
          monthLabel: "November 2026",
          periodStart: "2026-11-01T00:00:00.000Z",
          totalRequests: 4,
          totalInputTokens: 25000,
          totalOutputTokens: 5000,
          totalTokens: 30000,
          estimatedUsd: 0.0114,
          byModel: [
            {
              modelUsed: "gemini-3.5-flash",
              requests: 3,
              inputTokens: 20000,
              outputTokens: 4000,
              estimatedUsd: 0.00915,
            },
            {
              modelUsed: "gemini-3.1-flash-lite",
              requests: 1,
              inputTokens: 5000,
              outputTokens: 1000,
              estimatedUsd: 0.00225,
            },
          ],
          rateLimit: {
            minuteUsed: 1,
            minuteLimit: 30,
            dailyUsed: 4,
            dailyLimit: 300,
            dailyRemaining: 296,
          },
        };
      }
      if (url === "/api/subjects") {
        return { subjects: [] };
      }
      return {};
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <MemoryRouter>
            <SettingsPage />
          </MemoryRouter>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("usage-estimated-usd")).toHaveTextContent("$0.0114");
    });

    expect(screen.getByText(/Usage & Billing \(November 2026\)/)).toBeInTheDocument();
    expect(screen.getByText("25,000")).toBeInTheDocument();
    expect(screen.getByText("5,000")).toBeInTheDocument();
    expect(screen.getByText("4/300 daily AI calls")).toBeInTheDocument();
    expect(screen.getByText("gemini-3.5-flash")).toBeInTheDocument();
    expect(screen.getByText("gemini-3.1-flash-lite")).toBeInTheDocument();
  });
});
