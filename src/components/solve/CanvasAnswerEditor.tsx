import { useState, useRef, useEffect, useCallback } from "react";
import { Pen, Eraser, RotateCcw, RotateCw, Trash2, Grid, Check, Loader2, ShieldCheck, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { uploadFileToR2 } from "@/lib/uploadFile.ts";
import {
  attachNonPassiveTouchGuard,
  getCanvasTouchAction,
  isPenPointer,
  shouldIgnorePointerForDrawing,
  shouldPreventNativeTouch,
} from "@/lib/pointerInput.ts";

interface CanvasAnswerEditorProps {
  attemptId: string;
  questionId: string;
  initialObjectKeys?: string[];
  onSaved: (objectKeys: string[]) => void;
}

type ToolMode = "pen" | "eraser";
type GridStyle = "blank" | "lined" | "grid";

interface Point {
  x: number;
  y: number;
  pressure: number;
}

interface Stroke {
  tool: ToolMode;
  color: string;
  width: number;
  points: Point[];
}

export function CanvasAnswerEditor({
  attemptId,
  questionId,
  initialObjectKeys = [],
  onSaved,
}: CanvasAnswerEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<ToolMode>("pen");
  const [color, setColor] = useState<string>("#09090B"); // Black default
  const [strokeWidth, setStrokeWidth] = useState<number>(2);
  const [gridStyle, setGridStyle] = useState<GridStyle>("lined");
  const [palmRejection, setPalmRejection] = useState<boolean>(true);

  const [isDrawing, setIsDrawing] = useState(false);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [redoStack, setRedoStack] = useState<Stroke[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const currentStrokeRef = useRef<Stroke | null>(null);
  const activePenPointerIdRef = useRef<number | null>(null);
  const palmRejectionRef = useRef<boolean>(palmRejection);
  useEffect(() => {
    palmRejectionRef.current = palmRejection;
  }, [palmRejection]);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  // Redraw canvas content including background grid and all strokes
  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    // Clear background
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);

    // Draw background guide lines if requested
    if (gridStyle === "lined") {
      ctx.strokeStyle = "#E4E4E7";
      ctx.lineWidth = 1;
      const lineSpacing = 28;
      for (let y = lineSpacing; y < height; y += lineSpacing) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
    } else if (gridStyle === "grid") {
      ctx.strokeStyle = "#F4F4F5";
      ctx.lineWidth = 1;
      const gridSize = 20;
      for (let x = gridSize; x < width; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = gridSize; y < height; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
    }

    // Draw recorded strokes
    for (const stroke of strokes) {
      if (stroke.points.length < 2) continue;

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (stroke.tool === "eraser") {
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = stroke.width * 5;
      } else {
        ctx.strokeStyle = stroke.color;
        ctx.lineWidth = stroke.width;
      }

      ctx.beginPath();
      const firstPoint = stroke.points[0]!;
      ctx.moveTo(firstPoint.x, firstPoint.y);

      for (let i = 1; i < stroke.points.length; i++) {
        const p = stroke.points[i]!;
        ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      ctx.restore();
    }
  }, [gridStyle, strokes]);

  // Set up high-DPI canvas size and redraw
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const parent = canvas.parentElement;
    if (!parent) return;

    const rect = parent.getBoundingClientRect();
    const targetWidth = Math.max(600, Math.floor(rect.width));
    const targetHeight = Math.max(650, Math.floor(rect.height || 650));

    canvas.width = targetWidth;
    canvas.height = targetHeight;
    canvas.style.width = `${targetWidth}px`;
    canvas.style.height = `${targetHeight}px`;

    redrawCanvas();
  }, [redrawCanvas]);

  // Handle pointer down (mouse, stylus, touch)
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (shouldIgnorePointerForDrawing(e.pointerType, palmRejection)) {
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

    const newStroke: Stroke = {
      tool,
      color,
      width: strokeWidth * (pressure * 1.5 + 0.5),
      points: [{ x, y, pressure }],
    };

    currentStrokeRef.current = newStroke;
    setIsDrawing(true);
    setRedoStack([]); // Clear redo stack on new action
  };

  // Handle pointer move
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

    // Live draw the latest segment
    const ctx = canvas.getContext("2d");
    if (ctx && currentStrokeRef.current.points.length >= 2) {
      const len = currentStrokeRef.current.points.length;
      const prev = currentStrokeRef.current.points[len - 2]!;
      const curr = currentStrokeRef.current.points[len - 1]!;

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (currentStrokeRef.current.tool === "eraser") {
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = strokeWidth * 5;
      } else {
        ctx.strokeStyle = currentStrokeRef.current.color;
        ctx.lineWidth = currentStrokeRef.current.width;
      }

      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();
      ctx.restore();
    }
  };

  // Commit stroke and schedule debounced WebP upload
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
      // Ignore pointer capture release failure
    }

    if (currentStrokeRef.current && currentStrokeRef.current.points.length > 0) {
      const finishedStroke = currentStrokeRef.current;
      setStrokes((prev) => [...prev, finishedStroke]);
      currentStrokeRef.current = null;

      // Debounce auto-save WebP export
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
      autoSaveTimerRef.current = setTimeout(() => {
        saveCanvasToR2();
      }, 1500);
    }
  };

  // Export canvas to WebP and upload directly to R2
  const saveCanvasToR2 = async () => {
    const canvas = canvasRef.current;
    if (!canvas || strokes.length === 0) return;

    setIsUploading(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((b) => resolve(b), "image/webp", 0.9);
      });

      if (!blob) throw new Error("Could not create WebP blob from canvas");

      const { objectKey } = await uploadFileToR2(blob, {
        fileType: "answer",
        attemptId,
        questionId,
      });

      setLastSavedTime(new Date().toLocaleTimeString());
      onSaved([objectKey]);
    } catch (err) {
      console.error("Auto-save canvas failed:", err);
    } finally {
      setIsUploading(false);
    }
  };

  const handleUndo = () => {
    if (strokes.length === 0) return;
    const popped = strokes[strokes.length - 1]!;
    setStrokes((prev) => prev.slice(0, prev.length - 1));
    setRedoStack((prev) => [...prev, popped]);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const popped = redoStack[redoStack.length - 1]!;
    setRedoStack((prev) => prev.slice(0, prev.length - 1));
    setStrokes((prev) => [...prev, popped]);
  };

  const handleClear = () => {
    if (window.confirm("Clear all canvas drawings for this question?")) {
      setStrokes([]);
      setRedoStack([]);
      redrawCanvas();
    }
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg-canvas)]">
      {/* Canvas Tooling Controls */}
      <div className="flex flex-wrap items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs gap-2">
        <div className="flex items-center gap-1">
          {/* Tool: Pen */}
          <Button
            type="button"
            variant={tool === "pen" ? "default" : "outline"}
            size="sm"
            className="h-7 w-7 p-0"
            onClick={() => setTool("pen")}
            title="Pen tool"
          >
            <Pen className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Button>

          {/* Tool: Eraser */}
          <Button
            type="button"
            variant={tool === "eraser" ? "default" : "outline"}
            size="sm"
            className="h-7 w-7 p-0"
            onClick={() => setTool("eraser")}
            title="Eraser tool"
          >
            <Eraser className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Button>

          {/* Ink Color Picker */}
          {tool === "pen" && (
            <div className="flex items-center gap-1 ml-1.5 pl-1.5 border-l border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => setColor("#09090B")}
                className={`h-5 w-5 rounded-full border bg-[#09090B] transition-transform ${
                  color === "#09090B" ? "scale-110 ring-2 ring-[var(--ring-focus)] ring-offset-1" : "opacity-80"
                }`}
                title="Black ink"
              />
              <button
                type="button"
                onClick={() => setColor("#0284C7")}
                className={`h-5 w-5 rounded-full border bg-[#0284C7] transition-transform ${
                  color === "#0284C7" ? "scale-110 ring-2 ring-[var(--ring-focus)] ring-offset-1" : "opacity-80"
                }`}
                title="Cambridge Blue ink"
              />
            </div>
          )}

          {/* Stroke Width Picker */}
          <div className="flex items-center gap-1 ml-1 pl-1 border-l border-[var(--border-hairline)]">
            {[1.5, 3, 5].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setStrokeWidth(w)}
                className={`h-6 w-6 rounded flex items-center justify-center text-[10px] tabular-mono transition-colors ${
                  strokeWidth === w
                    ? "bg-[var(--bg-elevated)] font-bold text-[var(--ink-primary)] border border-[var(--border-strong)]"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {w}
              </button>
            ))}
          </div>

          {/* Grid Background Switcher */}
          <div className="flex items-center gap-1 ml-1 pl-1 border-l border-[var(--border-hairline)]">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-[11px] gap-1"
              onClick={() => {
                setGridStyle((prev) => (prev === "blank" ? "lined" : prev === "lined" ? "grid" : "blank"));
              }}
              title="Toggle background grid/lines"
            >
              <Grid className="h-3 w-3" strokeWidth={1.5} />
              <span className="capitalize">{gridStyle}</span>
            </Button>
          </div>

          {/* Palm Rejection Toggle */}
          <div className="flex items-center gap-1 ml-1 pl-1 border-l border-[var(--border-hairline)]">
            <Button
              type="button"
              variant={palmRejection ? "default" : "outline"}
              size="sm"
              className="h-7 px-2 text-[11px] gap-1"
              onClick={() => setPalmRejection((v) => !v)}
              title={
                palmRejection
                  ? "Stylus Protected: Only Apple Pencil / stylus writes; fingers pan."
                  : "Touch Drawing: Finger touches also write."
              }
            >
              {palmRejection ? (
                <>
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span className="hidden sm:inline">Stylus Only</span>
                </>
              ) : (
                <>
                  <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span className="hidden sm:inline">Touch Draw</span>
                </>
              )}
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Undo / Redo */}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={handleUndo}
            disabled={strokes.length === 0}
            title="Undo"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Redo"
          >
            <RotateCw className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0 text-[var(--ink-muted)] hover:text-red-600"
            onClick={handleClear}
            disabled={strokes.length === 0}
            title="Clear canvas"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Button>

          {/* Auto-Save Status */}
          <div className="flex items-center gap-1 text-[11px] text-[var(--ink-muted)] ml-2">
            {isUploading ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin text-[var(--ink-primary)]" />
                <span>Saving...</span>
              </>
            ) : lastSavedTime ? (
              <>
                <Check className="h-3 w-3 text-[#059669]" strokeWidth={2} />
                <span className="tabular-mono text-[10px]">Saved {lastSavedTime}</span>
              </>
            ) : initialObjectKeys.length > 0 ? (
              <span className="tabular-mono text-[10px]">Saved</span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Drawing Canvas Area */}
      <div
        className="relative flex-1 overflow-auto bg-[var(--bg-canvas)] p-3 flex items-start"
        style={{
          overscrollBehavior: "contain",
          touchAction: palmRejection ? "pan-x pan-y pinch-zoom" : "none",
        }}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          onLostPointerCapture={finishStroke}
          className="mx-auto shrink-0 border border-[var(--border-hairline)] rounded bg-white cursor-crosshair select-none"
          style={{
            touchAction: getCanvasTouchAction(palmRejection),
          }}
        />
      </div>
    </div>
  );
}
