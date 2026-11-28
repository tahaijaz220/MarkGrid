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
    expect(screen.queryByTestId("usage-key-pool-badge")).not.toBeInTheDocument();
  });

  it("renders non-secret keyPool status badge and masked key chips when keyPool is present", async () => {
    vi.mocked(apiClient.get).mockImplementation(async (url: string) => {
      if (url === "/api/usage") {
        return {
          monthLabel: "November 2026",
          periodStart: "2026-11-01T00:00:00.000Z",
          totalRequests: 2,
          totalInputTokens: 1000,
          totalOutputTokens: 200,
          totalTokens: 1200,
          estimatedUsd: 0.001,
          byModel: [],
          rateLimit: {
            minuteUsed: 1,
            minuteLimit: 30,
            dailyUsed: 2,
            dailyLimit: 300,
            dailyRemaining: 298,
          },
          keyPool: {
            totalKeys: 2,
            healthyKeys: 1,
            coolingDownKeys: 1,
            keys: [
              {
                index: 0,
                id: "key-1",
                maskedKey: "••••1111",
                status: "healthy",
                cooldownReason: null,
                cooldownRemainingMs: 0,
                successCount: 5,
                failureCount: 0,
              },
              {
                index: 1,
                id: "key-2",
                maskedKey: "••••2222",
                status: "cooldown",
                cooldownReason: "rate_limit",
                cooldownRemainingMs: 30000,
                successCount: 1,
                failureCount: 2,
              },
            ],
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

    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <MemoryRouter>
            <SettingsPage />
          </MemoryRouter>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("usage-key-pool-badge")).toHaveTextContent("Key Pool: 1/2 ready");
    });

    const strip = screen.getByTestId("usage-key-pool-strip");
    expect(strip).toHaveTextContent("••••1111");
    expect(strip).toHaveTextContent("ready");
    expect(strip).toHaveTextContent("••••2222");
    expect(strip).toHaveTextContent("cooldown 30s (rate_limit)");
    expect(container.textContent).not.toMatch(/AIza/);
  });
});
