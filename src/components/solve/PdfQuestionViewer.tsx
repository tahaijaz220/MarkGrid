import { useState, useEffect, useRef, useMemo } from "react";
import { ZoomIn, ZoomOut, ChevronLeft, ChevronRight, CheckCircle2, Bookmark, Circle, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { apiClient } from "@/lib/apiClient.ts";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { mapQuestionsToQpPages } from "../../../shared/qpPageMapper.ts";
import { DirectPaperCanvas, type InkStroke, type StylusTool } from "./DirectPaperCanvas.tsx";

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
  const strokesByPageRef = useRef<Map<number, InkStroke[]>>(new Map());
  const flushActiveCanvasRef = useRef<(() => Promise<void>) | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [scale, setScale] = useState(1.25);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false); // Collapsed by default for distraction-free desk
  const [qpTextPages, setQpTextPages] = useState<string[]>([]);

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

  const handleZoomIn = () => {
    setScale((s) => Math.min(2.5, +(s + 0.15).toFixed(2)));
  };

  const handleZoomOut = () => {
    setScale((s) => Math.max(0.7, +(s - 0.15).toFixed(2)));
  };

  const handleResetZoom = () => {
    setScale(1.25);
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg-canvas)] overflow-hidden">
      {/* Top Document Toolbar */}
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs">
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
            disabled={scale <= 0.7 || isLoading}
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
            disabled={scale >= 2.5 || isLoading}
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
        {/* Question Rail */}
        {sidebarOpen && (
          <aside className="w-48 flex-shrink-0 border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-y-auto p-2 space-y-1 z-20">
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
        <div className="flex-1 overflow-auto bg-[var(--bg-canvas)] p-4 flex items-start justify-center">
          {isLoading && (
            <div className="flex flex-col items-center justify-center p-16 text-xs text-[var(--ink-muted)]">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-transparent mb-3" />
              Loading Question Paper & Annotations...
            </div>
          )}

          {error && (
            <div className="p-8 text-center text-xs text-red-600 max-w-sm my-auto">
              <p className="font-semibold text-sm">Unable to load Question Paper</p>
              <p className="mt-1 text-[var(--ink-secondary)] leading-relaxed">{error}</p>
            </div>
          )}

          {/* Paper Desk Sheet: Rendered PDF + Transparent Ink Overlay */}
          <div
            className={`relative border border-[var(--border-strong)] bg-white transition-opacity select-none ${
              isLoading || error ? "hidden" : "block"
            }`}
            style={{
              width: pageDimensions.width > 0 ? `${pageDimensions.width}px` : "auto",
              height: pageDimensions.height > 0 ? `${pageDimensions.height}px` : "auto",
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
                initialStrokes={strokesByPageRef.current.get(currentPage) ?? []}
                onStrokesChange={(nextStrokes) => {
                  strokesByPageRef.current.set(currentPage, nextStrokes);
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
