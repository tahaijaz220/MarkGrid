import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { McqBubbleSheet } from "./McqBubbleSheet.tsx";

describe("McqBubbleSheet Component", () => {
  it("renders all 4 Cambridge options A, B, C, D", () => {
    const onSelect = vi.fn();
    const onToggleFlag = vi.fn();
    const onNext = vi.fn();

    render(
      <McqBubbleSheet
        questionNumber="1"
        selectedOption="B"
        isFlagged={false}
        onSelectOption={onSelect}
        onToggleFlag={onToggleFlag}
        onNextQuestion={onNext}
      />,
    );

    expect(screen.getByText("Question 1")).toBeInTheDocument();
    expect(screen.getByText("A")).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
    expect(screen.getByText("C")).toBeInTheDocument();
    expect(screen.getByText("D")).toBeInTheDocument();
  });

  it("calls onSelectOption when clicking an option", () => {
    const onSelect = vi.fn();
    const onToggleFlag = vi.fn();
    const onNext = vi.fn();

    render(
      <McqBubbleSheet
        questionNumber="2"
        onSelectOption={onSelect}
        onToggleFlag={onToggleFlag}
        onNextQuestion={onNext}
      />,
    );

    fireEvent.click(screen.getByText("C"));
    expect(onSelect).toHaveBeenCalledWith("C");
  });

  it("responds to keyboard shortcuts (A-D, Enter, F)", () => {
    const onSelect = vi.fn();
    const onToggleFlag = vi.fn();
    const onNext = vi.fn();

    render(
      <McqBubbleSheet
        questionNumber="3"
        onSelectOption={onSelect}
        onToggleFlag={onToggleFlag}
        onNextQuestion={onNext}
      />,
    );

    // Press 'D'
    fireEvent.keyDown(window, { key: "d" });
    expect(onSelect).toHaveBeenCalledWith("D");

    // Press 'Enter'
    fireEvent.keyDown(window, { key: "Enter" });
    expect(onNext).toHaveBeenCalled();

    // Press 'f'
    fireEvent.keyDown(window, { key: "f" });
    expect(onToggleFlag).toHaveBeenCalled();
  });
});
