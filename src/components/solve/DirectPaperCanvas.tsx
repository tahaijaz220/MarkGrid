import { useState, useRef, useEffect, useCallback } from "react";
import { uploadFileToR2 } from "@/lib/uploadFile.ts";
import {
  attachNonPassiveTouchGuard,
  getCanvasTouchAction,
  isPenPointer,
  rescaleStroke,
  rescaleStrokes,
  shouldIgnorePointerForDrawing,
  shouldPreventNativeTouch,
} from "@/lib/pointerInput.ts";

export type StylusTool = "pen" | "highlighter" | "eraser";

export interface Point {
  x: number;
  y: number;
  pressure: number;
}

export interface InkStroke {
  tool: StylusTool;
  color: string;
  width: number;
  points: Point[];
}

interface DirectPaperCanvasProps {
  pageNumber: number;
  attemptId: string;
  questionId: string;
  tool: StylusTool;
  color: string;
  strokeWidth: number;
  palmRejection: boolean; // When true, ONLY pointerType === "pen" or "mouse" draws! Palms/fingers are ignored
  width: number;
  height: number;
  basePdfCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  initialStrokes?: InkStroke[];
  onStrokesChange?: (strokes: InkStroke[]) => void;
  onSaved?: (inkObjectKey: string, scriptObjectKey?: string) => void;
  registerFlush?: (fn: (() => Promise<void>) | null) => void;
  undoTrigger?: number;
  redoTrigger?: number;
  clearTrigger?: number;
}

