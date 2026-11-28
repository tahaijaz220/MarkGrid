export interface PointerLike {
  pointerType?: string;
}

export interface TouchLike {
  identifier: number;
  clientX: number;
  clientY: number;
  touchType?: string;
}

export interface TouchTypeCandidate {
  clientX: number;
  clientY: number;
  touchType?: string;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface ScalablePoint {
  x: number;
  y: number;
  pressure: number;
}

export interface ScalableStroke<P extends ScalablePoint = ScalablePoint> {
  width: number;
  points: P[];
}

export function isPenPointer(e: PointerLike): boolean {
  return e.pointerType === "pen";
}

export function isTouchPointer(e: PointerLike): boolean {
  return e.pointerType === "touch";
}

export function isMousePointer(e: PointerLike): boolean {
  return e.pointerType === "mouse";
}

export function shouldIgnorePointerForDrawing(pointerType: string, palmRejection: boolean): boolean {
  return palmRejection && pointerType === "touch";
}

export function getCanvasTouchAction(palmRejection: boolean): "pan-x pan-y pinch-zoom" | "none" {
  return palmRejection ? "pan-x pan-y pinch-zoom" : "none";
}

export function hasStylusTouch(
  touches: ArrayLike<TouchTypeCandidate | { touchType?: string }> | null | undefined,
): boolean {
  if (!touches) return false;
  for (let i = 0; i < touches.length; i++) {
    const t = touches[i] as { touchType?: string } | undefined;
    if (t?.touchType === "stylus") {
      return true;
    }
  }
  return false;
}

export function getDirectTouches<T extends TouchTypeCandidate>(
  touches: ArrayLike<T> | null | undefined,
): T[] {
  if (!touches) return [];
  const result: T[] = [];
  for (let i = 0; i < touches.length; i++) {
    const t = touches[i];
    if (t && t.touchType !== "stylus") {
      result.push(t);
    }
  }
  return result;
}

export function shouldPreventNativeTouch(opts: {
  palmRejection: boolean;
  touches?: ArrayLike<TouchTypeCandidate | { touchType?: string }> | null;
  activePenPointerId: number | null;
}): boolean {
  if (!opts.palmRejection) return true;
  if (opts.activePenPointerId !== null) return true;
  return hasStylusTouch(opts.touches);
}

export function attachNonPassiveTouchGuard(
  element: HTMLElement,
  shouldPrevent: (e: TouchEvent) => boolean,
): () => void {
  const handleTouch = (e: TouchEvent) => {
    if (shouldPrevent(e) && e.cancelable) {
      e.preventDefault();
    }
  };

  element.addEventListener("touchstart", handleTouch, { passive: false });
  element.addEventListener("touchmove", handleTouch, { passive: false });

  return () => {
    element.removeEventListener("touchstart", handleTouch);
    element.removeEventListener("touchmove", handleTouch);
  };
}

export function getTouchDistance(
  t1: Pick<TouchLike, "clientX" | "clientY">,
  t2: Pick<TouchLike, "clientX" | "clientY">,
): number {
  return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}

export function getTouchMidpoint(
  t1: Pick<TouchLike, "clientX" | "clientY">,
  t2: Pick<TouchLike, "clientX" | "clientY">,
): Point2D {
  return {
    x: (t1.clientX + t2.clientX) / 2,
    y: (t1.clientY + t2.clientY) / 2,
  };
}

export function clampZoomScale(scale: number, min = 0.5, max = 3.0): number {
  if (!Number.isFinite(scale)) return min;
  return Math.min(max, Math.max(min, scale));
}

export function computeAutoFitScale(containerWidth: number, pageWidthPt = 595): number {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return 1.25;
  const availableWidth = Math.max(200, containerWidth - 32);
  const fitScale = availableWidth / pageWidthPt;
  if (fitScale >= 1.25) return 1.25;
  return clampZoomScale(+fitScale.toFixed(2), 0.5, 1.25);
}

export function computePinchScrollOffset(opts: {
  prevScale: number;
  nextScale: number;
  prevScrollLeft: number;
  prevScrollTop: number;
  midpointInContainerX: number;
  midpointInContainerY: number;
}): { scrollLeft: number; scrollTop: number } {
  if (opts.prevScale <= 0 || opts.nextScale <= 0) {
    return { scrollLeft: opts.prevScrollLeft, scrollTop: opts.prevScrollTop };
  }
  const ratio = opts.nextScale / opts.prevScale;
  const contentX = opts.prevScrollLeft + opts.midpointInContainerX;
  const contentY = opts.prevScrollTop + opts.midpointInContainerY;
  return {
    scrollLeft: Math.max(0, contentX * ratio - opts.midpointInContainerX),
    scrollTop: Math.max(0, contentY * ratio - opts.midpointInContainerY),
  };
}

export function rescaleStroke<T extends ScalableStroke>(
  stroke: T,
  prevWidth: number,
  prevHeight: number,
  nextWidth: number,
  nextHeight: number,
): T {
  if (
    prevWidth <= 0 ||
    prevHeight <= 0 ||
    nextWidth <= 0 ||
    nextHeight <= 0 ||
    (prevWidth === nextWidth && prevHeight === nextHeight)
  ) {
    return stroke;
  }

  const scaleX = nextWidth / prevWidth;
  const scaleY = nextHeight / prevHeight;
  const scaleW = (scaleX + scaleY) / 2;

  return {
    ...stroke,
    width: stroke.width * scaleW,
    points: stroke.points.map((pt) => ({
      ...pt,
      x: pt.x * scaleX,
      y: pt.y * scaleY,
    })),
  };
}

export function rescaleStrokes<T extends ScalableStroke>(
  strokes: T[],
  prevWidth: number,
  prevHeight: number,
  nextWidth: number,
  nextHeight: number,
): T[] {
  if (
    strokes.length === 0 ||
    prevWidth <= 0 ||
    prevHeight <= 0 ||
    nextWidth <= 0 ||
    nextHeight <= 0 ||
    (prevWidth === nextWidth && prevHeight === nextHeight)
  ) {
    return strokes;
  }

  return strokes.map((s) => rescaleStroke(s, prevWidth, prevHeight, nextWidth, nextHeight));
}
