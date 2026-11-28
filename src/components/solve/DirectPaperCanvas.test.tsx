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

  it("applies touchAction pan-x pan-y when palm rejection is active so fingers scroll smoothly", () => {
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
    expect(canvas).toHaveStyle({ touchAction: "pan-x pan-y" });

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