export function DirectPaperCanvas({
  pageNumber,
  attemptId,
  questionId,
  tool,
  color,
  strokeWidth,
  palmRejection,
  width,
  height,
  basePdfCanvasRef,
  initialStrokes = [],
  onStrokesChange,
  onSaved,
  registerFlush,
  undoTrigger = 0,
  redoTrigger = 0,
  clearTrigger = 0,
}: DirectPaperCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [strokes, setStrokes] = useState<InkStroke[]>(initialStrokes);
  const strokesRef = useRef<InkStroke[]>(initialStrokes);
  const [redoStack, setRedoStack] = useState<InkStroke[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const currentStrokeRef = useRef<InkStroke | null>(null);
  const activePenPointerIdRef = useRef<number | null>(null);
  const palmRejectionRef = useRef<boolean>(palmRejection);
  useEffect(() => {
    palmRejectionRef.current = palmRejection;
  }, [palmRejection]);
  const prevSizeRef = useRef<{ width: number; height: number }>({ width, height });
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDirtyRef = useRef(false);

  // Prevent iPadOS Safari/WebKit from scrolling ancestor containers when writing with Apple Pencil
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return attachNonPassiveTouchGuard(canvas, (e) =>
      shouldPreventNativeTouch({
        palmRejection: palmRejectionRef.current,
        touches: e.touches,
        activePenPointerId: activePenPointerIdRef.current,
      }),
    );
  }, []);

  // Keep strokesRef synchronized for async auto-save timeouts and page persistence
  useEffect(() => {
    strokesRef.current = strokes;
    onStrokesChange?.(strokes);
  }, [strokes, onStrokesChange]);

  // Redraw all strokes on the transparent overlay (reads strokesRef so synchronous size changes redraw immediately)
  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const stroke of strokesRef.current) {
      if (stroke.points.length === 0) continue;

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (stroke.tool === "eraser") {
        ctx.globalCompositeOperation = "destination-out";
        ctx.strokeStyle = "rgba(0,0,0,1)";
        ctx.lineWidth = stroke.width * 6;
      } else if (stroke.tool === "highlighter") {
        ctx.globalCompositeOperation = "multiply";
        ctx.strokeStyle = "rgba(254, 240, 138, 0.45)"; // Soft Cambridge yellow highlight
        ctx.lineWidth = stroke.width * 5;
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = stroke.color;
        ctx.lineWidth = stroke.width;
      }

      if (stroke.points.length === 1) {
        const pt = stroke.points[0];
        if (pt && stroke.tool !== "eraser") {
          ctx.fillStyle = stroke.tool === "highlighter" ? "rgba(254, 240, 138, 0.45)" : stroke.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, Math.max(0.75, ctx.lineWidth / 2), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        continue;
      }

      ctx.beginPath();
      const first = stroke.points[0]!;
      ctx.moveTo(first.x, first.y);

      for (let i = 1; i < stroke.points.length; i++) {
        const pt = stroke.points[i]!;
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
      ctx.restore();
    }
  }, []);

  // Handle external triggers (undo, redo, clear)
  const prevUndoRef = useRef(undoTrigger);
  useEffect(() => {
    if (undoTrigger !== prevUndoRef.current) {
      prevUndoRef.current = undoTrigger;
      if (strokes.length > 0) {
        const popped = strokes[strokes.length - 1]!;
        setStrokes((prev) => prev.slice(0, prev.length - 1));
        setRedoStack((prev) => [...prev, popped]);
        isDirtyRef.current = true;
        if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = setTimeout(() => {
          void saveAnnotationToR2();
        }, 800);
      }
    }
  }, [undoTrigger, strokes]);

  const prevRedoRef = useRef(redoTrigger);
  useEffect(() => {
    if (redoTrigger !== prevRedoRef.current) {
      prevRedoRef.current = redoTrigger;
      if (redoStack.length > 0) {
        const popped = redoStack[redoStack.length - 1]!;
        setRedoStack((prev) => prev.slice(0, prev.length - 1));
        setStrokes((prev) => [...prev, popped]);
        isDirtyRef.current = true;
        if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = setTimeout(() => {
          void saveAnnotationToR2();
        }, 800);
      }
    }
  }, [redoTrigger, redoStack]);

  const prevClearRef = useRef(clearTrigger);
  useEffect(() => {
    if (clearTrigger !== prevClearRef.current) {
      prevClearRef.current = clearTrigger;
      setStrokes([]);
      setRedoStack([]);
      isDirtyRef.current = false;
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    }
  }, [clearTrigger]);

  // Sync canvas dimensions and rescale stored ink proportionally on zoom
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;

    const prev = prevSizeRef.current;
    if (prev.width > 0 && prev.height > 0 && (prev.width !== width || prev.height !== height)) {
      const rescaled = rescaleStrokes(strokesRef.current, prev.width, prev.height, width, height);
      strokesRef.current = rescaled;
      setStrokes(rescaled);
      if (currentStrokeRef.current) {
        currentStrokeRef.current = rescaleStroke(
          currentStrokeRef.current,
          prev.width,
          prev.height,
          width,
          height,
        );
      }
    }
    prevSizeRef.current = { width, height };

    canvas.width = width;
    canvas.height = height;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    redrawCanvas();
  }, [width, height, strokes, redrawCanvas]);

  // Palm Rejection & Pointer Events
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // PALM REJECTION CHECK:
    // If palmRejection is active, ignore touches (fingers/palms). Only allow stylus (pen) or mouse.
    if (shouldIgnorePointerForDrawing(e.pointerType, palmRejection)) {
      return;
    }
    if (activePenPointerIdRef.current !== null && !isPenPointer(e)) {
      return;
    }

    if (isPenPointer(e)) {
      activePenPointerIdRef.current = e.pointerId;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture failure
    }

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const pressure = e.pressure && e.pressure > 0 ? e.pressure : 0.5;

    const dynamicWidth =
      tool === "eraser"
        ? strokeWidth * 4
        : tool === "highlighter"
        ? strokeWidth * 4
        : strokeWidth * (pressure * 1.4 + 0.4);

    const newStroke: InkStroke = {
      tool,
      color,
      width: dynamicWidth,
      points: [{ x, y, pressure }],
    };

    currentStrokeRef.current = newStroke;
    setIsDrawing(true);
    setRedoStack([]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !currentStrokeRef.current) return;
    if (shouldIgnorePointerForDrawing(e.pointerType, palmRejection)) return;
    if (activePenPointerIdRef.current !== null && e.pointerId !== activePenPointerIdRef.current) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const pressure = e.pressure && e.pressure > 0 ? e.pressure : 0.5;

    currentStrokeRef.current.points.push({ x, y, pressure });

    // Live render the latest line segment
    const ctx = canvas.getContext("2d");
    if (ctx && currentStrokeRef.current.points.length >= 2) {
      const len = currentStrokeRef.current.points.length;
      const prev = currentStrokeRef.current.points[len - 2]!;
      const curr = currentStrokeRef.current.points[len - 1]!;

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (tool === "eraser") {
        ctx.globalCompositeOperation = "destination-out";
        ctx.strokeStyle = "rgba(0,0,0,1)";
        ctx.lineWidth = strokeWidth * 6;
      } else if (tool === "highlighter") {
        ctx.globalCompositeOperation = "multiply";
        ctx.strokeStyle = "rgba(254, 240, 138, 0.45)";
        ctx.lineWidth = strokeWidth * 5;
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = color;
        ctx.lineWidth = currentStrokeRef.current.width;
      }

      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();
      ctx.restore();
    }
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePenPointerIdRef.current === e.pointerId) {
      activePenPointerIdRef.current = null;
    }
    if (!isDrawing) return;
    setIsDrawing(false);

    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore pointer release failure
    }

    if (currentStrokeRef.current && currentStrokeRef.current.points.length > 0) {
      const completed = currentStrokeRef.current;
      const nextStrokes = [...strokesRef.current, completed];
      strokesRef.current = nextStrokes;
      setStrokes(nextStrokes);
      currentStrokeRef.current = null;

      // Mark dirty and schedule auto-save after 900ms of inactivity
      isDirtyRef.current = true;
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
      autoSaveTimerRef.current = setTimeout(() => {
        void saveAnnotationToR2();
      }, 900);
    }
  };

  const saveAnnotationToR2 = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || strokesRef.current.length === 0) {
      isDirtyRef.current = false;
      return;
    }

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }

    try {
      // Synchronously capture BOTH ink and composite bitmaps BEFORE any async upload
      // so rapid page turns or submits never mix page N ink with page N+1 PDF canvas.
      const exportCanvas = document.createElement("canvas");
      exportCanvas.width = canvas.width;
      exportCanvas.height = canvas.height;
      const exportCtx = exportCanvas.getContext("2d");
      if (!exportCtx) return;

      exportCtx.fillStyle = "#FFFFFF";
      exportCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
      exportCtx.drawImage(canvas, 0, 0);

      let scriptCanvas: HTMLCanvasElement | null = null;
      const basePdfCanvas = basePdfCanvasRef?.current;
      if (basePdfCanvas && basePdfCanvas.width > 0 && basePdfCanvas.height > 0) {
        scriptCanvas = document.createElement("canvas");
        scriptCanvas.width = canvas.width;
        scriptCanvas.height = canvas.height;
        const scriptCtx = scriptCanvas.getContext("2d");
        if (scriptCtx) {
          scriptCtx.fillStyle = "#FFFFFF";
          scriptCtx.fillRect(0, 0, scriptCanvas.width, scriptCanvas.height);
          scriptCtx.drawImage(basePdfCanvas, 0, 0, scriptCanvas.width, scriptCanvas.height);
          scriptCtx.drawImage(canvas, 0, 0, scriptCanvas.width, scriptCanvas.height);
        }
      }

      const [blob, scriptBlob] = await Promise.all([
        new Promise<Blob | null>((resolve) => {
          exportCanvas.toBlob((b) => resolve(b), "image/webp", 0.9);
        }),
        scriptCanvas
          ? new Promise<Blob | null>((resolve) => {
              scriptCanvas.toBlob((b) => resolve(b), "image/webp", 0.88);
            })
          : Promise.resolve(null),
      ]);

      if (!blob) return;

      const { objectKey: inkKey } = await uploadFileToR2(blob, {
        fileType: "answer",
        attemptId,
        questionId: `${questionId}-ink-p${pageNumber}`,
      });

      let scriptKey: string | undefined;
      if (scriptBlob) {
        const uploadedScript = await uploadFileToR2(scriptBlob, {
          fileType: "answer",
          attemptId,
          questionId: `${questionId}-script-p${pageNumber}`,
        });
        scriptKey = uploadedScript.objectKey;
      }

      isDirtyRef.current = false;
      if (onSaved) {
        onSaved(inkKey, scriptKey);
      }
    } catch (err) {
      console.error("Auto-save annotated paper failed:", err);
    }
  }, [attemptId, basePdfCanvasRef, onSaved, pageNumber, questionId]);

  const flushAnnotation = useCallback(async () => {
    if (isDirtyRef.current && strokesRef.current.length > 0) {
      await saveAnnotationToR2();
    } else if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
  }, [saveAnnotationToR2]);

  useEffect(() => {
    registerFlush?.(flushAnnotation);
    return () => {
      registerFlush?.(null);
      if (isDirtyRef.current && strokesRef.current.length > 0) {
        void saveAnnotationToR2();
      } else if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [flushAnnotation, registerFlush, saveAnnotationToR2]);

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishStroke}
      onPointerCancel={finishStroke}
      onLostPointerCapture={finishStroke}
      className={`absolute inset-0 z-10 select-none ${
        tool === "eraser"
          ? "cursor-cell"
          : tool === "highlighter"
          ? "cursor-crosshair"
          : "cursor-crosshair"
      }`}
      style={{
        touchAction: getCanvasTouchAction(palmRejection),
      }}
    />
  );
}
