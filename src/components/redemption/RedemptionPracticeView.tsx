import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Eraser,
  FileWarning,
  Loader2,
  Pen,
  Redo2,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Type,
  Undo2,
  X,
} from "lucide-react";
import { apiClient } from "@/lib/apiClient.ts";
import { toast } from "sonner";
import { Button } from "@/components/ui/button.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { PdfQuestionViewer, type QuestionNavItem } from "@/components/solve/PdfQuestionViewer.tsx";
import { TypedLatexEditor } from "@/components/solve/TypedLatexEditor.tsx";
import { PhotoAnswerUploader } from "@/components/solve/PhotoAnswerUploader.tsx";
import { McqBubbleSheet } from "@/components/solve/McqBubbleSheet.tsx";
import type { StylusTool } from "@/components/solve/DirectPaperCanvas.tsx";
import { KeywordDiff } from "@/components/review/KeywordDiff.tsx";
import {
  GAP_LABELS,
  type GapCategory,
  type ReviewMarkBreakdown,
} from "@/components/review/types.ts";

export interface RedemptionPracticeItemDto {
  id: string;
  questionId: string;
  paperId: string;
  paperCode: string;
  paperType: "mcq" | "structured";
  subjectCode: string;
  subjectName: string;
  questionNumber: string;
  topicTag: string;
  maxMarks: number;
  pageNumbers: number[];
  qpObjectKey: string;
  boxLevel: number;
  nextReviewAt: string;
  isDue: boolean;
  mastered: boolean;
  lastScorePct: number | null;
  lastGapCategory: GapCategory;
  createdAt: string;
}

export interface RedemptionRetryResultDto {
  queueItem: RedemptionPracticeItemDto;
  progression: {
    boxLevel: number;
    mastered: boolean;
    intervalDays: number;
    nextReviewAt: string;
    scorePct: number;
    outcome: "fixed" | "repeated" | "improved";
    comparisonSummary: string;
  };
  retryGrade: {
    earnedMarks: number;
    maxMarks: number;
    scorePct: number;
    gapCategory: GapCategory;
    markBreakdown: ReviewMarkBreakdown;
    missingKeywords: string[];
    feedbackText: string;
    examinerTrapNote: string | null;
    modelUsed: string;
  };
  officialMarkScheme: {
    msText: string;
    msMarkCodes: string[];
    msKeywords: string[];
    mcqCorrectOption: string | null;
  };
  previousContext: {
    previousEarnedMarks: number | null;
    previousScorePct: number | null;
    previousGapCategory: GapCategory;
    previousAnswerText: string | null;
    previousFeedbackText: string | null;
  };
}

interface RedemptionPracticeViewProps {
  item: RedemptionPracticeItemDto;
  onBack: () => void;
  onCompleted: (result: RedemptionRetryResultDto) => void;
}

