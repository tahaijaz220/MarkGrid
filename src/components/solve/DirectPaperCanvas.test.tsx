import { describe, it, expect, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { DirectPaperCanvas, type InkStroke } from "./DirectPaperCanvas.tsx";

vi.mock("@/lib/uploadFile.ts", () => ({
  uploadFileToR2: vi.fn().mockResolvedValue({ objectKey: "answers/test.webp" }),
}));

describe("DirectPaperCanvas (Palm Rejection & In-Place Solving)", () => {
  it("renders overlay canvas with given dimensions", () => {
    const { container } = render(
      <DirectPaperCanvas
        pageNumber={1}
        attemptId="att-1"
        questionId="q1"
        tool="pen"
        color="#09090B"
        strokeWidth={2}
        palmRejection={true}
        width={800}
        height={1100}
      />,
    );

    const canvas = container.querySelector("canvas");
    expect(canvas).toBeInTheDocument();
    expect(canvas).toHaveStyle({ width: "800px", height: "1100px" });
  });

  it("applies touchAction pan-x pan-y pinch-zoom when palm rejection is active so fingers pan and zoom", () => {
    const { container, rerender } = render(
      <DirectPaperCanvas
        pageNumber={1}
        attemptId="att-1"
        questionId="q1"
        tool="pen"
        color="#09090B"
        strokeWidth={2}
        palmRejection={true}
        width={800}
        height={1100}
      />,
    );

    let canvas = container.querySelector("canvas");
    expect(canvas).toHaveStyle({ touchAction: "pan-x pan-y pinch-zoom" });
    expect(canvas).not.toHaveClass("touch-none");

    // When palm rejection is disabled (touch drawing mode), touchAction is none
    rerender(
      <DirectPaperCanvas
        pageNumber={1}
        attemptId="att-1"
        questionId="q1"
        tool="pen"
        color="#09090B"
        strokeWidth={2}
        palmRejection={false}
        width={800}
        height={1100}
      />,
    );

    canvas = container.querySelector("canvas");
    expect(canvas).toHaveStyle({ touchAction: "none" });
  });

  it("ignores finger touch pointers when palmRejection is true and prevents native stylus touch scroll", () => {
    const onStrokesChange = vi.fn();
    const { container } = render(
      <DirectPaperCanvas
        pageNumber={1}
        attemptId="att-1"
        questionId="q1"
        tool="pen"
        color="#09090B"
        strokeWidth={2}
        palmRejection={true}
        width={800}
        height={1100}
        onStrokesChange={onStrokesChange}
      />,
    );

    const canvas = container.querySelector("canvas")!;

    // Finger touch pointer should be ignored
    fireEvent.pointerDown(canvas, { pointerId: 1, pointerType: "touch", clientX: 20, clientY: 20 });
    fireEvent.pointerMove(canvas, { pointerId: 1, pointerType: "touch", clientX: 60, clientY: 60 });
    fireEvent.pointerUp(canvas, { pointerId: 1, pointerType: "touch", clientX: 60, clientY: 60 });
    expect(onStrokesChange.mock.calls.at(-1)?.[0]).toEqual([]);

    // Stylus native touchstart should be prevented so iPadOS does not scroll
    const stylusTouchStart = new Event("touchstart", { cancelable: true }) as TouchEvent;
    Object.defineProperty(stylusTouchStart, "touches", {
      value: [{ identifier: 1, clientX: 10, clientY: 10, touchType: "stylus" }],
    });
    canvas.dispatchEvent(stylusTouchStart);
    expect(stylusTouchStart.defaultPrevented).toBe(true);

    // Direct finger touchstart should NOT be prevented when palmRejection is true and no pen is active
    const fingerTouchStart = new Event("touchstart", { cancelable: true }) as TouchEvent;
    Object.defineProperty(fingerTouchStart, "touches", {
      value: [{ identifier: 2, clientX: 10, clientY: 10, touchType: "direct" }],
    });
    canvas.dispatchEvent(fingerTouchStart);
    expect(fingerTouchStart.defaultPrevented).toBe(false);
  });

  it("proportionally rescales strokes when canvas width and height change on zoom", () => {
    const onStrokesChange = vi.fn();
    const seedStrokes: InkStroke[] = [
      {
        tool: "pen",
        color: "#09090B",
        width: 2,
        points: [
          { x: 100, y: 150, pressure: 0.5 },
          { x: 200, y: 300, pressure: 0.5 },
        ],
      },
    ];

    const { rerender } = render(
      <DirectPaperCanvas
        pageNumber={1}
        attemptId="att-1"
        questionId="q1"
        tool="pen"
        color="#09090B"
        strokeWidth={2}
        palmRejection={true}
        width={400}
        height={600}
        initialStrokes={seedStrokes}
        onStrokesChange={onStrokesChange}
      />,
    );

    rerender(
      <DirectPaperCanvas
        pageNumber={1}
        attemptId="att-1"
        questionId="q1"
        tool="pen"
        color="#09090B"
        strokeWidth={2}
        palmRejection={true}
        width={800}
        height={1200}
        initialStrokes={seedStrokes}
        onStrokesChange={onStrokesChange}
      />,
    );

    const lastCall = onStrokesChange.mock.calls.at(-1)?.[0] as InkStroke[] | undefined;
    expect(lastCall?.[0]?.width).toBe(4);
    expect(lastCall?.[0]?.points).toEqual([
      { x: 200, y: 300, pressure: 0.5 },
      { x: 400, y: 600, pressure: 0.5 },
    ]);
  });

  it("retains initialStrokes across remounts and registers flush handler cleanly", async () => {
    const onStrokesChange = vi.fn();
    let registeredFlush: (() => Promise<void>) | null = null;
    const seedStrokes: InkStroke[] = [
      {
        tool: "pen",
        color: "#09090B",
        width: 2,
        points: [
          { x: 10, y: 10, pressure: 0.5 },
          { x: 40, y: 40, pressure: 0.5 },
        ],
      },
    ];

    const { container, unmount } = render(
      <DirectPaperCanvas
        pageNumber={4}
        attemptId="att-1"
        questionId="q-graph"
        tool="pen"
        color="#09090B"
        strokeWidth={2}
        palmRejection={false}
        width={800}
        height={1100}
        initialStrokes={seedStrokes}
        onStrokesChange={onStrokesChange}
        registerFlush={(fn) => {
          registeredFlush = fn;
        }}
      />,
    );

    const canvas = container.querySelector("canvas")!;
    expect(onStrokesChange).toHaveBeenCalledWith(seedStrokes);
    expect(typeof registeredFlush).toBe("function");

    fireEvent.pointerDown(canvas, { pointerId: 1, pointerType: "pen", clientX: 50, clientY: 50 });
    fireEvent.pointerMove(canvas, { pointerId: 1, pointerType: "pen", clientX: 80, clientY: 80 });
    fireEvent.pointerUp(canvas, { pointerId: 1, pointerType: "pen", clientX: 80, clientY: 80 });

    const lastCall = onStrokesChange.mock.calls.at(-1)?.[0] as InkStroke[] | undefined;
    expect(lastCall?.length).toBe(2);

    unmount();
    expect(registeredFlush).toBeNull();
  });
});
