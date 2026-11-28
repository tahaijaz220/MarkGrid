import { useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { apiClient, getApiBaseUrl } from "@/lib/apiClient.ts";
import { buildPdfFromJpegPages, canvasToJpegPage, type GradedPdfPageImage } from "@/lib/pdfExport.ts";
import { mapQuestionsToQpPages } from "../../../shared/qpPageMapper.ts";
import { QuestionReviewCard } from "./QuestionReviewCard.tsx";
import type {
  PaperInsightSummaryDto,
  ReviewAppealEntry,
  ReviewAttempt,
  ReviewQuestion,
  ReviewRedPenMark,
  ReviewResponse,
} from "./types.ts";
import { toast } from "sonner";

interface GradedPdfViewerProps {
  qpObjectKey?: string;
  paperCode: string;
  paperType: "mcq" | "structured";
  questions: ReviewQuestion[];
  responses: ReviewResponse[];
  signedImageUrls: Record<string, string>;
  loadingImages: boolean;
  onAppealSuccess: (payload: {
    response: ReviewResponse;
    appeal: ReviewAppealEntry;
    attempt: ReviewAttempt;
    summary: PaperInsightSummaryDto | null;
  }) => void;
}

interface PositionedRedMark extends ReviewRedPenMark {
  questionId: string;
  questionNumber: string;
}

function buildFallbackRedMarksForQuestion(
  q: ReviewQuestion,
  r?: ReviewResponse,
  slotOnPage = 0,
): ReviewRedPenMark[] {
  const isGradingError =
    r?.model_used === "grading-error" ||
    Boolean(r?.feedback_text?.startsWith("Grading failed ("));
  if (isGradingError) {
    return [];
  }

  const mappedPage = Math.max(1, q.page_numbers[0] ?? 1);
  const stored = r?.mark_breakdown?.red_pen_marks;
  if (stored && stored.length > 0) {
    return stored.map((m) => ({
      ...m,
      // Remap legacy Page-1 marks onto actual resolved question page if paper was repaired
      page_number: m.page_number === 1 && mappedPage > 1 ? mappedPage : m.page_number,
    }));
  }

  const pageNum = mappedPage;
  const earned = r?.earned_marks ?? 0;
  const maxMarks = Math.max(1, q.max_marks);
  const slot = slotOnPage % 4;
  const baseY = 0.15 + slot * 0.21;

  const marks: ReviewRedPenMark[] = [
    {
      type: "circle_score",
      page_number: pageNum,
      x: 0.87,
      y: baseY,
      label: `${earned}/${maxMarks}`,
    },
  ];

  const items = r?.mark_breakdown?.mark_items ?? [];
  items.slice(0, 5).forEach((it, idx) => {
    marks.push({
      type: it.earned > 0 ? "tick" : "cross",
      page_number: pageNum,
      x: 0.71 + (idx % 2) * 0.06,
      y: Math.min(0.91, baseY + 0.03 + idx * 0.032),
      label: it.code,
    });
  });

  const missing = r?.missing_keywords ?? r?.mark_breakdown?.missing_keywords ?? [];
  if (missing.length > 0) {
    marks.push({
      type: "margin_note",
      page_number: pageNum,
      x: 0.56,
      y: Math.min(0.93, baseY + 0.1),
      label: `Missing: ${missing.slice(0, 2).join(", ")}`,
    });
  } else if (earned < maxMarks && r?.feedback_text) {
    const snippet =
      r.feedback_text.length > 48
        ? `${r.feedback_text.slice(0, 45)}...`
        : r.feedback_text;
    marks.push({
      type: "margin_note",
      page_number: pageNum,
      x: 0.56,
      y: Math.min(0.93, baseY + 0.1),
      label: snippet,
    });
  }

  return marks;
}

/**
 * Draws authentic teacher red-pen annotations directly onto a Canvas 2D context
 * for clean PDF downloading/printing.
 */
function drawRedPenMarksOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  marks: ReviewRedPenMark[],
) {
  const redInk = "#DC2626";
  ctx.save();
  ctx.strokeStyle = redInk;
  ctx.fillStyle = redInk;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (const m of marks) {
    const px = m.x * width;
    const py = m.y * height;

    if (m.type === "tick") {
      ctx.lineWidth = Math.max(2.2, width * 0.003);
      ctx.beginPath();
      ctx.moveTo(px - 8, py - 1);
      ctx.lineTo(px - 2, py + 6);
      ctx.lineTo(px + 10, py - 9);
      ctx.stroke();

      ctx.font = `bold ${Math.max(11, Math.round(width * 0.015))}px monospace`;
      ctx.fillText(m.label, px + 13, py + 4);
    } else if (m.type === "cross") {
      ctx.lineWidth = Math.max(2.2, width * 0.003);
      ctx.beginPath();
      ctx.moveTo(px - 7, py - 7);
      ctx.lineTo(px + 7, py + 7);
      ctx.moveTo(px + 7, py - 7);
      ctx.lineTo(px - 7, py + 7);
      ctx.stroke();

      ctx.font = `bold ${Math.max(11, Math.round(width * 0.015))}px monospace`;
      ctx.fillText(m.label, px + 11, py + 4);
    } else if (m.type === "circle_score") {
      ctx.lineWidth = Math.max(2.2, width * 0.0032);
      ctx.beginPath();
      ctx.ellipse(px, py, 24, 15, -0.08, 0, Math.PI * 2);
      ctx.stroke();

      ctx.font = `bold ${Math.max(13, Math.round(width * 0.019))}px monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(m.label, px, py + 1);
      ctx.textAlign = "start";
      ctx.textBaseline = "alphabetic";
    } else if (m.type === "underline") {
      ctx.lineWidth = Math.max(1.8, width * 0.0025);
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(px - 36, py + 4);
      ctx.lineTo(px + 36, py + 4);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `italic ${Math.max(10, Math.round(width * 0.013))}px sans-serif`;
      ctx.fillText(m.label, px - 36, py - 4);
    } else {
      // margin_note
      ctx.font = `600 ${Math.max(10, Math.round(width * 0.0135))}px sans-serif`;
      const textWidth = Math.min(width * 0.36, ctx.measureText(m.label).width + 10);
      ctx.fillStyle = "rgba(254, 242, 242, 0.92)";
      ctx.fillRect(px - 4, py - 12, textWidth, 18);
      ctx.strokeStyle = "rgba(220, 38, 38, 0.45)";
      ctx.lineWidth = 1;
      ctx.strokeRect(px - 4, py - 12, textWidth, 18);
      ctx.fillStyle = redInk;
      ctx.fillText(m.label, px + 1, py + 1, width * 0.35);
      ctx.strokeStyle = redInk;
    }
  }
  ctx.restore();
}

export function GradedPdfViewer({
  qpObjectKey,
  paperCode,
  paperType,
  questions,
  responses,
  signedImageUrls,
  loadingImages,
  onAppealSuccess,
}: GradedPdfViewerProps) {
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [scale, setScale] = useState(1.15);
  const [isLoadingPdf, setIsLoadingPdf] = useState(true);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [qpTextPages, setQpTextPages] = useState<string[]>([]);
  const hasAutoJumpedRef = useRef(false);

  const [selectedQuestionId, setSelectedQuestionId] = useState<string>(
    questions[0]?.id ?? "",
  );
  const [pageDimensions, setPageDimensions] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  // Auto-repair legacy papers where all questions were mapped to Page 1 cover sheet
  const resolvedQuestions = useMemo(() => {
    const allCollapsedOnPage1 =
      totalPages > 2 &&
      questions.length > 2 &&
      questions.every(
        (q) =>
          q.page_numbers.length === 0 ||
          (q.page_numbers.length === 1 && q.page_numbers[0] === 1),
      );
    if (allCollapsedOnPage1 && qpTextPages.length > 0) {
      return mapQuestionsToQpPages(qpTextPages, questions);
    }
    return questions;
  }, [qpTextPages, questions, totalPages]);

  useEffect(() => {
    if (hasAutoJumpedRef.current) return;
    const firstQPage = resolvedQuestions[0]?.page_numbers[0];
    if (firstQPage && firstQPage > 1 && firstQPage <= totalPages) {
      hasAutoJumpedRef.current = true;
      setCurrentPage(firstQPage);
    }
  }, [resolvedQuestions, totalPages]);

  const responseByQ = useMemo(() => {
    const map = new Map<string, ReviewResponse>();
    for (const r of responses) {
      map.set(r.question_id, r);
    }
    return map;
  }, [responses]);

  // Load Question Paper PDF binary
  useEffect(() => {
    let isCancelled = false;

    async function loadPdf() {
      if (!qpObjectKey) {
        setPdfError("Question paper PDF key is missing.");
        setIsLoadingPdf(false);
        return;
      }

      setIsLoadingPdf(true);
      setPdfError(null);

      try {
        const presignRes = await apiClient.post<{
          downloadUrl?: string;
          readUrl?: string;
        }>("/api/storage/presign-read", { objectKey: qpObjectKey });

        if (isCancelled) return;

        const rawUrl = presignRes.downloadUrl || presignRes.readUrl;
        if (!rawUrl) {
          throw new Error("Could not resolve PDF presigned URL");
        }

        const base = getApiBaseUrl();
        const fullUrl = rawUrl.startsWith("http")
          ? rawUrl
          : `${base || window.location.origin}${rawUrl.startsWith("/") ? "" : "/"}${rawUrl}`;

        const response = await fetch(fullUrl);
        if (!response.ok) {
          throw new Error(`Failed to fetch Question Paper (${response.status})`);
        }
        const arrayBuffer = await response.arrayBuffer();
        if (isCancelled) return;

        const pdfjs = await import("pdfjs-dist");
        if (typeof window !== "undefined" && !pdfjs.GlobalWorkerOptions.workerSrc) {
          pdfjs.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.mjs`;
        }

        const doc = await pdfjs.getDocument({
          data: new Uint8Array(arrayBuffer),
          cMapUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/cmaps/",
          cMapPacked: true,
        }).promise;

        if (isCancelled) return;
        setPdfDoc(doc);
        setTotalPages(doc.numPages);
        setIsLoadingPdf(false);

        const extracted: string[] = [];
        for (let p = 1; p <= doc.numPages; p++) {
          if (isCancelled) return;
          try {
            const pg = await doc.getPage(p);
            const tc = await pg.getTextContent();
            extracted.push(
              tc.items
                .map((it) => ("str" in it ? it.str : ""))
                .filter(Boolean)
                .join(" "),
            );
          } catch {
            extracted.push("");
          }
        }
        if (!isCancelled) {
          setQpTextPages(extracted);
        }
      } catch (err: unknown) {
        if (!isCancelled) {
          setPdfError(err instanceof Error ? err.message : "Failed to load Graded PDF");
          setIsLoadingPdf(false);
        }
      }
    }

    loadPdf();
    return () => {
      isCancelled = true;
    };
  }, [qpObjectKey]);

  // Render active page onto base PDF canvas
  useEffect(() => {
    if (!pdfDoc || !baseCanvasRef.current) return;

    let cancelled = false;
    async function renderPage() {
      if (!pdfDoc || !baseCanvasRef.current) return;
      try {
        const page = await pdfDoc.getPage(currentPage);
        if (cancelled) return;

        const dpr = window.devicePixelRatio || 1;
        const viewport = page.getViewport({ scale });
        const canvas = baseCanvasRef.current;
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
        // Render cancelled
      }
    }

    renderPage();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, currentPage, scale]);

  // Collect student handwritten ink overlays belonging to the active page across all responses
  const pageInkImageUrls = useMemo(() => {
    const urls: string[] = [];
    const seen = new Set<string>();
    const inkMarker = `-ink-p${currentPage}/`;
    const legacyMarker = `-p${currentPage}/`;

    for (const q of resolvedQuestions) {
      const r = responseByQ.get(q.id);
      if (!r) continue;
      for (const key of r.answer_object_keys ?? []) {
        if (key.includes("-script-p")) continue;
        const matchesPage =
          key.includes(inkMarker) ||
          key.includes(legacyMarker) ||
          (!key.includes("-p") && q.page_numbers.includes(currentPage));
        const url = signedImageUrls[key];
        if (matchesPage && url && !seen.has(url)) {
          seen.add(url);
          urls.push(url);
        }
      }
    }
    return urls;
  }, [currentPage, resolvedQuestions, responseByQ, signedImageUrls]);

  // Collect all teacher red-pen marks on currentPage, cleanly staggered per question on page
  const pageRedMarks = useMemo(() => {
    const all: PositionedRedMark[] = [];
    const countByPage = new Map<number, number>();
    for (const q of resolvedQuestions) {
      const targetPage = Math.max(1, q.page_numbers[0] ?? 1);
      const slot = countByPage.get(targetPage) ?? 0;
      countByPage.set(targetPage, slot + 1);

      const r = responseByQ.get(q.id);
      const qMarks = buildFallbackRedMarksForQuestion(q, r, slot);
      for (const m of qMarks) {
        if (m.page_number === currentPage) {
          all.push({
            ...m,
            questionId: q.id,
            questionNumber: q.question_number,
          });
        }
      }
    }
    return all;
  }, [currentPage, resolvedQuestions, responseByQ]);

  const selectedQuestion = useMemo(() => {
    return (
      resolvedQuestions.find((q) => q.id === selectedQuestionId) ??
      resolvedQuestions.find((q) => q.page_numbers.includes(currentPage)) ??
      resolvedQuestions[0]
    );
  }, [currentPage, resolvedQuestions, selectedQuestionId]);

  // Export composited multi-page Graded PDF (PDF + Student Ink + Red-Pen Marks)
  const handleDownloadGradedPdf = async () => {
    if (!pdfDoc) return;
    setIsExportingPdf(true);
    try {
      const renderedPages: GradedPdfPageImage[] = [];

      for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
        const pdfPage = await pdfDoc.getPage(pageNum);
        const viewport = pdfPage.getViewport({ scale: 1.5 });
        const exportCanvas = document.createElement("canvas");
        exportCanvas.width = Math.floor(viewport.width);
        exportCanvas.height = Math.floor(viewport.height);
        const ctx = exportCanvas.getContext("2d");
        if (!ctx) continue;

        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

        await pdfPage.render({
          canvas: exportCanvas,
          canvasContext: ctx,
          viewport,
        }).promise;

        // Layer student ink keys for this page via multiply blend (skipping -script-p composites)
        const inkMarker = `-ink-p${pageNum}/`;
        const legacyMarker = `-p${pageNum}/`;
        const inkUrlsForPage: string[] = [];
        for (const q of resolvedQuestions) {
          const r = responseByQ.get(q.id);
          for (const key of r?.answer_object_keys ?? []) {
            if (key.includes("-script-p")) continue;
            if (
              key.includes(inkMarker) ||
              key.includes(legacyMarker) ||
              (!key.includes("-p") && q.page_numbers.includes(pageNum))
            ) {
              const url = signedImageUrls[key];
              if (url && !inkUrlsForPage.includes(url)) inkUrlsForPage.push(url);
            }
          }
        }

        for (const imgUrl of inkUrlsForPage) {
          await new Promise<void>((resolve) => {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => {
              ctx.save();
              ctx.globalCompositeOperation = "multiply";
              ctx.drawImage(img, 0, 0, exportCanvas.width, exportCanvas.height);
              ctx.restore();
              resolve();
            };
            img.onerror = () => resolve();
            img.src = imgUrl;
          });
        }

        // Layer AI Teacher Red-Pen Marks for this page
        const marksForPage: ReviewRedPenMark[] = [];
        const slotOnPageCount = new Map<number, number>();
        for (const q of resolvedQuestions) {
          const targetPage = Math.max(1, q.page_numbers[0] ?? 1);
          const slot = slotOnPageCount.get(targetPage) ?? 0;
          slotOnPageCount.set(targetPage, slot + 1);

          const r = responseByQ.get(q.id);
          const qMarks = buildFallbackRedMarksForQuestion(q, r, slot);
          for (const m of qMarks) {
            if (m.page_number === pageNum) marksForPage.push(m);
          }
        }

        drawRedPenMarksOnCanvas(ctx, exportCanvas.width, exportCanvas.height, marksForPage);
        renderedPages.push(canvasToJpegPage(exportCanvas, 0.9));
      }

      const pdfBlob = buildPdfFromJpegPages(renderedPages);
      const url = URL.createObjectURL(pdfBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${paperCode.replace(/[^a-zA-Z0-9_-]+/g, "_")}_Graded_Script.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("Downloaded red-pen graded PDF.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to export Graded PDF");
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Single-Row Scrollable Question Jump Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] pr-1 flex-shrink-0">
          Q:
        </span>
        {resolvedQuestions.map((q) => {
          const r = responseByQ.get(q.id);
          const earned = r?.earned_marks ?? 0;
          const isSelected = q.id === selectedQuestion?.id;
          const badgeCls =
            earned >= q.max_marks
              ? "border-[var(--mark-earned-border)] text-[var(--mark-earned-fg)]"
              : earned > 0
                ? "border-[var(--mark-partial-border)] text-[var(--mark-partial-fg)]"
                : "border-[var(--mark-missed-border)] text-[var(--mark-missed-fg)]";

          return (
            <button
              key={q.id}
              type="button"
              onClick={() => {
                setSelectedQuestionId(q.id);
                const pageTarget = q.page_numbers[0];
                if (pageTarget && pageTarget >= 1 && pageTarget <= totalPages) {
                  setCurrentPage(pageTarget);
                }
              }}
              className={`flex-shrink-0 min-h-[32px] inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] tabular-nums transition-colors ${
                isSelected
                  ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] border-[var(--btn-primary-bg)] font-semibold"
                  : `bg-[var(--bg-elevated)] ${badgeCls} hover:border-[var(--border-strong)]`
              }`}
            >
              <span>{q.question_number}</span>
              <span className="opacity-80">
                {earned}/{q.max_marks}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Split: Graded Paper Canvas (Left/Top) + Question Inspector & Appeal (Right/Bottom) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* PDF WITH STUDENT INK & TEACHER RED PEN */}
        <div className="xl:col-span-7 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          {/* Document Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-3 py-2 text-xs">
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1 || isLoadingPdf}
                className="h-8 w-8 p-0"
                title="Previous page"
              >
                <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Button>
              <span className="font-mono text-[11px] tabular-nums text-[var(--ink-secondary)] px-1">
                Page {currentPage} / {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages || isLoadingPdf}
                className="h-8 w-8 p-0"
                title="Next page"
              >
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Button>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setScale((s) => Math.max(0.65, +(s - 0.15).toFixed(2)))}
                disabled={scale <= 0.65 || isLoadingPdf}
                className="h-8 w-8 p-0"
                title="Zoom out"
              >
                <ZoomOut className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Button>
              <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)] w-10 text-center">
                {Math.round(scale * 100)}%
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setScale((s) => Math.min(2.2, +(s + 0.15).toFixed(2)))}
                disabled={scale >= 2.2 || isLoadingPdf}
                className="h-8 w-8 p-0"
                title="Zoom in"
              >
                <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setScale(1.15)}
                className="h-8 w-8 p-0"
                title="Reset zoom"
              >
                <Maximize2 className="h-3 w-3" strokeWidth={1.5} />
              </Button>

              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={handleDownloadGradedPdf}
                disabled={isLoadingPdf || isExportingPdf || !pdfDoc}
                className="h-8 px-2.5 text-[11px] gap-1.5 ml-1"
              >
                {isExportingPdf ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                    Exporting...
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Download Graded PDF
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Stacked Paper Desk Viewport */}
          <div className="overflow-auto bg-[var(--bg-canvas)] p-3 sm:p-4 flex min-h-[480px]">
            {isLoadingPdf && (
              <div className="mx-auto flex flex-col items-center justify-center p-16 text-xs text-[var(--ink-muted)] gap-2">
                <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.5} />
                <span>Rendering Graded PDF & Teacher Red-Pen Marks...</span>
              </div>
            )}

            {pdfError && (
              <div className="mx-auto p-8 text-center text-xs text-[var(--mark-missed-fg)] max-w-sm my-auto">
                <p className="font-semibold">Unable to load Question Paper PDF</p>
                <p className="mt-1 text-[var(--ink-secondary)]">{pdfError}</p>
              </div>
            )}

            <div
              className={`mx-auto shrink-0 relative border border-[var(--border-strong)] bg-white select-none ${
                isLoadingPdf || pdfError ? "hidden" : "block"
              }`}
              style={{
                width: pageDimensions.width > 0 ? `${pageDimensions.width}px` : "auto",
                height: pageDimensions.height > 0 ? `${pageDimensions.height}px` : "auto",
              }}
            >
              {/* Layer 1: Crisp Question Paper PDF */}
              <canvas ref={baseCanvasRef} className="block" />

              {/* Layer 2: Student Handwritten Ink Overlay (mix-blend-multiply keeps white invisible) */}
              {pageDimensions.width > 0 &&
                pageInkImageUrls.map((url, idx) => (
                  <img
                    key={`${url}-${idx}`}
                    src={url}
                    alt={`Student ink page ${currentPage}`}
                    className="pointer-events-none absolute inset-0 h-full w-full object-fill mix-blend-multiply"
                  />
                ))}

              {/* Layer 3: AI Teacher Red-Pen Interactive Layer */}
              {pageDimensions.width > 0 && (
                <div
                  aria-label="Teacher Red-Pen Grading Overlay"
                  data-testid="red-pen-overlay"
                  className="absolute inset-0 pointer-events-none"
                >
                  {pageRedMarks.map((mark, idx) => {
                    const isFocused = mark.questionId === selectedQuestion?.id;
                    return (
                      <button
                        key={`${mark.questionId}-${mark.type}-${idx}`}
                        type="button"
                        onClick={() => setSelectedQuestionId(mark.questionId)}
                        style={{
                          left: `${mark.x * 100}%`,
                          top: `${mark.y * 100}%`,
                          transform: "translate(-50%, -50%)",
                        }}
                        title={`Q${mark.questionNumber}: ${mark.label} — click to inspect or appeal`}
                        className={`pointer-events-auto absolute text-left transition-transform hover:scale-105 ${
                          isFocused ? "z-20" : "z-10"
                        }`}
                      >
                        {mark.type === "tick" && (
                          <span className="inline-flex items-center gap-0.5 font-mono text-xs font-bold text-[#DC2626] drop-shadow-none">
                            <svg
                              width="18"
                              height="16"
                              viewBox="0 0 18 16"
                              fill="none"
                              aria-hidden="true"
                            >
                              <path
                                d="M2 8.5L6.5 13L16 2.5"
                                stroke="#DC2626"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                            <span>{mark.label}</span>
                          </span>
                        )}

                        {mark.type === "cross" && (
                          <span className="inline-flex items-center gap-0.5 font-mono text-xs font-bold text-[#DC2626]">
                            <svg
                              width="15"
                              height="15"
                              viewBox="0 0 16 16"
                              fill="none"
                              aria-hidden="true"
                            >
                              <path
                                d="M3 3L13 13M13 3L3 13"
                                stroke="#DC2626"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                              />
                            </svg>
                            <span>{mark.label}</span>
                          </span>
                        )}

                        {mark.type === "circle_score" && (
                          <span
                            className={`inline-flex items-center justify-center rounded-full border-2 border-[#DC2626] bg-white/90 px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums text-[#DC2626] -rotate-3 ${
                              isFocused ? "ring-2 ring-[#DC2626]/30" : ""
                            }`}
                          >
                            {mark.label}
                          </span>
                        )}

                        {mark.type === "underline" && (
                          <span className="inline-block border-b-2 border-dashed border-[#DC2626] bg-red-50/90 px-1 py-0.5 font-mono text-[10px] font-semibold text-[#DC2626]">
                            {mark.label}
                          </span>
                        )}

                        {mark.type === "margin_note" && (
                          <span className="inline-block max-w-[200px] truncate rounded border border-[#DC2626]/50 bg-red-50/95 px-1.5 py-0.5 text-[10px] font-semibold text-[#DC2626]">
                            {mark.label}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Selected Question Breakdown & Inline Appeal Panel */}
        <div className="xl:col-span-5">
          {selectedQuestion && (
            <QuestionReviewCard
              key={selectedQuestion.id}
              question={selectedQuestion}
              response={responseByQ.get(selectedQuestion.id)}
              paperType={paperType}
              signedImageUrls={signedImageUrls}
              loadingImages={loadingImages}
              isActive
              onAppealSuccess={onAppealSuccess}
            />
          )}
        </div>
      </div>
    </div>
  );
}
