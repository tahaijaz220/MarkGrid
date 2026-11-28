import { describe, it, expect, vi } from "vitest";
import {
  isPenPointer,
  isTouchPointer,
  isMousePointer,
  shouldIgnorePointerForDrawing,
  getCanvasTouchAction,
  hasStylusTouch,
  getDirectTouches,
  shouldPreventNativeTouch,
  attachNonPassiveTouchGuard,
  getTouchDistance,
  getTouchMidpoint,
  clampZoomScale,
  computeAutoFitScale,
  computePinchScrollOffset,
  rescaleStroke,
  rescaleStrokes,
} from "./pointerInput.ts";

describe("pointerInput", () => {
  it("classifies pointer types accurately", () => {
    expect(isPenPointer({ pointerType: "pen" })).toBe(true);
    expect(isPenPointer({ pointerType: "touch" })).toBe(false);
    expect(isTouchPointer({ pointerType: "touch" })).toBe(true);
    expect(isMousePointer({ pointerType: "mouse" })).toBe(true);
  });

  it("ignores touch pointers only when palmRejection is true", () => {
    expect(shouldIgnorePointerForDrawing("touch", true)).toBe(true);
    expect(shouldIgnorePointerForDrawing("pen", true)).toBe(false);
    expect(shouldIgnorePointerForDrawing("mouse", true)).toBe(false);
    expect(shouldIgnorePointerForDrawing("touch", false)).toBe(false);
  });

  it("returns expected CSS touchAction based on palmRejection", () => {
    expect(getCanvasTouchAction(true)).toBe("pan-x pan-y pinch-zoom");
    expect(getCanvasTouchAction(false)).toBe("none");
  });

  it("detects stylus touches and filters direct touches", () => {
    const touches = [
      { identifier: 1, clientX: 10, clientY: 20, touchType: "direct" },
      { identifier: 2, clientX: 30, clientY: 40, touchType: "stylus" },
    ];
    expect(hasStylusTouch(touches)).toBe(true);
    expect(getDirectTouches(touches)).toEqual([
      { identifier: 1, clientX: 10, clientY: 20, touchType: "direct" },
    ]);

    const fingerOnly = [{ identifier: 1, clientX: 10, clientY: 20, touchType: "direct" }];
    expect(hasStylusTouch(fingerOnly)).toBe(false);
    expect(getDirectTouches(fingerOnly)).toHaveLength(1);
  });

  it("determines when native touch should be prevented", () => {
    expect(
      shouldPreventNativeTouch({
        palmRejection: false,
        touches: [{ touchType: "direct" }],
        activePenPointerId: null,
      }),
    ).toBe(true);

    expect(
      shouldPreventNativeTouch({
        palmRejection: true,
        touches: [{ touchType: "stylus" }],
        activePenPointerId: null,
      }),
    ).toBe(true);

    expect(
      shouldPreventNativeTouch({
        palmRejection: true,
        touches: [{ touchType: "direct" }],
        activePenPointerId: 7,
      }),
    ).toBe(true);

    expect(
      shouldPreventNativeTouch({
        palmRejection: true,
        touches: [{ touchType: "direct" }],
        activePenPointerId: null,
      }),
    ).toBe(false);
  });

  it("attaches non-passive touchstart/touchmove guard and cleans up", () => {
    const el = document.createElement("div");
    const addSpy = vi.spyOn(el, "addEventListener");
    const removeSpy = vi.spyOn(el, "removeEventListener");

    const detach = attachNonPassiveTouchGuard(el, () => true);

    expect(addSpy).toHaveBeenCalledWith("touchstart", expect.any(Function), { passive: false });
    expect(addSpy).toHaveBeenCalledWith("touchmove", expect.any(Function), { passive: false });

    const evt = new Event("touchstart", { cancelable: true }) as TouchEvent;
    el.dispatchEvent(evt);
    expect(evt.defaultPrevented).toBe(true);

    detach();
    expect(removeSpy).toHaveBeenCalledWith("touchstart", expect.any(Function));
    expect(removeSpy).toHaveBeenCalledWith("touchmove", expect.any(Function));
  });

  it("computes pinch distance, midpoint, clamping, and scroll offset", () => {
    const t1 = { clientX: 100, clientY: 200 };
    const t2 = { clientX: 130, clientY: 240 };
    expect(getTouchDistance(t1, t2)).toBe(50);
    expect(getTouchMidpoint(t1, t2)).toEqual({ x: 115, y: 220 });

    expect(clampZoomScale(0.2)).toBe(0.5);
    expect(clampZoomScale(4.5)).toBe(3.0);
    expect(clampZoomScale(1.5)).toBe(1.5);

    expect(computeAutoFitScale(1280)).toBe(1.25);
    expect(computeAutoFitScale(390)).toBe(0.6);

    const offset = computePinchScrollOffset({
      prevScale: 1,
      nextScale: 2,
      prevScrollLeft: 50,
      prevScrollTop: 100,
      midpointInContainerX: 150,
      midpointInContainerY: 200,
    });
    expect(offset).toEqual({ scrollLeft: 250, scrollTop: 400 });
  });

  it("rescales stroke coordinates and width proportionally on zoom", () => {
    const stroke = {
      width: 2,
      points: [
        { x: 100, y: 200, pressure: 0.5 },
        { x: 200, y: 400, pressure: 0.8 },
      ],
    };

    const doubled = rescaleStroke(stroke, 400, 600, 800, 1200);
    expect(doubled.width).toBe(4);
    expect(doubled.points).toEqual([
      { x: 200, y: 400, pressure: 0.5 },
      { x: 400, y: 800, pressure: 0.8 },
    ]);

    const same = rescaleStrokes([stroke], 400, 600, 400, 600);
    expect(same).toEqual([stroke]);
  });
});
