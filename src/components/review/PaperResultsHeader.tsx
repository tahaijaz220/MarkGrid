import { useMemo } from "react";
import { Clock, CheckCircle2, AlertTriangle, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge.tsx";
import {
  GAP_LABELS,
  type GapCategory,
  type ReviewAttempt,
  type ReviewPaper,
  type ReviewQuestion,
  type ReviewResponse,
} from "./types.ts";

interface PaperResultsHeaderProps {
  paper: ReviewPaper;
  attempt: ReviewAttempt;
  questions: ReviewQuestion[];
  responses: ReviewResponse[];
}

interface GapSegment {
  category: Exclude<GapCategory, "none">;
  label: string;
  marksLost: number;
  colorHex: string;
}

const GAP_BAR_COLORS: Record<Exclude<GapCategory, "none">, string> = {
  conceptual: "var(--mark-missed-accent)",
  missing_keyword: "var(--mark-warn-accent)",
  arithmetic_algebra: "var(--mark-partial-accent)",
  skipped_working: "var(--ink-secondary)",
  unit_sigfig: "var(--ink-muted)",
  misread_question: "var(--ink-primary)",
};

function formatDurationMinutes(seconds: number): string {
  const mins = Math.round(seconds / 60);
  return `${mins}m`;
}

export function PaperResultsHeader({
  paper,
  attempt,
  questions,
  responses,
}: PaperResultsHeaderProps) {
  const [showPlan, setShowPlan] = useState(false);

  const metrics = useMemo(() => {
    const responseByQ = new Map<string, ReviewResponse>();
    for (const r of responses) {
      responseByQ.set(r.question_id, r);
    }

    let computedTotal = 0;
    let computedMax = 0;
    let totalTimeSeconds = 0;
    const lostByGap = new Map<Exclude<GapCategory, "none">, number>();

    for (const q of questions) {
      const r = responseByQ.get(q.id);
      const earned = r?.earned_marks ?? 0;
      const lost = Math.max(0, q.max_marks - earned);
      computedTotal += earned;
      computedMax += q.max_marks;
      totalTimeSeconds += r?.time_spent_seconds ?? 0;

      if (lost > 0) {
        const rawGap = r?.gap_category ?? "skipped_working";
        const cat: Exclude<GapCategory, "none"> =
          rawGap === "none" ? "conceptual" : rawGap;
        lostByGap.set(cat, (lostByGap.get(cat) ?? 0) + lost);
      }
    }

    const totalScore = attempt.total_score ?? Math.round(computedTotal * 100) / 100;
    const maxScore = attempt.max_score > 0 ? attempt.max_score : computedMax || paper.total_marks;
    const totalLost = Math.max(0, Math.round((maxScore - totalScore) * 100) / 100);
    const budgetTimeSeconds = maxScore * 72;

    const segments: GapSegment[] = Array.from(lostByGap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([category, marksLost]) => ({
        category,
        label: GAP_LABELS[category],
        marksLost: Math.round(marksLost * 100) / 100,
        colorHex: GAP_BAR_COLORS[category],
      }));

    return {
      totalScore,
      maxScore,
      totalLost,
      totalTimeSeconds,
      budgetTimeSeconds,
      segments,
    };
  }, [attempt.max_score, attempt.total_score, paper.total_marks, questions, responses]);

  const summary = attempt.paper_insight_summary;
  const predictedGrade = attempt.predicted_grade ?? summary?.predictedGrade ?? null;
  const boundaryDeltaText = useMemo(() => {
    if (summary?.boundarySummary) {
      // Extract parenthetical or summary cleanly
      const match = summary.boundarySummary.match(/\(([^)]+)\)/);
      if (match?.[1]) return match[1];
      return summary.boundarySummary;
    }
    const pct = Math.round((metrics.totalScore / Math.max(1, metrics.maxScore)) * 100);
    return `${pct}% overall`;
  }, [metrics.maxScore, metrics.totalScore, summary?.boundarySummary]);

  const isOverTime = metrics.totalTimeSeconds > paper.duration_minutes * 60;
  const actionBullets = summary?.actionPlanBullets ?? [];

  return (
    <section
      aria-label="Paper Results Summary"
      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-6 space-y-5"
    >
      {/* Top High-Contrast Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-semibold tracking-tight text-[var(--ink-primary)]">
              {paper.paper_code}
            </span>
            <Badge variant="outline" className="text-[10px] font-mono uppercase">
              {paper.paper_type === "mcq" ? "Paper 1 MCQ" : "Structured"}
            </Badge>
            {attempt.submitted_at && (
              <span className="text-[11px] font-mono text-[var(--ink-muted)]">
                Graded {new Date(attempt.submitted_at).toLocaleDateString()}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--ink-secondary)]">
            Post-Paper Examiner Review, Keyword Diff & Appeals
          </p>
        </div>

        {/* Score + Grade Badge + Boundary Delta + Time */}
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          {/* Score & Delta */}
          <div className="flex items-center gap-3">
            <div className="text-left sm:text-right">
              <div
                data-testid="results-score"
                className="font-mono text-2xl font-bold tabular-nums tracking-tight text-[var(--ink-primary)]"
              >
                {metrics.totalScore}/{metrics.maxScore}
              </div>
              <div
                data-testid="results-boundary-delta"
                className="font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]"
              >
                {boundaryDeltaText}
              </div>
            </div>

            {predictedGrade && (
              <div
                data-testid="results-grade-badge"
                aria-label={`Predicted Grade ${predictedGrade}`}
                className={`flex h-11 min-w-[44px] px-2.5 items-center justify-center rounded-md border font-mono text-lg font-bold ${
                  predictedGrade === "A*" || predictedGrade === "A"
                    ? "border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] text-[var(--mark-earned-fg)]"
                    : predictedGrade === "B" || predictedGrade === "C"
                      ? "border-[var(--mark-partial-border)] bg-[var(--mark-partial-bg)] text-[var(--mark-partial-fg)]"
                      : "border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] text-[var(--mark-missed-fg)]"
                }`}
              >
                {predictedGrade}
              </div>
            )}
          </div>

          {/* Total Time vs Budget */}
          <div className="border-l border-[var(--border-hairline)] pl-4 space-y-0.5">
            <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
              <Clock className="h-3 w-3" strokeWidth={1.5} />
              <span>Time vs Budget</span>
            </div>
            <div
              className={`font-mono text-xs font-semibold tabular-nums flex items-center gap-1.5 ${
                isOverTime ? "text-[var(--mark-warn-fg)]" : "text-[var(--ink-primary)]"
              }`}
            >
              <span>
                {formatDurationMinutes(metrics.totalTimeSeconds)} /{" "}
                {formatDurationMinutes(metrics.budgetTimeSeconds)}
              </span>
              {isOverTime && <AlertTriangle className="h-3 w-3" strokeWidth={1.5} />}
            </div>
            <div className="text-[10px] font-mono text-[var(--ink-muted)] tabular-nums">
              Exam limit: {paper.duration_minutes}m
            </div>
          </div>
        </div>
      </div>

      {/* Gap Breakdown Horizontal Bar (Zero bloated pie charts) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Marks Lost by Gap Type
          </span>
          <span className="font-mono tabular-nums text-[var(--ink-secondary)]">
            {metrics.totalLost === 0
              ? "0 marks lost — clean script"
              : `${metrics.totalLost} marks lost total`}
          </span>
        </div>

        {metrics.totalLost === 0 ? (
          <div className="flex items-center gap-2 rounded border border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] px-3 py-2 text-xs text-[var(--mark-earned-fg)]">
            <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} />
            <span className="font-medium">Full marks across all questions. No syllabus gaps recorded.</span>
          </div>
        ) : (
          <div className="space-y-2">
            {/* Horizontal Stacked Bar */}
            <div
              role="img"
              aria-label="Gap Breakdown Bar"
              className="flex h-2.5 w-full overflow-hidden rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
            >
              {metrics.segments.map((seg) => {
                const widthPct = (seg.marksLost / Math.max(1, metrics.totalLost)) * 100;
                return (
                  <div
                    key={seg.category}
                    title={`${seg.label}: ${seg.marksLost} marks`}
                    style={{
                      width: `${widthPct}%`,
                      minWidth: "4px",
                      backgroundColor: seg.colorHex,
                    }}
                    className="h-full border-r border-[var(--bg-surface)] last:border-r-0 transition-all duration-150"
                  />
                );
              })}
            </div>

            {/* Compact Ranked Legend */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px]">
              {metrics.segments.map((seg) => (
                <div key={seg.category} className="flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-[2px] inline-block flex-shrink-0"
                    style={{ backgroundColor: seg.colorHex }}
                  />
                  <span className="text-[var(--ink-secondary)]">{seg.label}</span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--ink-primary)]">
                    -{seg.marksLost}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible 3-Point Examiner Action Plan */}
      {actionBullets.length > 0 && (
        <div className="border-t border-[var(--border-hairline)] pt-3">
          <button
            type="button"
            onClick={() => setShowPlan((v) => !v)}
            className="flex w-full min-h-[44px] sm:min-h-0 items-center justify-between text-left text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors py-1"
          >
            <span>Examiner 3-Point Action Plan</span>
            {showPlan ? (
              <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.5} />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
          </button>

          {showPlan && (
            <ul className="mt-2 grid grid-cols-1 md:grid-cols-3 gap-2">
              {actionBullets.map((bullet, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-xs text-[var(--ink-primary)] leading-relaxed"
                >
                  <span className="font-mono text-[11px] font-bold text-[var(--ink-muted)] mt-0.5">
                    0{idx + 1}
                  </span>
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
