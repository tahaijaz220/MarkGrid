import { useState } from "react";
import { Lightbulb, HelpCircle, AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog.tsx";
import { apiClient } from "@/lib/apiClient.ts";

interface SocraticHintDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  attemptId: string;
  questionId: string;
  questionNumber: string;
  currentWorking?: string;
  hintsUsedCount: number;
  onHintReceived: (hint: string, hintsUsed: number) => void;
}

export function SocraticHintDrawer({
  open,
  onOpenChange,
  attemptId,
  questionId,
  questionNumber,
  currentWorking = "",
  hintsUsedCount,
  onHintReceived,
}: SocraticHintDrawerProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [hintText, setHintText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRequestHint = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const res = await apiClient.post<{ hint: string; hintsUsed: number }>(
        `/api/attempts/${attemptId}/hint`,
        {
          questionId,
          studentWorking: currentWorking,
        },
      );

      setHintText(res.hint);
      onHintReceived(res.hint, res.hintsUsed);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to generate hint");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                <HelpCircle className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
              </div>
              <DialogTitle className="text-sm font-semibold">
                Socratic Hint • Q{questionNumber}
              </DialogTitle>
            </div>
            <span className="tabular-mono text-[10px] text-[var(--ink-muted)]">
              Hints used: {hintsUsedCount}
            </span>
          </div>
          <DialogDescription className="text-xs text-[var(--ink-secondary)]">
            Examiner-guided directional nudge. It points toward the underlying principle without giving away final calculations.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {hintText ? (
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                <Lightbulb className="h-3.5 w-3.5 text-[var(--mark-partial-fg)]" strokeWidth={1.5} />
                Examiner Guidance
              </div>
              <p className="text-xs text-[var(--ink-primary)] leading-relaxed">
                {hintText}
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center space-y-2">
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed max-w-xs mx-auto">
                Roadblocked on this question? Click below to analyze your current working and get a focused directional nudge.
              </p>
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={handleRequestHint}
                disabled={isLoading}
                className="mt-2 text-xs"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                    Analyzing working...
                  </>
                ) : (
                  <>
                    <Lightbulb className="h-3.5 w-3.5 mr-1.5" strokeWidth={1.5} />
                    Get Directional Hint
                  </>
                )}
              </Button>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-1.5 p-2 rounded bg-red-500/10 text-red-600 text-xs border border-red-500/20">
              <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
