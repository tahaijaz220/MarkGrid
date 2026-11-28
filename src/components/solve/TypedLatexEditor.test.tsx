import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { TypedLatexEditor } from "./TypedLatexEditor.tsx";

describe("TypedLatexEditor Component", () => {
  it("renders textarea and math quick palette buttons", () => {
    const onSaved = vi.fn();
    render(<TypedLatexEditor initialText="" onSaved={onSaved} />);

    expect(screen.getByPlaceholderText(/Type your solution here/i)).toBeInTheDocument();
    expect(screen.getByText("a/b")).toBeInTheDocument();
    expect(screen.getByText("√x")).toBeInTheDocument();
    expect(screen.getByText("×10ⁿ")).toBeInTheDocument();
    expect(screen.getByText("θ")).toBeInTheDocument();
  });

  it("inserts math symbol into editor when clicking button", () => {
    const onSaved = vi.fn();
    render(<TypedLatexEditor initialText="v = " onSaved={onSaved} />);

    const symbolBtn = screen.getByText("θ");
    fireEvent.click(symbolBtn);

    const textarea = screen.getByPlaceholderText(/Type your solution here/i) as HTMLTextAreaElement;
    expect(textarea.value).toContain("\\theta");
  });

  it("calls onSaved after debounce timeout", () => {
    vi.useFakeTimers();
    const onSaved = vi.fn();
    render(<TypedLatexEditor initialText="" onSaved={onSaved} />);

    const textarea = screen.getByPlaceholderText(/Type your solution here/i);
    fireEvent.change(textarea, { target: { value: "$F = ma$" } });

    expect(onSaved).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(onSaved).toHaveBeenCalledWith("$F = ma$");
    vi.useRealTimers();
  });
});
