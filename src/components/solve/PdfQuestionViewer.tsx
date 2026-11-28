import { useState, useEffect, useLayoutEffect, useRef, useMemo } from "react";
import { ZoomIn, ZoomOut, ChevronLeft, ChevronRight, CheckCircle2, Bookmark, Circle, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { apiClient } from "@/lib/apiClient.ts";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { mapQuestionsToQpPages } from "../../../shared/qpPageMapper.ts";
import { DirectPaperCanvas, type InkStroke, type StylusTool } from "./DirectPaperCanvas.tsx";
import {
  clampZoomScale,
  computeAutoFitScale,
  computePinchScrollOffset,
  getDirectTouches,
  getTouchDistance,
  getTouchMidpoint,
  hasStylusTouch,
  isPenPointer,
  rescaleStrokes,
} from "@/lib/pointerInput.ts";

export interface QuestionNavItem {
  id: string;
  question_number: string;
  page_numbers: number[];
  max_marks: number;
  hasAnswer: boolean;
  isFlagged: boolean;
}

interface PdfQuestionViewerProps {
  qpObjectKey: string;
  questions: QuestionNavItem[];
  activeQuestionId: string;
  attemptId: string;
  stylusTool: StylusTool;
  inkColor: string;
  strokeWidth: number;
  palmRejection: boolean;
  undoTrigger?: number;
  redoTrigger?: number;
  clearTrigger?: number;
  onSelectQuestion: (questionId: string) => void;
  onPageAnnotationSaved?: (pageNumber: number, inkObjectKey: string, scriptObjectKey?: string) => void;
  registerFlush?: (fn: (() => Promise<void>) | null) => void;
  targetPage?: number;
}

export function PdfQuestionViewer({
  qpObjectKey,
  questions,
  activeQuestionId,
  attemptId,
  stylusTool,
  inkColor,
  strokeWidth,
  palmRejection,
  undoTrigger = 0,
  redoTrigger = 0,
  clearTrigger = 0,
  onSelectQuestion,
  onPageAnnotationSaved,
  registerFlush,
  targetPage,
}: PdfQuestionViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const paperSheetRef = useRef<HTMLDivElement | null>(null);
  const [strokesByPage, setStrokesByPage] = useState<
    Map<number, { strokes: InkStroke[]; width: number; height: number }>
  >(() => new Map());
  const flushActiveCanvasRef = useRef<(() => Promise<void>) | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [scale, setScale] = useState(1.25);
  const scaleRef = useRef(scale);
  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);
  const activePenPointerIdsRef = useRef<Set<number>>(new Set());
  const hasManualZoomRef = useRef(false);
  const pendingScrollAdjustRef = useRef<{ scrollLeft: number; scrollTop: number } | null>(null);
  const pinchStateRef = useRef<{
    initialDistance: number;
    initialScale: number;
    currentPreviewRatio: number;
    startOriginX: number;
    startOriginY: number;
    startMidClientX: number;
    startMidClientY: number;
    midpointClientX: number;
    midpointClientY: number;
    active: boolean;
  } | null>(null);
  const [pinchPreview, setPinchPreview] = useState<{
    ratio: number;
    translateX: number;
    translateY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false); // Collapsed by default for distraction-free desk
  const [qpTextPages, setQpTextPages] = useState<string[]>([]);

  // Clear tracked pen pointer IDs on page change or window pointer cancellation so fingers never get blocked
  useEffect(() => {
    activePenPointerIdsRef.current.clear();
  }, [currentPage]);

  useEffect(() => {
    const clearPen = (e: PointerEvent) => {
      if (isPenPointer(e)) {
        activePenPointerIdsRef.current.delete(e.pointerId);
      }
    };
    const clearAllPens = () => {
      activePenPointerIdsRef.current.clear();
    };
    window.addEventListener("pointerup", clearPen);
    window.addEventListener("pointercancel", clearPen);
    window.addEventListener("blur", clearAllPens);
    return () => {
      window.removeEventListener("pointerup", clearPen);
      window.removeEventListener("pointercancel", clearPen);
      window.removeEventListener("blur", clearAllPens);
    };
  }, []);

  // Auto-fit initial PDF scale on mount and orientation/viewport resizes until user manually zooms
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const applyAutoFit = () => {
      if (hasManualZoomRef.current) return;
      const width = container.clientWidth;
      if (width > 0) {
        setScale(computeAutoFitScale(width));
      }
    };

    applyAutoFit();

    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => applyAutoFit());
      ro.observe(container);
      return () => ro.disconnect();
    }

    window.addEventListener("resize", applyAutoFit);
    return () => window.removeEventListener("resize", applyAutoFit);
  }, []);

  // Finger-only 2-finger pinch-to-zoom & stylus scroll guard on the scroll container
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const cancelPinch = () => {
      if (pinchStateRef.current?.active) {
        pinchStateRef.current = null;
        setPinchPreview(null);
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (hasStylusTouch(e.touches) || activePenPointerIdsRef.current.size > 0) {
        if (e.cancelable) e.preventDefault();
        cancelPinch();
        return;
      }

      const directTouches = getDirectTouches(e.touches);
      if (directTouches.length === 2) {
        if (e.cancelable) e.preventDefault();
        const t1 = directTouches[0];
        const t2 = directTouches[1];
        if (!t1 || !t2) return;
        const dist = Math.max(getTouchDistance(t1, t2), 1);
        const mid = getTouchMidpoint(t1, t2);
        const sheetRect = paperSheetRef.current?.getBoundingClientRect();
        const startOriginX = sheetRect ? mid.x - sheetRect.left : 0;
        const startOriginY = sheetRect ? mid.y - sheetRect.top : 0;

        pinchStateRef.current = {
          initialDistance: dist,
          initialScale: scaleRef.current,
          currentPreviewRatio: 1,
          startOriginX,
          startOriginY,
          startMidClientX: mid.x,
          startMidClientY: mid.y,
          midpointClientX: mid.x,
          midpointClientY: mid.y,
          active: true,
        };
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (hasStylusTouch(e.touches) || activePenPointerIdsRef.current.size > 0) {
        if (e.cancelable) e.preventDefault();
        cancelPinch();
        return;
      }

      const pinch = pinchStateRef.current;
      const directTouches = getDirectTouches(e.touches);
      if (!pinch?.active || directTouches.length < 2) return;

      if (e.cancelable) e.preventDefault();
      const t1 = directTouches[0];
      const t2 = directTouches[1];
      if (!t1 || !t2) return;
      const dist = getTouchDistance(t1, t2);
      const mid = getTouchMidpoint(t1, t2);
      const rawRatio = dist / pinch.initialDistance;
      const targetScale = clampZoomScale(pinch.initialScale * rawRatio, 0.5, 3.0);
      const clampedRatio = targetScale / pinch.initialScale;

      pinch.currentPreviewRatio = clampedRatio;
      pinch.midpointClientX = mid.x;
      pinch.midpointClientY = mid.y;

      setPinchPreview({
        ratio: clampedRatio,
        translateX: mid.x - pinch.startMidClientX,
        translateY: mid.y - pinch.startMidClientY,
        originX: pinch.startOriginX,
        originY: pinch.startOriginY,
      });
    };

    const handleTouchEnd = (e: TouchEvent) => {
      const pinch = pinchStateRef.current;
      if (!pinch?.active) return;

      const remainingDirect = getDirectTouches(e.touches);
      if (remainingDirect.length >= 2) return;

      const nextScale = clampZoomScale(+(pinch.initialScale * pinch.currentPreviewRatio).toFixed(2), 0.5, 3.0);
      const prevScale = pinch.initialScale;
      const midX = pinch.midpointClientX;
      const midY = pinch.midpointClientY;
      const panDeltaX = midX - pinch.startMidClientX;
      const panDeltaY = midY - pinch.startMidClientY;

      pinchStateRef.current = null;
      setPinchPreview(null);

      if (Math.abs(nextScale - prevScale) >= 0.01) {
        hasManualZoomRef.current = true;
        const rect = container.getBoundingClientRect();
        const computed = computePinchScrollOffset({
          prevScale,
          nextScale,
          prevScrollLeft: container.scrollLeft,
          prevScrollTop: container.scrollTop,
          midpointInContainerX: pinch.startMidClientX - rect.left,
          midpointInContainerY: pinch.startMidClientY - rect.top,
        });
        pendingScrollAdjustRef.current = {
          scrollLeft: Math.max(0, computed.scrollLeft - panDeltaX),
          scrollTop: Math.max(0, computed.scrollTop - panDeltaY),
        };
        setScale(nextScale);
      }
    };

    container.addEventListener("touchstart", handleTouchStart, { passive: false });
    container.addEventListener("touchmove", handleTouchMove, { passive: false });
    container.addEventListener("touchend", handleTouchEnd);
    container.addEventListener("touchcancel", handleTouchEnd);

    return () => {
      container.removeEventListener("touchstart", handleTouchStart);
      container.removeEventListener("touchmove", handleTouchMove);
      container.removeEventListener("touchend", handleTouchEnd);
      container.removeEventListener("touchcancel", handleTouchEnd);
    };
  }, []);

  useEffect(() => {
    registerFlush?.(async () => {
      await flushActiveCanvasRef.current?.();
    });
    return () => {
      registerFlush?.(null);
    };
  }, [registerFlush]);

  // Canvas dimensions for direct overlay
  const [pageDimensions, setPageDimensions] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  // Auto-repair legacy papers whose questions collapsed onto Page 1 cover sheet
  const resolvedQuestions = useMemo(() => {
    const allCollapsedOnPage1 =
      totalPages > 2 &&
      questions.length > 2 &&
      questions.every((q) => q.page_numbers.length === 0 || (q.page_numbers.length === 1 && q.page_numbers[0] === 1));

    if (allCollapsedOnPage1 && qpTextPages.length > 0) {
      const mapped = mapQuestionsToQpPages(
        qpTextPages,
        questions.map((q, idx) => ({ ...q, order_index: idx })),
      );
      return mapped;
    }
    return questions;
  }, [qpTextPages, questions, totalPages]);

  const activeMappedPage = useMemo(() => {
    const match = resolvedQuestions.find((q) => q.id === activeQuestionId);
    return match?.page_numbers[0] ?? targetPage;
  }, [activeQuestionId, resolvedQuestions, targetPage]);

  // Jump to question page when targetPage or activeMappedPage resolves
  useEffect(() => {
    const pageToJump = activeMappedPage ?? targetPage;
    if (pageToJump && pageToJump >= 1 && pageToJump <= totalPages) {
      setCurrentPage(pageToJump);
    }
  }, [activeMappedPage, targetPage, totalPages]);

  // Load PDF reliably by fetching binary ArrayBuffer
  useEffect(() => {
    let isCancelled = false;

    async function loadPdf() {
      setIsLoading(true);
      setError(null);

      try {
        const presignRes = await apiClient.post<{
          downloadUrl?: string;
          readUrl?: string;
        }>("/api/storage/presign-read", { objectKey: qpObjectKey });

        if (isCancelled) return;

        const downloadUrl = presignRes.downloadUrl || presignRes.readUrl;
        if (!downloadUrl) {
          throw new Error("Storage server did not return a valid download URL");
        }

        // Ensure fully qualified URL for fetch
        const fullUrl = downloadUrl.startsWith("http")
          ? downloadUrl
          : `${window.location.origin}${downloadUrl.startsWith("/") ? "" : "/"}${downloadUrl}`;

        // Fetch binary data directly to avoid CORS range issues
        const response = await fetch(fullUrl);
        if (!response.ok) {
          throw new Error(`Failed to download PDF bytes (${response.status} ${response.statusText})`);
        }
        const arrayBuffer = await response.arrayBuffer();

        if (isCancelled) return;

        const pdfjs = await import("pdfjs-dist");
        if (typeof window !== "undefined" && !pdfjs.GlobalWorkerOptions.workerSrc) {
          pdfjs.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.mjs`;
        }

        // Pass binary data array buffer to getDocument
        const loadingTask = pdfjs.getDocument({
          data: new Uint8Array(arrayBuffer),
          cMapUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/cmaps/",
          cMapPacked: true,
        });

        const doc = await loadingTask.promise;
        if (isCancelled) return;

        setPdfDoc(doc);
        setTotalPages(doc.numPages);
        setIsLoading(false);

        // Extract page text in background to ensure accurate question-to-page sync
        const extracted: string[] = [];
        for (let p = 1; p <= doc.numPages; p++) {
          if (isCancelled) return;
          try {
            const pg = await doc.getPage(p);
            const tc = await pg.getTextContent();
            const txt = tc.items
              .map((it) => ("str" in it ? it.str : ""))
              .filter(Boolean)
              .join(" ");
            extracted.push(txt);
          } catch {
            extracted.push("");
          }
        }
        if (!isCancelled) {
          setQpTextPages(extracted);
        }
      } catch (err: unknown) {
        if (!isCancelled) {
          setError(err instanceof Error ? err.message : "Failed to load Question Paper PDF");
          setIsLoading(false);
        }
      }
    }

    if (qpObjectKey) {
      loadPdf();
    }

    return () => {
      isCancelled = true;
    };
  }, [qpObjectKey]);

  // Render current page on PDF base canvas
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;

    let isRenderingCancelled = false;

    async function renderPage() {
      if (!pdfDoc || !canvasRef.current) return;
      try {
        const page = await pdfDoc.getPage(currentPage);
        if (isRenderingCancelled) return;

        const dpr = window.devicePixelRatio || 1;
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        const ctx = canvas.getContext("2d");

        if (!ctx) return;

        const renderWidth = Math.floor(viewport.width);
        const renderHeight = Math.floor(viewport.height);

        canvas.width = Math.floor(renderWidth * dpr);
        canvas.height = Math.floor(renderHeight * dpr);
        canvas.style.width = `${renderWidth}px`;
        canvas.style.height = `${renderHeight}px`;

        setPageDimensions({ width: renderWidth, height: renderHeight });

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        await page.render({
          canvas,
          canvasContext: ctx,
          viewport,
        }).promise;
      } catch {
        // Page render cancelled or failed
      }
    }

    renderPage();

    return () => {
      isRenderingCancelled = true;
    };
  }, [pdfDoc, currentPage, scale]);

  const syncQuestionToPage = (nextPage: number) => {
    const activeQ = resolvedQuestions.find((q) => q.id === activeQuestionId);
    if (activeQ && activeQ.page_numbers.includes(nextPage)) {
      return;
    }
    const firstOnPage = resolvedQuestions.find((q) => q.page_numbers.includes(nextPage));
    if (firstOnPage) {
      onSelectQuestion(firstOnPage.id);
    }
  };

  const handlePrevPage = () => {
    void flushActiveCanvasRef.current?.();
    setCurrentPage((p) => {
      const next = Math.max(1, p - 1);
      syncQuestionToPage(next);
      return next;
    });
  };

  const handleNextPage = () => {
    void flushActiveCanvasRef.current?.();
    setCurrentPage((p) => {
      const next = Math.min(totalPages, p + 1);
      syncQuestionToPage(next);
      return next;
    });
  };

  // Apply proportional scroll offset after pinch zoom commits new page dimensions
  useLayoutEffect(() => {
    const pending = pendingScrollAdjustRef.current;
    const container = scrollContainerRef.current;
    if (!pending || !container || pageDimensions.width <= 0) return;
    container.scrollLeft = pending.scrollLeft;
    container.scrollTop = pending.scrollTop;
    pendingScrollAdjustRef.current = null;
  }, [pageDimensions]);

  const handleZoomIn = () => {
    hasManualZoomRef.current = true;
    setScale((s) => clampZoomScale(+(s + 0.15).toFixed(2), 0.5, 3.0));
  };

  const handleZoomOut = () => {
    hasManualZoomRef.current = true;
    setScale((s) => clampZoomScale(+(s - 0.15).toFixed(2), 0.5, 3.0));
  };

  const handleResetZoom = () => {
    hasManualZoomRef.current = false;
    const width = scrollContainerRef.current?.clientWidth ?? 1280;
    setScale(computeAutoFitScale(width));
  };

  const savedPageInk = strokesByPage.get(currentPage);
  const currentPageInitialStrokes =
    savedPageInk && pageDimensions.width > 0 && pageDimensions.height > 0
      ? rescaleStrokes(
          savedPageInk.strokes,
          savedPageInk.width,
          savedPageInk.height,
          pageDimensions.width,
          pageDimensions.height,
        )
      : [];

  return (
    <div className="flex h-full flex-col bg-[var(--bg-canvas)] overflow-hidden">
      {/* Top Document Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 sm:px-3 py-1.5 text-xs">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={handlePrevPage}
            disabled={currentPage <= 1 || isLoading}
            title="Previous page"
          >
            <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Button>

          <span className="tabular-mono text-[11px] font-medium text-[var(--ink-secondary)] px-1">
            Page {currentPage} / {totalPages}
          </span>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={handleNextPage}
            disabled={currentPage >= totalPages || isLoading}
            title="Next page"
          >
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Button>
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={handleZoomOut}
            disabled={scale <= 0.5 || isLoading}
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Button>

          <span className="tabular-mono text-[11px] text-[var(--ink-muted)] w-10 text-center">
            {Math.round(scale * 100)}%
          </span>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={handleZoomIn}
            disabled={scale >= 3.0 || isLoading}
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            onClick={handleResetZoom}
            title="Reset zoom"
          >
            <Maximize2 className="h-3 w-3" strokeWidth={1.5} />
          </Button>

          <Button
            type="button"
            variant={sidebarOpen ? "subtle" : "outline"}
            size="sm"
            className="h-7 px-2 text-[11px] ml-1"
            onClick={() => setSidebarOpen((v) => !v)}
          >
            Q-List ({questions.length})
          </Button>
        </div>
      </div>

      {/* Main Body: Collapsible Question Rail + Direct Solving Canvas */}
      <div className="relative flex flex-1 overflow-hidden">
        {/* Mobile Backdrop for Q-List Drawer */}
        {sidebarOpen && (
          <div
            className="absolute inset-0 z-20 bg-black/20 md:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Question Rail (overlay drawer on < md, side rail on >= md) */}
        {sidebarOpen && (
          <aside className="absolute inset-y-0 left-0 z-30 w-56 shadow-lg md:static md:w-48 md:shadow-none flex-shrink-0 border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-y-auto p-2 space-y-1">
            <div className="px-1.5 py-1 text-[10px] font-semibold tracking-wider uppercase text-[var(--ink-muted)]">
              Questions ({questions.length})
            </div>
            {resolvedQuestions.map((q) => {
              const isActive = q.id === activeQuestionId;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    void flushActiveCanvasRef.current?.();
                    onSelectQuestion(q.id);
                    if (q.page_numbers.length > 0 && q.page_numbers[0]) {
                      setCurrentPage(q.page_numbers[0]);
                    }
                  }}
                  className={`w-full flex items-center justify-between px-2 py-1.5 text-xs rounded transition-colors text-left ${
                    isActive
                      ? "bg-[var(--ink-primary)] text-[var(--bg-surface)] font-semibold"
                      : "hover:bg-[var(--bg-elevated)] text-[var(--ink-secondary)]"
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {q.hasAnswer ? (
                      <CheckCircle2
                        className={`h-3 w-3 flex-shrink-0 ${
                          isActive ? "text-[var(--bg-surface)]" : "text-[#059669]"
                        }`}
                        strokeWidth={2}
                      />
                    ) : q.isFlagged ? (
                      <Bookmark
                        className={`h-3 w-3 flex-shrink-0 ${
                          isActive ? "text-[var(--bg-surface)]" : "text-[#D97706]"
                        }`}
                        strokeWidth={2}
                      />
                    ) : (
                      <Circle
                        className={`h-2.5 w-2.5 flex-shrink-0 ${
                          isActive ? "text-[var(--bg-surface)]/60" : "text-[var(--ink-muted)]"
                        }`}
                        strokeWidth={1.5}
                      />
                    )}
                    <span className="truncate font-mono">{q.question_number}</span>
                  </div>

                  <span
                    className={`tabular-mono text-[10px] ${
                      isActive ? "text-[var(--bg-surface)]/80" : "text-[var(--ink-muted)]"
                    }`}
                  >
                    [{q.max_marks}]
                  </span>
                </button>
              );
            })}
          </aside>
        )}

        {/* Question Paper with Direct-On-Paper Writing Layer */}
        <div
          ref={scrollContainerRef}
          onPointerDownCapture={(e) => {
            if (isPenPointer(e)) {
              activePenPointerIdsRef.current.add(e.pointerId);
            }
          }}
          onPointerUpCapture={(e) => {
            if (isPenPointer(e)) {
              activePenPointerIdsRef.current.delete(e.pointerId);
            }
          }}
          onPointerCancelCapture={(e) => {
            if (isPenPointer(e)) {
              activePenPointerIdsRef.current.delete(e.pointerId);
            }
          }}
          className="flex-1 overflow-auto bg-[var(--bg-canvas)] p-2 sm:p-4 pb-24 flex items-start"
          style={{
            overscrollBehavior: "contain",
            touchAction: "pan-x pan-y",
          }}
        >
          {isLoading && (
            <div className="mx-auto flex flex-col items-center justify-center p-16 text-xs text-[var(--ink-muted)]">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-transparent mb-3" />
              Loading Question Paper & Annotations...
            </div>
          )}

          {error && (
            <div className="mx-auto p-8 text-center text-xs text-red-600 max-w-sm my-auto">
              <p className="font-semibold text-sm">Unable to load Question Paper</p>
              <p className="mt-1 text-[var(--ink-secondary)] leading-relaxed">{error}</p>
            </div>
          )}

          {/* Paper Desk Sheet: Rendered PDF + Transparent Ink Overlay */}
          <div
            ref={paperSheetRef}
            className={`mx-auto shrink-0 relative border border-[var(--border-strong)] bg-white transition-opacity select-none ${
              isLoading || error ? "hidden" : "block"
            }`}
            style={{
              width: pageDimensions.width > 0 ? `${pageDimensions.width}px` : "auto",
              height: pageDimensions.height > 0 ? `${pageDimensions.height}px` : "auto",
              transform: pinchPreview
                ? `translate(${pinchPreview.translateX}px, ${pinchPreview.translateY}px) scale(${pinchPreview.ratio})`
                : undefined,
              transformOrigin: pinchPreview ? `${pinchPreview.originX}px ${pinchPreview.originY}px` : undefined,
              willChange: pinchPreview ? "transform" : undefined,
            }}
          >
            {/* Base PDF Canvas Layer */}
            <canvas ref={canvasRef} className="block" />

            {/* Direct-on-Paper Stylus Writing Canvas Layer */}
            {pageDimensions.width > 0 && pageDimensions.height > 0 && (
              <DirectPaperCanvas
                key={`page-ink-${currentPage}`}
                pageNumber={currentPage}
                attemptId={attemptId}
                questionId={activeQuestionId}
                tool={stylusTool}
                color={inkColor}
                strokeWidth={strokeWidth}
                palmRejection={palmRejection}
                width={pageDimensions.width}
                height={pageDimensions.height}
                basePdfCanvasRef={canvasRef}
                initialStrokes={currentPageInitialStrokes}
                onStrokesChange={(nextStrokes) => {
                  setStrokesByPage((prev) => {
                    const existing = prev.get(currentPage);
                    if (
                      existing &&
                      existing.strokes === nextStrokes &&
                      existing.width === pageDimensions.width &&
                      existing.height === pageDimensions.height
                    ) {
                      return prev;
                    }
                    const next = new Map(prev);
                    next.set(currentPage, {
                      strokes: nextStrokes,
                      width: pageDimensions.width,
                      height: pageDimensions.height,
                    });
                    return next;
                  });
                }}
                registerFlush={(fn) => {
                  flushActiveCanvasRef.current = fn;
                }}
                undoTrigger={undoTrigger}
                redoTrigger={redoTrigger}
                clearTrigger={clearTrigger}
                onSaved={(inkKey, scriptKey) => {
                  if (onPageAnnotationSaved) {
                    onPageAnnotationSaved(currentPage, inkKey, scriptKey);
                  }
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
