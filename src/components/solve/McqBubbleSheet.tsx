import { useEffect } from "react";
import { Bookmark, CornerDownLeft } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";

interface McqBubbleSheetProps {
  questionNumber: string;
  selectedOption?: string;
  isFlagged?: boolean;
  onSelectOption: (option: string) => void;
  onToggleFlag: () => void;
  onNextQuestion: () => void;
}

const OPTIONS = ["A", "B", "C", "D"];

export function McqBubbleSheet({
  questionNumber,
  selectedOption,
  isFlagged,
  onSelectOption,
  onToggleFlag,
  onNextQuestion,
}: McqBubbleSheetProps) {
  // Global keyboard shortcuts for rapid MCQ entry
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept if user is typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      const key = e.key.toUpperCase();
      if (key === "1" || key === "A") {
        e.preventDefault();
        onSelectOption("A");
      } else if (key === "2" || key === "B") {
        e.preventDefault();
        onSelectOption("B");
      } else if (key === "3" || key === "C") {
        e.preventDefault();
        onSelectOption("C");
      } else if (key === "4" || key === "D") {
        e.preventDefault();
        onSelectOption("D");
      } else if (key === "ENTER") {
        e.preventDefault();
        onNextQuestion();
      } else if (key === "F") {
        e.preventDefault();
        onToggleFlag();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onSelectOption, onNextQuestion, onToggleFlag]);

  return (
    <div className="flex h-full flex-col items-center justify-center bg-[var(--bg-canvas)] p-6 space-y-8">
      <div className="text-center space-y-1">
        <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
          Paper 1 • Multiple Choice
        </span>
        <h3 className="text-xl font-bold font-mono text-[var(--ink-primary)]">
          Question {questionNumber}
        </h3>
        <p className="text-xs text-[var(--ink-secondary)]">
          Select your response. Press <kbd className="px-1.5 py-0.5 rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] font-mono text-[10px]">A-D</kbd> or <kbd className="px-1.5 py-0.5 rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] font-mono text-[10px]">1-4</kbd> to pick, <kbd className="px-1.5 py-0.5 rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] font-mono text-[10px]">Enter</kbd> to proceed.
        </p>
      </div>

      {/* Bubble Options */}
      <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
        {OPTIONS.map((opt, idx) => {
          const isSelected = selectedOption === opt;
          return (
            <button
              key={opt}
              type="button"
              onClick={() => onSelectOption(opt)}
              className={`group flex flex-col items-center justify-center h-20 w-20 sm:h-24 sm:w-24 rounded-full border-2 transition-all duration-150 select-none min-h-[44px] min-w-[44px] ${
                isSelected
                  ? "bg-[var(--ink-primary)] border-[var(--ink-primary)] text-[var(--bg-surface)] scale-105"
                  : "bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--ink-primary)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span className="text-2xl sm:text-3xl font-bold font-mono tracking-tight">
                {opt}
              </span>
              <span
                className={`text-[10px] font-mono mt-0.5 ${
                  isSelected ? "text-[var(--bg-surface)]/70" : "text-[var(--ink-muted)]"
                }`}
              >
                Key: {idx + 1}
              </span>
            </button>
          );
        })}
      </div>

      {/* Action Footer */}
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant={isFlagged ? "subtle" : "outline"}
          size="sm"
          onClick={onToggleFlag}
          className="h-9 px-3 gap-1.5 text-xs min-h-[44px] sm:min-h-0"
        >
          <Bookmark
            className={`h-3.5 w-3.5 ${isFlagged ? "text-[#D97706] fill-[#D97706]" : ""}`}
            strokeWidth={1.5}
          />
          {isFlagged ? "Flagged for Review (F)" : "Flag for Review (F)"}
        </Button>

        <Button
          type="button"
          variant="default"
          size="sm"
          onClick={onNextQuestion}
          className="h-9 px-4 gap-1.5 text-xs min-h-[44px] sm:min-h-0"
        >
          <span>Next Question</span>
          <CornerDownLeft className="h-3 w-3 opacity-70" strokeWidth={1.5} />
        </Button>
      </div>
    </div>
  );
}
