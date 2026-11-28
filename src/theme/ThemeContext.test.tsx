import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, beforeEach } from "vitest";
import { ThemeProvider, useTheme } from "./ThemeContext.tsx";

function ThemeTestConsumer() {
  const { theme, toggleTheme, isDark } = useTheme();
  return (
    <div>
      <span data-testid="current-theme">{theme}</span>
      <span data-testid="is-dark">{String(isDark)}</span>
      <button type="button" onClick={toggleTheme}>
        Toggle Theme
      </button>
    </div>
  );
}

describe("ThemeContext & Dual Purposeful Themes", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  it("defaults to Paper Desk (light) mode", () => {
    render(
      <ThemeProvider>
        <ThemeTestConsumer />
      </ThemeProvider>,
    );

    expect(screen.getByTestId("current-theme")).toHaveTextContent("light");
    expect(screen.getByTestId("is-dark")).toHaveTextContent("false");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("toggles to Obsidian Studio (dark) mode and updates DOM and localStorage", async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeTestConsumer />
      </ThemeProvider>,
    );

    const toggleBtn = screen.getByRole("button", { name: "Toggle Theme" });
    await user.click(toggleBtn);

    expect(screen.getByTestId("current-theme")).toHaveTextContent("dark");
    expect(screen.getByTestId("is-dark")).toHaveTextContent("true");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(window.localStorage.getItem("markgrid.theme")).toBe("dark");

    // Toggle back to light
    await user.click(toggleBtn);
    expect(screen.getByTestId("current-theme")).toHaveTextContent("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(window.localStorage.getItem("markgrid.theme")).toBe("light");
  });
});
