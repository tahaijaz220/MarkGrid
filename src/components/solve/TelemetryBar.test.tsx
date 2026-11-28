import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TelemetryBar } from "./TelemetryBar.tsx";

describe("TelemetryBar Component", () => {
  it("renders paper code, question index, and time telemetry", () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    const onFlag = vi.fn();
    const onHint = vi.fn();
    const onSubmit = vi.fn();
    const onTick = vi.fn();

    render(
      <TelemetryBar
        paperCode="9702/22/M/J/26"
        questionNumber="1(a)"
        maxMarks={2}
        questionIndex={0}
        totalQuestions={15}
        questionTimeSeconds={45}
        isFlagged={false}
        durationMinutes={75}
        onPrevQuestion={onPrev}
        onNextQuestion={onNext}
        onToggleFlag={onFlag}
        onOpenHint={onHint}
        onSubmitExam={onSubmit}
        onTickQuestionTime={onTick}
      />,
    );

    expect(screen.getByText("9702/22/M/J/26")).toBeInTheDocument();
    expect(screen.getByText("1 of 15")).toBeInTheDocument();
    expect(screen.getByText("Q1(a)")).toBeInTheDocument();
    expect(screen.getByText("00:45")).toBeInTheDocument();
    expect(screen.getByText("/ budget 02:24")).toBeInTheDocument();
  });

  it("displays pacing warning alert when question time exceeds budget", () => {
    const onTick = vi.fn();

    render(
      <TelemetryBar
        paperCode="9702/22/M/J/26"
        questionNumber="1(b)(i)"
        maxMarks={1} // budget: 72s = 01:12
        questionIndex={1}
        totalQuestions={15}
        questionTimeSeconds={120} // 120s > 72s -> Exceeded
        isFlagged={false}
        durationMinutes={75}
        onPrevQuestion={vi.fn()}
        onNextQuestion={vi.fn()}
        onToggleFlag={vi.fn()}
        onOpenHint={vi.fn()}
        onSubmitExam={vi.fn()}
        onTickQuestionTime={onTick}
      />,
    );

    expect(screen.getByText("Pacing Alert")).toBeInTheDocument();
  });

  it("triggers action callbacks when clicking buttons", () => {
    const onFlag = vi.fn();
    const onHint = vi.fn();
    const onSubmit = vi.fn();

    render(
      <TelemetryBar
        paperCode="9702/22/M/J/26"
        questionNumber="1(a)"
        maxMarks={2}
        questionIndex={0}
        totalQuestions={10}
        questionTimeSeconds={20}
        isFlagged={false}
        durationMinutes={75}
        onPrevQuestion={vi.fn()}
        onNextQuestion={vi.fn()}
        onToggleFlag={onFlag}
        onOpenHint={onHint}
        onSubmitExam={onSubmit}
        onTickQuestionTime={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText("Flag"));
    expect(onFlag).toHaveBeenCalled();

    fireEvent.click(screen.getByText("Hint"));
    expect(onHint).toHaveBeenCalled();

    fireEvent.click(screen.getByText("Submit"));
    expect(onSubmit).toHaveBeenCalled();
  });
});
