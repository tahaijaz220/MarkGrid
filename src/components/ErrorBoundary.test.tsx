import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ErrorBoundary } from "./ErrorBoundary.tsx";

function ThrowingComponent({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error("Deliberate test render crash");
  }
  return <div>Component rendered cleanly</div>;
}

describe("ErrorBoundary", () => {
  // Prevent console.error from polluting vitest output during intentional error tests
  const originalError = console.error;
  beforeEach(() => {
    console.error = vi.fn();
  });
  afterEach(() => {
    console.error = originalError;
  });

  it("renders children when no error occurs", () => {
    render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={false} />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Component rendered cleanly")).toBeInTheDocument();
  });

  it("renders graceful fallback UI when child throws", () => {
    render(
      <ErrorBoundary fallbackTitle="Paper Workspace Error">
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>,
    );

    expect(screen.getByText("Paper Workspace Error")).toBeInTheDocument();
    expect(screen.getByText("Deliberate test render crash")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Try Again/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reload Window/i })).toBeInTheDocument();
  });

  it("calls onReset callback when Try Again button is clicked", async () => {
    const user = userEvent.setup();
    const handleReset = vi.fn();

    render(
      <ErrorBoundary onReset={handleReset}>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>,
    );

    const tryAgainBtn = screen.getByRole("button", { name: /Try Again/i });
    await user.click(tryAgainBtn);
    expect(handleReset).toHaveBeenCalledTimes(1);
  });
});
