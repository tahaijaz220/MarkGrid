import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, AlertCircle, RefreshCw, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import {
  streamAttemptGrading,
  type GradeCompletePayload,
  type GradeProgressPayload,
} from "@/lib/gradeStreamClient.ts";

interface GradingProgressViewProps {
  attemptId: string;
  paperCode: string;
  totalQuestions: number;
  initialCompleted?: GradeCompletePayload | null;
  onBackToLibrary: () => void;
  onStartFreshAttempt?: () => void;
  onOpenReview?: () => void;
}

export function GradingProgressView({
  attemptId,
  paperCode,
  totalQuestions,
  initialCompleted = null,
  onBackToLibrary,
  onStartFreshAttempt,
  onOpenReview,
}: GradingProgressViewProps) {
  const [statusMessage, setStatusMessage] = useState<string>(
    `Preparing Cambridge examiner pipeline for ${paperCode}...`,
  );
  const [completedCount, setCompletedCount] = useState(0);
  const [totalCount, setTotalCount] = useState(totalQuestions);
  const [progressItems, setProgressItems] = useState<GradeProgressPayload[]>([]);
  const [completedPayload, setCompletedPayload] = useState<GradeCompletePayload | null>(
    initialCompleted,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryTrigger, setRetryTrigger] = useState(0);

  const activeRequestRef = useRef(false);

  useEffect(() => {
    if (completedPayload) return;
    if (activeRequestRef.current) return;

    const controller = new AbortController();
    activeRequestRef.current = true;
    setErrorMessage(null);

    streamAttemptGrading(
      attemptId,
      {
        onStart: (ev) => {
          setTotalCount(ev.totalQuestions);
          setStatusMessage(
            ev.paperType === "mcq"
              ? `Checking ${ev.totalQuestions} MCQ keys deterministically...`
              : `Dispatching ${ev.totalQuestions} questions to Cambridge AI Examiner...`,
          );
        },
        onProgress: (ev) => {
          setCompletedCount(ev.completed);
          setTotalCount(ev.total);
          setStatusMessage(ev.message);
          setProgressItems((prev) => [...prev, ev]);
        },
        onComplete: (ev) => {
          setCompletedPayload(ev);
          setStatusMessage("Grading complete.");
        },
        onError: (msg) => {
          setErrorMessage(msg);
        },
      },
      controller.signal,
    )
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to grade paper");
        }
      })
      .finally(() => {
        activeRequestRef.current = false;
      });

    return () => {
      controller.abort();
      activeRequestRef.current = false;
    };
  }, [attemptId, completedPayload, retryTrigger]);

  if (errorMessage) {
    return (
      <div className="mx-auto max-w-xl p-6 sm:p-10 space-y-5">
        <div className="rounded-lg border border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] p-5 space-y-3">
          <div className="flex items-center gap-2 text-[var(--mark-missed-fg)] font-semibold text-sm">
            <AlertCircle className="h-4 w-4" strokeWidth={1.5} />
            <span>Grading Pipeline Interrupted</span>
          </div>
          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{errorMessage}</p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => {
              setProgressItems([]);
              setCompletedCount(0);
              setErrorMessage(null);
              setRetryTrigger((n) => n + 1);
            }}
            className="gap-1.5 text-xs min-h-[44px] sm:min-h-0"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
            Retry Grading
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onBackToLibrary}
            className="gap-1.5 text-xs min-h-[44px] sm:min-h-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            Back to Papers
          </Button>
        </div>
      </div>
    );
  }

  if (!completedPayload) {
    const pct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    return (
      <div className="mx-auto max-w-2xl p-6 sm:p-12 space-y-6">
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <span className="font-mono text-xs text-[var(--ink-muted)]">{paperCode}</span>
              <h2 className="text-base font-semibold tracking-tight text-[var(--ink-primary)]">
                Cambridge AI Examiner Marking Script
              </h2>
            </div>
            <Loader2 className="h-5 w-5 animate-spin text-[var(--ink-primary)]" strokeWidth={1.5} />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono text-[var(--ink-secondary)]">{statusMessage}</span>
              <span className="font-mono tabular-nums font-semibold text-[var(--ink-primary)]">
                {pct}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
              <div
                className="h-full bg-[var(--ink-primary)] transition-all duration-150"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {progressItems.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--border-hairline)]">
              {progressItems.map((item) => (
                <Badge
                  key={item.questionId}
                  variant="outline"
                  className="font-mono text-[11px] tabular-nums"
                >
                  Q{item.questionNumber}: {item.earnedMarks}/{item.maxMarks}
                </Badge>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const { summary, responses } = completedPayload;

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-8 space-y-6">
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[var(--mark-earned-fg)]" strokeWidth={1.5} />
              <span className="font-mono text-xs text-[var(--ink-muted)]">{paperCode}</span>
            </div>
            <h2 className="text-lg font-semibold tracking-tight text-[var(--ink-primary)]">
              Graded Script Summary
            </h2>
            <p className="font-mono text-xs text-[var(--ink-secondary)] tabular-nums">
              {summary.boundarySummary}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="font-mono text-2xl font-bold tabular-nums text-[var(--ink-primary)]">
                {summary.totalScore}/{summary.maxScore}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] font-mono tabular-nums">
                {Math.round(summary.totalTimeSeconds / 60)}m /{" "}
                {Math.round(summary.budgetTimeSeconds / 60)}m budget
              </div>
            </div>
            {summary.predictedGrade && (
              <div className="flex h-12 w-12 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] font-mono text-lg font-bold text-[var(--ink-primary)]">
                {summary.predictedGrade}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Examiner 3-Point Action Plan
          </h3>
          <ul className="space-y-2">
            {summary.actionPlanBullets.map((bullet, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2.5 text-xs text-[var(--ink-primary)] leading-relaxed"
              >
                <span className="font-mono font-bold text-[var(--ink-muted)]">0{idx + 1}</span>
                <span>{bullet}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Question Breakdown ({responses.length} Graded)
          </h3>
          <div className="divide-y divide-[var(--border-hairline)] rounded-md border border-[var(--border-hairline)]">
            {responses.map((r, idx) => {
              const items = r.mark_breakdown?.mark_items ?? [];
              const maxM = items.reduce((s, it) => s + it.max, 0) || 1;
              const earnedM = r.earned_marks ?? 0;
              return (
                <div key={r.id} className="p-3 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-[var(--ink-primary)]">
                        #{idx + 1}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums font-medium text-[var(--ink-primary)]">
                        {earnedM}/{maxM}
                      </span>
                      {r.gap_category && r.gap_category !== "none" && (
                        <Badge variant="outline" className="text-[10px] font-mono">
                          {r.gap_category}
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {items.map((m, mIdx) => {
                        const upperCode = m.code.toUpperCase();
                        const isFt = (upperCode.includes("FT") || upperCode.includes("ECF")) && m.earned > 0;
                        return (
                          <span
                            key={mIdx}
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums border ${
                              isFt || m.status === "partial"
                                ? "border-[var(--mark-partial-border)] bg-[var(--mark-partial-bg)] text-[var(--mark-partial-fg)]"
                                : m.status === "earned"
                                  ? "border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] text-[var(--mark-earned-fg)]"
                                  : "border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] text-[var(--mark-missed-fg)]"
                            }`}
                          >
                            {m.code} {m.earned}/{m.max}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  {r.feedback_text && (
                    <p className="text-[11px] text-[var(--ink-secondary)] leading-relaxed">
                      {r.feedback_text}
                    </p>
                  )}
                  {r.missing_keywords && r.missing_keywords.length > 0 && (
                    <p className="text-[11px] font-mono text-[var(--mark-warn-fg)]">
                      Missing keywords: {r.missing_keywords.join(", ")}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-hairline)]">
          <Button type="button" variant="outline" size="sm" onClick={onBackToLibrary} className="text-xs min-h-[44px] sm:min-h-0">
            Back to Papers
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {onStartFreshAttempt && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onStartFreshAttempt}
                className="text-xs min-h-[44px] sm:min-h-0"
              >
                Solve Paper Again
              </Button>
            )}
            {onOpenReview && (
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={onOpenReview}
                className="text-xs min-h-[44px] sm:min-h-0"
              >
                Open Review &amp; Appeals
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
