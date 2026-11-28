import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Clock,
  Eye,
  FileWarning,
  Image as ImageIcon,
  Scale,
  ChevronDown,
  ChevronUp,
  Bookmark,
  RotateCcw,
  Check,
} from "lucide-react";
import { apiClient } from "@/lib/apiClient.ts";
import { toast } from "sonner";
import { Button } from "@/components/ui/button.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx";
import { KeywordDiff } from "./KeywordDiff.tsx";
import { AppealInlineDrawer } from "./AppealInlineDrawer.tsx";
import {
  GAP_LABELS,
  type PaperInsightSummaryDto,
  type ReviewAppealEntry,
  type ReviewAttempt,
  type ReviewMarkItem,
  type ReviewQuestion,
  type ReviewResponse,
} from "./types.ts";

interface QuestionReviewCardProps {
  question: ReviewQuestion;
  response?: ReviewResponse;
  paperType: "mcq" | "structured";
  signedImageUrls: Record<string, string>;
  loadingImages: boolean;
  isActive?: boolean;
  onAppealSuccess: (payload: {
    response: ReviewResponse;
    appeal: ReviewAppealEntry;
    attempt: ReviewAttempt;
    summary: PaperInsightSummaryDto | null;
  }) => void;
}

function getMarkCodeBadgeClass(item: ReviewMarkItem): string {
  const upperCode = item.code.toUpperCase();
  const isFollowThrough = upperCode.includes("FT") || upperCode.includes("ECF");
  if ((isFollowThrough && item.earned > 0) || item.status === "partial") {
    return "border-[var(--mark-partial-border)] bg-[var(--mark-partial-bg)] text-[var(--mark-partial-fg)]";
  }
  if (item.status === "earned") {
    return "border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] text-[var(--mark-earned-fg)]";
  }
  return "border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] text-[var(--mark-missed-fg)]";
}

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function QuestionReviewCard({
  question,
  response,
  paperType,
  signedImageUrls,
  loadingImages,
  isActive = false,
  onAppealSuccess,
}: QuestionReviewCardProps) {
  const [appealOpen, setAppealOpen] = useState(false);
  const [showOfficialMs, setShowOfficialMs] = useState(false);
  const [showCodeReasons, setShowCodeReasons] = useState(false);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const [queueingRedemption, setQueueingRedemption] = useState(false);
  const [queuedRedemption, setQueuedRedemption] = useState(false);
  const [retryingGrade, setRetryingGrade] = useState(false);

  const isGradingError =
    response?.model_used === "grading-error" ||
    Boolean(response?.feedback_text?.startsWith("Grading failed ("));

  const handleRetryGrading = async () => {
    if (!response) return;
    setRetryingGrade(true);
    try {
      const payload = await apiClient.post<{
        response: ReviewResponse;
        appeal: ReviewAppealEntry;
        attempt: ReviewAttempt;
        summary: PaperInsightSummaryDto | null;
      }>(`/api/responses/${response.id}/appeal`, {
        disputeNote: "Re-evaluate full student answer after transient automated grading outage.",
      });
      toast.success(`Q${question.question_number} re-graded cleanly`);
      onAppealSuccess(payload);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Re-grade failed — AI may still be busy");
    } finally {
      setRetryingGrade(false);
    }
  };

  const handleAddToRedemption = async () => {
    setQueueingRedemption(true);
    try {
      await apiClient.post("/api/redemption/enqueue", {
        questionId: question.id,
        responseId: response?.id,
      });
      setQueuedRedemption(true);
      toast.success(`Q${question.question_number} added to Redemption Queue`);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to add to Redemption Queue",
      );
    } finally {
      setQueueingRedemption(false);
    }
  };

  const earnedMarks = response?.earned_marks ?? 0;
  const maxMarks = Math.max(1, question.max_marks);
  const timeSpent = response?.time_spent_seconds ?? 0;
  const recommendedBudget = maxMarks * 72;
  const doubleBudgetThreshold = recommendedBudget * 2;

  // Time-Per-Mark Warning Badge rule: full marks BUT spent strictly > 2x recommended time per mark
  const isSlowFullMarksTrap =
    earnedMarks >= maxMarks && maxMarks > 0 && timeSpent > doubleBudgetThreshold;

  const markItems = response?.mark_breakdown?.mark_items ?? [];
  const matchedKeywords = response?.mark_breakdown?.matched_keywords ?? [];
  const missingKeywords =
    response?.missing_keywords ?? response?.mark_breakdown?.missing_keywords ?? [];
  const examinerTrapNote =
    response?.examiner_trap_note ?? response?.mark_breakdown?.examiner_trap_note ?? null;
  const objectKeys = response?.answer_object_keys ?? [];

  const resolvedImages = useMemo(() => {
    const scriptPages = new Set<string>();
    for (const k of objectKeys) {
      const m = k.match(/-script-p(\d+)\//);
      if (m?.[1]) scriptPages.add(m[1]);
    }
    return objectKeys
      .filter((k) => {
        const inkM = k.match(/-ink-p(\d+)\//);
        return !(inkM?.[1] && scriptPages.has(inkM[1]));
      })
      .map((key) => ({
        key,
        url: signedImageUrls[key] ?? "",
      }));
  }, [objectKeys, signedImageUrls]);

  const scoreBadgeClass =
    earnedMarks >= maxMarks
      ? "border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] text-[var(--mark-earned-fg)]"
      : earnedMarks > 0
        ? "border-[var(--mark-partial-border)] bg-[var(--mark-partial-bg)] text-[var(--mark-partial-fg)]"
        : "border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] text-[var(--mark-missed-fg)]";

  return (
    <article
      id={`review-question-${question.id}`}
      data-testid={`question-review-${question.question_number}`}
      className={`rounded-lg border bg-[var(--bg-surface)] transition-colors ${
        isActive ? "border-[var(--border-strong)] ring-1 ring-[var(--focus-ring)]/40" : "border-[var(--border-hairline)]"
      }`}
    >
      {/* Question Card Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-bold text-[var(--ink-primary)]">
            Q{question.question_number}
          </span>
          {question.topic_tag && (
            <Badge variant="outline" className="text-[11px] font-normal">
              {question.topic_tag}
            </Badge>
          )}
          {response?.is_flagged && (
            <Badge variant="outline" className="text-[10px] gap-1 text-[var(--mark-warn-fg)] border-[var(--mark-warn-border)] bg-[var(--mark-warn-bg)]">
              <Bookmark className="h-3 w-3" strokeWidth={1.5} />
              Flagged
            </Badge>
          )}
          {response?.gap_category && response.gap_category !== "none" && (
            <Badge variant="outline" className="font-mono text-[10px] text-[var(--ink-secondary)]">
              {GAP_LABELS[response.gap_category] ?? response.gap_category}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Slow Full-Mark Pacing Trap Warning */}
          {isSlowFullMarksTrap && (
            <Badge
              data-testid={`pacing-warning-${question.question_number}`}
              variant="outline"
              className="gap-1 border-[var(--mark-warn-border)] bg-[var(--mark-warn-bg)] text-[var(--mark-warn-fg)] text-[11px] font-medium"
              title={`Full marks earned, but ${timeSpent}s exceeds 2x the ${recommendedBudget}s budget (${doubleBudgetThreshold}s)`}
            >
              <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>
                Pacing Trap ({formatSeconds(timeSpent)} &gt; 2× budget)
              </span>
            </Badge>
          )}

          {/* Normal Time Telemetry */}
          <span
            className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]"
            title={`Recommended budget: ${formatSeconds(recommendedBudget)}`}
          >
            <Clock className="h-3 w-3 text-[var(--ink-muted)]" strokeWidth={1.5} />
            {formatSeconds(timeSpent)}
          </span>

          {/* Question Score Pill */}
          <span
            className={`inline-flex items-center rounded border px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${
              isGradingError
                ? "border-[var(--mark-warn-border)] bg-[var(--mark-warn-bg)] text-[var(--mark-warn-fg)]"
                : scoreBadgeClass
            }`}
          >
            {isGradingError ? "Re-grade Pending" : `${earnedMarks}/${maxMarks}`}
          </span>
        </div>
      </header>

      {/* Side-by-Side Body (Desktop 2 columns, Mobile stacked) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-hairline)]">
        {/* LEFT PANE: Submitted Student Answer */}
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Your Submitted Answer
            </span>
            {response?.input_mode && (
              <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                Mode: {response.input_mode}
              </span>
            )}
          </div>

          {/* MCQ Option Comparison */}
          {paperType === "mcq" && (
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-xs">
              <div>
                <span className="text-[10px] uppercase text-[var(--ink-muted)] block">
                  Selected
                </span>
                <span className="font-mono text-base font-bold text-[var(--ink-primary)]">
                  {response?.answer_text?.trim() || "—"}
                </span>
              </div>
              <span className="text-[var(--ink-muted)]">→</span>
              <div>
                <span className="text-[10px] uppercase text-[var(--ink-muted)] block">
                  Official Key
                </span>
                <span className="font-mono text-base font-bold text-[var(--mark-earned-fg)]">
                  {question.mcq_correct_option || "—"}
                </span>
              </div>
            </div>
          )}

          {/* Uploaded Handwritten Canvas / Photo Images (from Batch R2 GET URLs) */}
          {resolvedImages.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-secondary)]">
                <ImageIcon className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.5} />
                <span>Attached Script Images ({resolvedImages.length})</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {resolvedImages.map((img, idx) =>
                  loadingImages && !img.url ? (
                    <Skeleton key={img.key} className="h-40 w-full rounded-md" />
                  ) : img.url ? (
                    <button
                      key={img.key}
                      type="button"
                      onClick={() => setZoomImageUrl(img.url)}
                      className="group relative overflow-hidden rounded-md border border-[var(--border-hairline)] bg-white text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                      title="Click to inspect full resolution"
                    >
                      <img
                        src={img.url}
                        alt={`Student working for Q${question.question_number} page ${idx + 1}`}
                        loading="lazy"
                        className="h-44 w-full object-contain bg-white"
                      />
                      <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 px-1.5 py-0.5 text-[10px] font-mono text-[var(--ink-primary)]">
                        <Eye className="h-3 w-3" strokeWidth={1.5} />
                        Zoom
                      </span>
                    </button>
                  ) : (
                    <div
                      key={img.key}
                      className="flex h-32 items-center justify-center rounded-md border border-dashed border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[11px] text-[var(--ink-muted)] px-3 text-center"
                    >
                      Image unavailable ({img.key.split("/").pop()})
                    </div>
                  ),
                )}
              </div>
            </div>
          )}

          {/* Typed / LaTeX Text Answer */}
          {paperType === "structured" && response?.answer_text && response.answer_text.trim().length > 0 && (
            <pre className="whitespace-pre-wrap break-words rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 font-mono text-xs text-[var(--ink-primary)] leading-relaxed">
              {response.answer_text}
            </pre>
          )}

          {/* Unanswered Empty State */}
          {(!response ||
            (resolvedImages.length === 0 &&
              (!response.answer_text || response.answer_text.trim().length === 0))) && (
            <div className="rounded-md border border-dashed border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-6 text-center text-xs text-[var(--ink-muted)]">
              No written working or image uploaded for Q{question.question_number}.
            </div>
          )}
        </div>

        {/* RIGHT PANE: Mark-Code Breakdown, Keyword Diff & Examiner Traps */}
        <div className="p-4 space-y-3.5">
          {/* Mark-Code Pills */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Mark-Code Breakdown
              </span>
              {markItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowCodeReasons((v) => !v)}
                  className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1 px-1.5 text-[11px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                >
                  <span>{showCodeReasons ? "Hide reasons" : "Why each mark?"}</span>
                  {showCodeReasons ? (
                    <ChevronUp className="h-3 w-3" strokeWidth={1.5} />
                  ) : (
                    <ChevronDown className="h-3 w-3" strokeWidth={1.5} />
                  )}
                </button>
              )}
            </div>

            {markItems.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {markItems.map((item, idx) => (
                  <span
                    key={`${item.code}-${idx}`}
                    title={item.reason}
                    className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${getMarkCodeBadgeClass(
                      item,
                    )}`}
                  >
                    {item.code} {item.earned}/{item.max}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--ink-muted)]">
                Pending mark breakdown.
              </p>
            )}

            {showCodeReasons && markItems.length > 0 && (
              <ul className="space-y-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-[11px]">
                {markItems.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="font-mono font-semibold text-[var(--ink-primary)] min-w-[42px]">
                      {item.code}
                    </span>
                    <span className="text-[var(--ink-secondary)]">{item.reason}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Examiner Feedback */}
          {response?.feedback_text && (
            <div className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Examiner Feedback
              </span>
              <p className="text-xs text-[var(--ink-primary)] leading-relaxed">
                {response.feedback_text}
              </p>
            </div>
          )}

          {/* Underlined Keyword Diff (hidden when AI grading failed due to outage) */}
          {!isGradingError && (
            <KeywordDiff
              msKeywords={question.ms_keywords}
              matchedKeywords={matchedKeywords}
              missingKeywords={missingKeywords}
              studentAnswerText={response?.answer_text}
              hasEvaluatedWorking={Boolean(
                response &&
                  response.earned_marks !== null &&
                  response.earned_marks !== undefined &&
                  (response.earned_marks > 0 ||
                    Boolean(response.answer_text?.trim()) ||
                    (response.answer_object_keys?.length ?? 0) > 0),
              )}
            />
          )}

          {/* Quiet Hairline Examiner Report Callout (ONLY when examiner_trap_note is present) */}
          {examinerTrapNote && examinerTrapNote.trim().length > 0 && (
            <div
              data-testid={`examiner-trap-${question.question_number}`}
              className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3 space-y-1"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--ink-primary)]">
                <FileWarning className="h-3.5 w-3.5 text-[var(--mark-warn-fg)]" strokeWidth={1.5} />
                <span>Examiner Report Trap</span>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                {examinerTrapNote}
              </p>
            </div>
          )}

          {/* Action Row: Official MS Toggle + Add to Redemption Queue + Appeal This Mark */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowOfficialMs((v) => !v)}
                className="h-9 min-h-[44px] sm:min-h-0 px-2.5 text-xs gap-1.5 text-[var(--ink-secondary)]"
              >
                <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>{showOfficialMs ? "Hide Mark Scheme" : "Official Mark Scheme"}</span>
              </Button>

              <Button
                type="button"
                variant={queuedRedemption ? "subtle" : "outline"}
                size="sm"
                disabled={queueingRedemption || queuedRedemption}
                onClick={handleAddToRedemption}
                className="h-9 min-h-[44px] sm:min-h-0 px-3 text-xs gap-1.5"
              >
                {queuedRedemption ? (
                  <Check className="h-3.5 w-3.5 text-[var(--mark-earned-fg)]" strokeWidth={1.5} />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                )}
                <span>
                  {queuedRedemption
                    ? "Queued in Redemption"
                    : queueingRedemption
                      ? "Adding..."
                      : "Add to Redemption Queue"}
                </span>
              </Button>
            </div>

            {response && response.earned_marks !== null && response.earned_marks !== undefined && (
              <div className="flex items-center gap-2">
                {response.appeal_history && response.appeal_history.length > 0 && (
                  <Badge variant="outline" className="font-mono text-[10px]">
                    Appealed ×{response.appeal_history.length}
                  </Badge>
                )}
                {isGradingError && (
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    disabled={retryingGrade}
                    onClick={handleRetryGrading}
                    className="h-9 min-h-[44px] sm:min-h-0 px-3 text-xs gap-1.5"
                  >
                    <RotateCcw className={`h-3.5 w-3.5 ${retryingGrade ? "animate-spin" : ""}`} strokeWidth={1.5} />
                    <span>{retryingGrade ? "Retrying..." : "Retry Grading Now"}</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant={appealOpen ? "subtle" : "outline"}
                  size="sm"
                  onClick={() => setAppealOpen((v) => !v)}
                  className="h-9 min-h-[44px] sm:min-h-0 px-3 text-xs gap-1.5"
                >
                  <Scale className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Appeal This Mark</span>
                </Button>
              </div>
            )}
          </div>

          {/* Official Mark Scheme Collapsible */}
          {showOfficialMs && (
            <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-1">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                Cambridge MS Criteria ({question.ms_mark_codes.join(", ") || `${maxMarks} marks`})
              </span>
              <p className="whitespace-pre-wrap text-xs text-[var(--ink-secondary)] leading-relaxed">
                {question.ms_text || "No mark scheme text recorded."}
              </p>
            </div>
          )}

          {/* Inline Appeal Drawer */}
          {appealOpen && response && (
            <AppealInlineDrawer
              responseId={response.id}
              questionNumber={question.question_number}
              currentMarks={earnedMarks}
              maxMarks={maxMarks}
              appealHistory={response.appeal_history ?? []}
              onClose={() => setAppealOpen(false)}
              onAppealSuccess={(payload) => {
                onAppealSuccess(payload);
              }}
            />
          )}
        </div>
      </div>

      {/* Full-Resolution Image Inspection Lightbox */}
      {zoomImageUrl && (
        <Dialog open={Boolean(zoomImageUrl)} onOpenChange={() => setZoomImageUrl(null)}>
          <DialogContent className="sm:max-w-4xl max-h-[90vh]">
            <DialogHeader>
              <DialogTitle className="font-mono text-sm">
                Submitted Script — Q{question.question_number}
              </DialogTitle>
            </DialogHeader>
            <div className="overflow-auto max-h-[75vh] rounded border border-[var(--border-hairline)] bg-white p-2">
              <img
                src={zoomImageUrl}
                alt={`Full resolution working for Q${question.question_number}`}
                className="mx-auto max-w-full object-contain"
              />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </article>
  );
}
