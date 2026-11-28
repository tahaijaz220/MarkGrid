import { render, screen, act, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, it, expect, vi } from "vitest";
import { AppShell } from "./AppShell.tsx";
import { ThemeProvider } from "@/theme/ThemeContext.tsx";
import { AuthProvider } from "@/contexts/AuthContext.tsx";

// Mock apiClient to prevent real network calls
vi.mock("@/lib/apiClient.ts", () => ({
  apiClient: {
    get: vi.fn().mockResolvedValue({ status: "ok", timestamp: "2026-11-24T00:00:00.000Z" }),
  },
}));

describe("AppShell Component", () => {
  it("renders fixed desktop sidebar, mobile bottom bar, hover-to-open collapsed rail, and Cmd+K quick jump", async () => {
    await act(async () => {
      render(
        <ThemeProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={["/"]}>
              <AppShell>
                <div>Dashboard Content</div>
              </AppShell>
            </MemoryRouter>
          </AuthProvider>
        </ThemeProvider>,
      );
    });

    // Main content
    expect(screen.getByText("Dashboard Content")).toBeInTheDocument();

    // Desktop nav items
    expect(screen.getAllByText("Dashboard").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Past Papers").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Solve Workspace").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Mistake Vault").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Redemption").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Gap Analytics").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Settings").length).toBeGreaterThan(0);

    // Collapse sidebar and re-open via empty rail button
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Collapse sidebar"));
    });
    const emptyRailOpenBtn = screen.getByLabelText(
      "Hover or click empty space to open sidebar",
    );
    expect(emptyRailOpenBtn).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(emptyRailOpenBtn);
    });
    expect(screen.getByLabelText("Collapse sidebar")).toBeInTheDocument();

    // Mobile nav
    expect(screen.getByLabelText("Mobile Navigation")).toBeInTheDocument();

    // Cmd+K Quick Jump
    await act(async () => {
      fireEvent.keyDown(window, { key: "k", metaKey: true });
    });
    expect(screen.getByPlaceholderText("Jump to workspace or action...")).toBeInTheDocument();
  });
});