export function RedemptionPracticeView({
  item,
  onBack,
  onCompleted,
}: RedemptionPracticeViewProps) {
  const [answerText, setAnswerText] = useState("");
  const [answerObjectKeys, setAnswerObjectKeys] = useState<string[]>([]);
  const [inputMode, setInputMode] = useState<"canvas" | "photo" | "typed" | "mcq">(
    item.paperType === "mcq" ? "mcq" : "canvas",
  );
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [retryResult, setRetryResult] = useState<RedemptionRetryResultDto | null>(null);

  // Stylus & clean workspace drawers
  const [stylusTool, setStylusTool] = useState<StylusTool>("pen");
  const [palmRejection, setPalmRejection] = useState(true);
  const [undoTrigger, setUndoTrigger] = useState(0);
  const [redoTrigger, setRedoTrigger] = useState(0);
  const [activeDrawer, setActiveDrawer] = useState<"typed" | "photo" | null>(null);
  const flushInkRef = useRef<(() => Promise<void>) | null>(null);
  const latestKeysRef = useRef<string[]>(answerObjectKeys);
  latestKeysRef.current = answerObjectKeys;

  // Elapsed timer stops cleanly once graded
  useEffect(() => {
    if (retryResult) return;
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        setElapsedSeconds((s) => s + 1);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [retryResult]);

  const hasAnswer =
    answerText.trim().length > 0 || answerObjectKeys.length > 0;

  const navQuestion: QuestionNavItem[] = [
    {
      id: item.questionId,
      question_number: item.questionNumber,
      page_numbers: item.pageNumbers,
      max_marks: item.maxMarks,
      hasAnswer,
      isFlagged: false,
    },
  ];

  const handleSubmitRetry = async () => {
    setSubmitting(true);
    try {
      await flushInkRef.current?.();
      const mergedKeys = latestKeysRef.current;
      if (!answerText.trim() && mergedKeys.length === 0) {
        toast.error("Please write, draw, or upload your retry attempt before grading.");
        setSubmitting(false);
        return;
      }

      const effectiveMode =
        item.paperType === "mcq"
          ? "mcq"
          : mergedKeys.length > 0 && inputMode === "canvas"
            ? "canvas"
            : inputMode;

      const result = await apiClient.post<RedemptionRetryResultDto>(
        `/api/redemption/${item.id}/retry`,
        {
          inputMode: effectiveMode,
          answerText: answerText.trim() || undefined,
          answerObjectKeys: mergedKeys.length > 0 ? mergedKeys : undefined,
          timeSpentSeconds: elapsedSeconds,
        },
      );
      setRetryResult(result);
      onCompleted(result);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to grade retry");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetBlankRetry = () => {
    setAnswerText("");
    setAnswerObjectKeys([]);
    setElapsedSeconds(0);
    setRetryResult(null);
    setActiveDrawer(null);
  };

  const formattedTime = `${Math.floor(elapsedSeconds / 60)}:${String(
    elapsedSeconds % 60,
  ).padStart(2, "0")}`;

  // Post-Retry Grading & Side-by-Side Comparison Screen
  if (retryResult) {
    const { progression, retryGrade, officialMarkScheme, previousContext } = retryResult;
    const bannerClass =
      progression.outcome === "fixed"
        ? "border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] text-[var(--mark-earned-fg)]"
        : progression.outcome === "improved"
          ? "border-[var(--mark-partial-border)] bg-[var(--mark-partial-bg)] text-[var(--mark-partial-fg)]"
          : "border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] text-[var(--mark-missed-fg)]";

    return (
      <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6 lg:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={onBack}
            className="min-h-[44px] gap-1.5"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
            Back to Redemption Queue
          </Button>

          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs tabular-nums">
              Box {progression.boxLevel} &middot;{" "}
              {progression.mastered ? "Mastered" : `Next review in ${progression.intervalDays}d`}
            </Badge>
          </div>
        </div>

        {/* Side-by-side comparison headline */}
        <div
          data-testid="redemption-comparison-banner"
          className={`rounded-lg border p-4 ${bannerClass}`}
        >
          <p className="font-mono text-xs uppercase tracking-wider opacity-80">
            Spaced-Repetition Result &middot; {item.paperCode} Q{item.questionNumber}
          </p>
          <p className="mt-1 text-base font-semibold">
            {progression.comparisonSummary}
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Previous Attempt Snapshot (only revealed AFTER retry submission) */}
          <section className="space-y-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-[var(--ink-primary)]">
                Previous Attempt
              </h2>
              <span className="font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
                {previousContext.previousEarnedMarks ?? 0}/{retryGrade.maxMarks} (
                {previousContext.previousScorePct ?? 0}%)
              </span>
            </div>

            <div className="text-xs text-[var(--ink-secondary)]">
              Previous Gap:{" "}
              <strong className="text-[var(--ink-primary)]">
                {GAP_LABELS[previousContext.previousGapCategory] ??
                  previousContext.previousGapCategory}
              </strong>
            </div>

            {previousContext.previousAnswerText ? (
              <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs whitespace-pre-wrap text-[var(--ink-secondary)]">
                {previousContext.previousAnswerText}
              </div>
            ) : null}

            {previousContext.previousFeedbackText ? (
              <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                {previousContext.previousFeedbackText}
              </p>
            ) : (
              <p className="text-xs italic text-[var(--ink-muted)]">
                Manually queued without prior feedback notes.
              </p>
            )}
          </section>

          {/* Current Blank Retry Result */}
          <section className="space-y-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-medium text-[var(--ink-primary)]">
                <CheckCircle2
                  className="h-4 w-4 text-[var(--mark-earned-fg)]"
                  strokeWidth={1.5}
                />
                Current Retry Grade
              </h2>
              <span className="font-mono text-sm font-semibold tabular-nums text-[var(--ink-primary)]">
                {retryGrade.earnedMarks}/{retryGrade.maxMarks} ({retryGrade.scorePct}%)
              </span>
            </div>

            {retryGrade.markBreakdown.mark_items.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {retryGrade.markBreakdown.mark_items.map((m, idx) => (
                  <span
                    key={`${m.code}-${idx}`}
                    className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                      m.status === "earned"
                        ? "border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] text-[var(--mark-earned-fg)]"
                        : m.status === "partial"
                          ? "border-[var(--mark-partial-border)] bg-[var(--mark-partial-bg)] text-[var(--mark-partial-fg)]"
                          : "border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] text-[var(--mark-missed-fg)]"
                    }`}
                  >
                    {m.code} {m.earned}/{m.max}
                  </span>
                ))}
              </div>
            ) : null}

            <p className="text-sm text-[var(--ink-primary)]">{retryGrade.feedbackText}</p>

            <KeywordDiff
              msKeywords={officialMarkScheme.msKeywords}
              matchedKeywords={retryGrade.markBreakdown.matched_keywords}
              missingKeywords={retryGrade.missingKeywords}
              studentAnswerText={answerText}
              hasEvaluatedWorking={hasAnswer}
            />

            <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-1">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                Official Mark Scheme ({officialMarkScheme.msMarkCodes.join(", ") || `${item.maxMarks}m`})
              </span>
              <p className="text-xs whitespace-pre-wrap text-[var(--ink-primary)]">
                {officialMarkScheme.msText}
              </p>
            </div>

            {retryGrade.examinerTrapNote ? (
              <div className="rounded border border-[var(--mark-warn-border)] bg-[var(--mark-warn-bg)] p-3 text-xs text-[var(--mark-warn-fg)]">
                <div className="flex items-center gap-1.5 font-semibold">
                  <FileWarning className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Examiner Report Trap
                </div>
                <p className="mt-1">{retryGrade.examinerTrapNote}</p>
              </div>
            ) : null}
          </section>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleResetBlankRetry}
            className="min-h-[44px] gap-1.5"
          >
            <RotateCcw className="h-4 w-4" strokeWidth={1.5} />
            Retry Blank Again
          </Button>
          <Button type="button" onClick={onBack} className="min-h-[44px]">
            Done
          </Button>
        </div>
      </div>
    );
  }

  // Blank Practice Mode Workspace (ZERO previous answer or old feedback shown)
  return (
    <div className="flex h-[calc(100dvh-3.5rem)] md:h-dvh w-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
      {/* Clean Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2.5">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onBack}
            className="min-h-[44px] sm:min-h-0 gap-1.5"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
            <span>Queue</span>
          </Button>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono font-semibold text-[var(--ink-primary)]">
              {item.paperCode} &middot; Q{item.questionNumber}
            </span>
            <Badge variant="outline" className="text-[11px]">
              {item.topicTag}
            </Badge>
            <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
              {item.maxMarks}m &middot; Box {item.boxLevel}
            </Badge>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
            {formattedTime}
          </span>
          <Button
            type="button"
            onClick={handleSubmitRetry}
            disabled={submitting}
            className="min-h-[44px] gap-1.5"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
            ) : (
              <Send className="h-4 w-4" strokeWidth={1.5} />
            )}
            <span>{submitting ? "Grading..." : "Submit Blank Retry"}</span>
          </Button>
        </div>
      </header>

      {/* Main Blank Solving Area */}
      <div className="relative flex-1 overflow-hidden flex flex-col">
        <PdfQuestionViewer
          qpObjectKey={item.qpObjectKey}
          questions={navQuestion}
          activeQuestionId={item.questionId}
          attemptId={`redemption-${item.id}`}
          stylusTool={stylusTool}
          inkColor="#18181B"
          strokeWidth={2}
          palmRejection={palmRejection}
          undoTrigger={undoTrigger}
          redoTrigger={redoTrigger}
          onSelectQuestion={() => {}}
          registerFlush={(fn) => {
            flushInkRef.current = fn;
          }}
          onPageAnnotationSaved={(page, inkKey, scriptKey) => {
            const inkToken = `/${item.questionId}-ink-p${page}/`;
            const scriptToken = `/${item.questionId}-script-p${page}/`;
            const nextKeys = latestKeysRef.current.filter(
              (k) => !k.includes(inkToken) && !k.includes(scriptToken),
            );
            nextKeys.push(inkKey);
            if (scriptKey) nextKeys.push(scriptKey);
            latestKeysRef.current = nextKeys;
            setAnswerObjectKeys(nextKeys);
            setInputMode("canvas");
          }}
          targetPage={item.pageNumbers[0] ?? 1}
        />

        {/* Minimal Bottom Action Pill */}
        <div className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 max-w-[calc(100vw-1rem)] overflow-x-auto">
          {item.paperType === "structured" ? (
            <>
              <button
                type="button"
                onClick={() => setStylusTool("pen")}
                className={`flex h-9 min-h-[44px] sm:min-h-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium ${
                  stylusTool === "pen"
                    ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                <Pen className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">Pen</span>
              </button>
              <button
                type="button"
                onClick={() => setStylusTool("eraser")}
                className={`flex h-9 min-h-[44px] sm:min-h-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium ${
                  stylusTool === "eraser"
                    ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                <Eraser className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">Eraser</span>
              </button>
              <button
                type="button"
                onClick={() => setUndoTrigger((n) => n + 1)}
                aria-label="Undo stroke"
                className="flex h-9 min-w-[44px] sm:min-w-0 sm:min-h-0 items-center justify-center rounded-full px-2 text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
              >
                <Undo2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
              <button
                type="button"
                onClick={() => setRedoTrigger((n) => n + 1)}
                aria-label="Redo stroke"
                className="flex h-9 min-w-[44px] sm:min-w-0 sm:min-h-0 items-center justify-center rounded-full px-2 text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
              >
                <Redo2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
              <button
                type="button"
                onClick={() => setPalmRejection((v) => !v)}
                aria-label="Toggle palm rejection"
                className="flex h-9 min-h-[44px] sm:min-h-0 items-center gap-1 rounded-full px-2 text-xs text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
              >
                {palmRejection ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--mark-earned-fg)]" strokeWidth={1.5} />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.5} />
                )}
                <span className="hidden sm:inline">Palm Lock</span>
              </button>
              <div className="h-4 w-px bg-[var(--border-hairline)]" />
              <button
                type="button"
                onClick={() => setActiveDrawer((d) => (d === "typed" ? null : "typed"))}
                className={`flex h-9 min-h-[44px] sm:min-h-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium ${
                  activeDrawer === "typed"
                    ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                <Type className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Type Answer</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveDrawer((d) => (d === "photo" ? null : "photo"))}
                className={`flex h-9 min-h-[44px] sm:min-h-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium ${
                  activeDrawer === "photo"
                    ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                <Camera className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Photo</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setActiveDrawer((d) => (d === "typed" ? null : "typed"))}
              className="flex h-9 min-h-[44px] sm:min-h-0 items-center gap-1 rounded-full px-3 text-xs font-medium text-[var(--ink-primary)]"
            >
              <span>Select Option A–D {answerText ? `(${answerText})` : ""}</span>
            </button>
          )}
        </div>

        {/* Clean Slide-Over Input Drawer */}
        {activeDrawer || item.paperType === "mcq" ? (
          <div
            className={`${
              item.paperType === "mcq" && !activeDrawer ? "hidden" : "block"
            } absolute bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] right-4 z-30 w-[min(440px,92vw)] max-h-[65dvh] overflow-y-auto rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4`}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
                {item.paperType === "mcq"
                  ? "Select MCQ Option"
                  : activeDrawer === "typed"
                    ? "Typed / LaTeX Blank Answer"
                    : "Upload Paper Working Photo"}
              </h3>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                aria-label="Close input drawer"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded hover:bg-[var(--bg-elevated)]"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            {item.paperType === "mcq" ? (
              <McqBubbleSheet
                questionNumber={item.questionNumber}
                selectedOption={answerText}
                isFlagged={false}
                onSelectOption={(opt) => {
                  setAnswerText(opt);
                  setInputMode("mcq");
                }}
                onToggleFlag={() => {}}
                onNextQuestion={handleSubmitRetry}
              />
            ) : activeDrawer === "typed" ? (
              <TypedLatexEditor
                initialText={answerText}
                onChangeText={(text) => {
                  setAnswerText(text);
                  setInputMode("typed");
                }}
                onSaved={(text) => {
                  setAnswerText(text);
                  setInputMode("typed");
                }}
              />
            ) : (
              <PhotoAnswerUploader
                attemptId={`redemption-${item.id}`}
                questionId={item.questionId}
                initialObjectKeys={answerObjectKeys}
                onSaved={(keys) => {
                  setAnswerObjectKeys(keys);
                  setInputMode("photo");
                }}
              />
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
