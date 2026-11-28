import { useState, useEffect } from "react";
import { Clock, Pause, Play, HelpCircle, Bookmark, Send, AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { Badge } from "@/components/ui/badge.tsx";

interface TelemetryBarProps {
  paperCode: string;
  questionNumber: string;
  maxMarks: number;
  questionIndex: number;
  totalQuestions: number;
  questionTimeSeconds: number;
  isFlagged: boolean;
  durationMinutes: number;
  onPrevQuestion: () => void;
  onNextQuestion: () => void;
  onToggleFlag: () => void;
  onOpenHint: () => void;
  onSubmitExam: () => void;
  onTickQuestionTime: (seconds: number) => void;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function TelemetryBar({
  paperCode,
  questionNumber,
  maxMarks,
  questionIndex,
  totalQuestions,
  questionTimeSeconds,
  isFlagged,
  durationMinutes,
  onPrevQuestion,
  onNextQuestion,
  onToggleFlag,
  onOpenHint,
  onSubmitExam,
  onTickQuestionTime,
}: TelemetryBarProps) {
  const [isPaused, setIsPaused] = useState(false);
  const [totalElapsedSeconds, setTotalElapsedSeconds] = useState(0);

  // Recommended pacing budget: 72 seconds per mark
  const budgetSeconds = Math.max(30, maxMarks * 72);
  const isPacingOver = questionTimeSeconds > budgetSeconds;

  // Auto-pause timer when tab is hidden / backgrounded
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        setIsPaused(true);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  // 1-second active telemetry interval
  useEffect(() => {
    if (isPaused) return;

    const interval = setInterval(() => {
      onTickQuestionTime(1);
      setTotalElapsedSeconds((s) => s + 1);
    }, 1000);

    return () => clearInterval(interval);
  }, [isPaused, onTickQuestionTime]);

  const totalRemainingSeconds = Math.max(0, durationMinutes * 60 - totalElapsedSeconds);

  return (
    <header className="flex flex-wrap items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 sm:px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 gap-x-2 gap-y-1.5 text-xs select-none max-w-full">
      {/* Left: Paper Identifier & Question Paging */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <span className="font-mono font-bold text-[var(--ink-primary)] tracking-tight truncate max-w-[120px] sm:max-w-none">
            {paperCode}
          </span>
          <Badge variant="outline" className="text-[10px] tabular-mono shrink-0">
            {questionIndex + 1} of {totalQuestions}
          </Badge>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 border-l border-[var(--border-hairline)] pl-2 sm:pl-3 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onPrevQuestion}
            disabled={questionIndex === 0}
            className="h-9 w-9 sm:h-8 sm:w-8 p-0"
            title="Previous question (J)"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
          </Button>

          <span className="font-mono font-semibold text-[var(--ink-primary)] px-1 whitespace-nowrap">
            Q{questionNumber}
          </span>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onNextQuestion}
            disabled={questionIndex >= totalQuestions - 1}
            className="h-9 w-9 sm:h-8 sm:w-8 p-0"
            title="Next question (K)"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
          </Button>
        </div>
      </div>

      {/* Center: Time-Per-Mark Telemetry & Pacing Warning */}
      <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
        {/* Active Question Telemetry */}
        <div className="flex items-center gap-1 sm:gap-1.5 font-mono text-[11px] whitespace-nowrap">
          <span className="text-[var(--ink-muted)] hidden sm:inline">Q-Time:</span>
          <span
            className={`font-semibold tabular-mono px-1.5 py-0.5 rounded ${
              isPacingOver
                ? "bg-amber-500/15 text-[#D97706] border border-amber-500/30"
                : "text-[var(--ink-primary)]"
            }`}
          >
            {formatDuration(questionTimeSeconds)}
          </span>
          <span className="text-[var(--ink-muted)] text-[10px]">
            / budget {formatDuration(budgetSeconds)}
          </span>

          {isPacingOver && (
            <span
              className="inline-flex items-center gap-1 text-[10px] text-[#D97706] font-sans font-medium"
              title="Time spent on this question exceeds the recommended 72s per mark budget"
            >
              <AlertTriangle className="h-3 w-3 shrink-0" strokeWidth={1.5} />
              <span className="hidden sm:inline">Pacing Alert</span>
            </span>
          )}
        </div>

        {/* Paper Countdown */}
        <div className="flex items-center gap-1 sm:gap-1.5 border-l border-[var(--border-hairline)] pl-2 sm:pl-3 font-mono text-[11px] whitespace-nowrap">
          <Clock className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0" strokeWidth={1.5} />
          <span className="text-[var(--ink-secondary)] hidden md:inline">Remaining:</span>
          <span className="font-bold tabular-mono text-[var(--ink-primary)]">
            {formatDuration(totalRemainingSeconds)}
          </span>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setIsPaused((v) => !v)}
          className="h-9 w-9 sm:h-8 sm:w-8 p-0 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
          title={isPaused ? "Resume timer" : "Pause timer"}
        >
          {isPaused ? (
            <Play className="h-3.5 w-3.5 text-[#059669]" strokeWidth={1.5} />
          ) : (
            <Pause className="h-3.5 w-3.5" strokeWidth={1.5} />
          )}
        </Button>
      </div>

      {/* Right: Actions (Hint, Flag, Submit) */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto sm:ml-0">
        <Button
          type="button"
          variant={isFlagged ? "subtle" : "ghost"}
          size="sm"
          onClick={onToggleFlag}
          className="h-9 sm:h-8 px-2.5 text-[11px] gap-1"
          title="Flag for review (F)"
          aria-label="Flag for review"
        >
          <Bookmark
            className={`h-3.5 w-3.5 sm:h-3 sm:w-3 ${isFlagged ? "text-[#D97706] fill-[#D97706]" : ""}`}
            strokeWidth={1.5}
          />
          <span className="hidden sm:inline">Flag</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onOpenHint}
          className="h-9 sm:h-8 px-2.5 text-[11px] gap-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          title="Socratic Hint (H)"
        >
          <HelpCircle className="h-3.5 w-3.5 sm:h-3 sm:w-3 text-[#0284C7]" strokeWidth={1.5} />
          <span>Hint</span>
        </Button>

        <Button
          type="button"
          variant="default"
          size="sm"
          onClick={onSubmitExam}
          className="h-9 sm:h-8 px-3 text-[11px] gap-1.5 font-medium"
        >
          <Send className="h-3.5 w-3.5 sm:h-3 sm:w-3" strokeWidth={1.5} />
          <span>Submit</span>
        </Button>
      </div>
    </header>
  );
}
