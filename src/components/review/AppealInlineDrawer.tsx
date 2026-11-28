import { useState } from "react";
import { Scale, Loader2, X, CheckCircle2, History } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { apiClient } from "@/lib/apiClient.ts";
import { toast } from "sonner";
import type {
  PaperInsightSummaryDto,
  ReviewAppealEntry,
  ReviewAttempt,
  ReviewResponse,
} from "./types.ts";

interface AppealResponsePayload {
  response: ReviewResponse;
  appeal: ReviewAppealEntry;
  attempt: ReviewAttempt;
  summary: PaperInsightSummaryDto | null;
}

interface AppealInlineDrawerProps {
  responseId: string;
  questionNumber: string;
  currentMarks: number;
  maxMarks: number;
  appealHistory: ReviewAppealEntry[];
  onClose: () => void;
  onAppealSuccess: (payload: AppealResponsePayload) => void;
}

const QUICK_REASONS = [
  "Valid alternative method",
  "Error Carried Forward (FT/ecf)",
  "Misread handwritten step in image",
  "OWTTE scientific phrasing matches MS",
];

export function AppealInlineDrawer({
  responseId,
  questionNumber,
  currentMarks,
  maxMarks,
  appealHistory,
  onClose,
  onAppealSuccess,
}: AppealInlineDrawerProps) {
  const [disputeNote, setDisputeNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = disputeNote.trim();
    if (trimmed.length < 3) {
      setErrorMsg("Enter at least 3 characters explaining why your mark should be re-checked.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const payload = await apiClient.post<AppealResponsePayload>(
        `/api/responses/${responseId}/appeal`,
        { disputeNote: trimmed },
      );

      onAppealSuccess(payload);
      setDisputeNote("");
      toast.success(
        `Appeal ${payload.appeal.decision}: Q${questionNumber} updated to ${payload.response.earned_marks ?? 0}/${maxMarks}`,
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to submit appeal";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      aria-label={`Appeal Drawer for Question ${questionNumber}`}
      className="mt-3 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3.5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <Scale className="h-3.5 w-3.5 text-[var(--ink-primary)]" strokeWidth={1.5} />
          <span className="text-xs font-semibold text-[var(--ink-primary)]">
            Appeal Q{questionNumber} Mark ({currentMarks}/{maxMarks})
          </span>
          <Badge variant="outline" className="font-mono text-[10px]">
            gemini-3.5-flash re-check
          </Badge>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close appeal drawer"
          className="flex min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 items-center justify-center rounded p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)] transition-colors"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.5} />
        </button>
      </div>

      {/* Quick Reason Chips */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_REASONS.map((reason) => (
          <button
            key={reason}
            type="button"
            onClick={() =>
              setDisputeNote((prev) =>
                prev.trim() ? `${prev.trim()} — ${reason}` : reason,
              )
            }
            className="min-h-[44px] sm:min-h-0 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 sm:py-1 text-[10px] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] transition-colors"
          >
            + {reason}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <textarea
          value={disputeNote}
          onChange={(e) => setDisputeNote(e.target.value)}
          rows={3}
          disabled={submitting}
          placeholder="Explain your working (e.g. 'I used integration by parts in line 2, please re-check M1')..."
          className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
        />

        {errorMsg && (
          <p className="text-[11px] text-[var(--mark-missed-fg)]">{errorMsg}</p>
        )}

        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={submitting}
            className="h-9 min-h-[44px] sm:min-h-0 px-3 text-xs"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="default"
            size="sm"
            disabled={submitting}
            className="h-9 min-h-[44px] sm:min-h-0 px-3 text-xs gap-1.5"
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                Re-checking with gemini-3.5-flash...
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                Submit Appeal
              </>
            )}
          </Button>
        </div>
      </form>

      {/* Appeal History Trail */}
      {appealHistory.length > 0 && (
        <div className="border-t border-[var(--border-hairline)] pt-2.5 space-y-2">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            <History className="h-3 w-3" strokeWidth={1.5} />
            <span>Appeal History ({appealHistory.length})</span>
          </div>
          <div className="space-y-1.5">
            {appealHistory
              .slice()
              .reverse()
              .map((entry, idx) => (
                <div
                  key={`${entry.timestamp}-${idx}`}
                  className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 text-[11px] space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className={`font-mono text-[10px] uppercase ${
                          entry.decision === "upheld"
                            ? "border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] text-[var(--mark-earned-fg)]"
                            : entry.decision === "adjusted"
                              ? "border-[var(--mark-partial-border)] bg-[var(--mark-partial-bg)] text-[var(--mark-partial-fg)]"
                              : "border-[var(--border-strong)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {entry.decision}
                      </Badge>
                      <span className="font-mono tabular-nums font-semibold text-[var(--ink-primary)]">
                        {entry.previous_marks} → {entry.new_marks}/{maxMarks}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                      {entry.model_used}
                    </span>
                  </div>
                  <p className="text-[var(--ink-secondary)] italic">
                    &ldquo;{entry.dispute_note}&rdquo;
                  </p>
                  <p className="text-[var(--ink-primary)]">{entry.rationale}</p>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
