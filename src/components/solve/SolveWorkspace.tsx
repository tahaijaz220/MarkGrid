import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  Pen,
  Highlighter,
  Eraser,
  RotateCcw,
  RotateCw,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  Type,
  Camera,
  Send,
  Loader2,
  X,
  Bookmark,
  CornerDownLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog.tsx";
import { apiClient } from "@/lib/apiClient.ts";
import { toast } from "sonner";
import { PdfQuestionViewer, type QuestionNavItem } from "./PdfQuestionViewer.tsx";
import { TypedLatexEditor } from "./TypedLatexEditor.tsx";
import { PhotoAnswerUploader } from "./PhotoAnswerUploader.tsx";
import { TelemetryBar } from "./TelemetryBar.tsx";
import { SocraticHintDrawer } from "./SocraticHintDrawer.tsx";
import type { StylusTool } from "./DirectPaperCanvas.tsx";

export interface QuestionData {
  id: string;
  question_number: string;
  page_numbers: number[];
  max_marks: number;
  topic_tag: string;
  ms_text: string;
  ms_keywords: string[];
  ms_mark_codes: string[];
  er_commentary?: string | null;
  mcq_correct_option?: string | null;
  order_index: number;
}

export interface ResponseData {
  id: string;
  question_id: string;
  input_mode: "canvas" | "photo" | "typed" | "mcq";
  answer_text?: string | null;
  answer_object_keys: string[];
  time_spent_seconds: number;
  hints_used: number;
  is_flagged?: boolean;
}

export interface PaperData {
  id: string;
  paper_code: string;
  paper_type: "mcq" | "structured";
  duration_minutes: number;
  total_marks: number;
  qp_object_key: string;
}

interface SolveWorkspaceProps {
  attemptId: string;
  paper: PaperData;
  questions: QuestionData[];
  initialResponses: ResponseData[];
  onExamSubmitted: () => void;
}

export function SolveWorkspace({
  attemptId,
  paper,
  questions,
  initialResponses,
  onExamSubmitted,
}: SolveWorkspaceProps) {
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);
  const [responses, setResponses] = useState<Map<string, ResponseData>>(() => {
    const map = new Map<string, ResponseData>();
    initialResponses.forEach((r) => map.set(r.question_id, r));
    return map;
  });

  // Stylus / Direct Solving Tool State
  const [stylusTool, setStylusTool] = useState<StylusTool>("pen");
  const [inkColor, setInkColor] = useState<string>("#09090B");
  const [strokeWidth, setStrokeWidth] = useState<number>(2);

  // PALM REJECTION: default true (only active pens like Apple Pencil / S-Pen draw; hand touch is ignored)
  const [palmRejection, setPalmRejection] = useState<boolean>(true);

  // Canvas Action Triggers (Undo, Redo, Clear)
  const [undoTrigger, setUndoTrigger] = useState(0);
  const [redoTrigger, setRedoTrigger] = useState(0);
  const [clearTrigger, setClearTrigger] = useState(0);

  // Slide-over Drawers for typed LaTeX or photo capture
  const [drawerMode, setDrawerMode] = useState<"none" | "typed" | "photo">("none");

  // Socratic Hint Drawer
  const [hintDrawerOpen, setHintDrawerOpen] = useState(false);

  // Submit Confirmation Dialog
  const [submitDialogOpen, setSubmitDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const responsesRef = useRef(responses);
  responsesRef.current = responses;
  const flushInkRef = useRef<(() => Promise<void>) | null>(null);
  const pendingTypedDraftRef = useRef<{ questionId: string; text: string } | null>(null);
  const inFlightSavesRef = useRef<Set<Promise<void>>>(new Set());

  const activeQuestion = questions[activeQuestionIndex];
  const activeResponse = activeQuestion ? responses.get(activeQuestion.id) : undefined;

  // Save response to backend using always-fresh responsesRef so timer ticks never clobber ink/text
  const saveResponseToBackend = useCallback(
    (
      questionId: string,
      updates: Partial<ResponseData> & { incrementSeconds?: number },
    ): Promise<void> => {
      const task = (async () => {
        try {
          const current = responsesRef.current.get(questionId);
          const nextMode =
            updates.input_mode ||
            current?.input_mode ||
            (paper.paper_type === "mcq" ? "mcq" : "canvas");
          const nextText =
            updates.answer_text !== undefined ? updates.answer_text : current?.answer_text;
          const nextKeys =
            updates.answer_object_keys !== undefined
              ? updates.answer_object_keys
              : current?.answer_object_keys || [];
          const nextFlag =
            updates.is_flagged !== undefined ? updates.is_flagged : current?.is_flagged;

          // Optimistically update responsesRef immediately so overlapping saves merge cleanly
          const optimistic: ResponseData = {
            id: current?.id ?? crypto.randomUUID(),
            question_id: questionId,
            input_mode: nextMode,
            answer_text: nextText,
            answer_object_keys: nextKeys,
            time_spent_seconds:
              (current?.time_spent_seconds ?? 0) + (updates.incrementSeconds ?? 0),
            hints_used: current?.hints_used ?? 0,
            is_flagged: nextFlag,
          };
          const nextRefMap = new Map(responsesRef.current);
          nextRefMap.set(questionId, optimistic);
          responsesRef.current = nextRefMap;

          const res = await apiClient.post<{ response: ResponseData }>(
            `/api/attempts/${attemptId}/response`,
            {
              questionId,
              inputMode: nextMode,
              answerText: nextText || undefined,
              answerObjectKeys: nextKeys,
              incrementTimeSeconds: updates.incrementSeconds,
              isFlagged: nextFlag,
            },
          );

          if (pendingTypedDraftRef.current?.questionId === questionId && updates.answer_text !== undefined) {
            pendingTypedDraftRef.current = null;
          }

          setResponses((prev) => {
            const map = new Map(prev);
            const latestLocal = responsesRef.current.get(questionId);
            const mergedKeys = Array.from(
              new Set([
                ...(res.response.answer_object_keys ?? []),
                ...(latestLocal?.answer_object_keys ?? []),
              ]),
            );
            const merged: ResponseData = {
              ...res.response,
              answer_object_keys:
                updates.answer_object_keys !== undefined
                  ? res.response.answer_object_keys
                  : mergedKeys,
            };
            map.set(questionId, merged);
            responsesRef.current = map;
            return map;
          });
        } catch (err) {
          console.error("Auto-save response failed:", err);
        }
      })();

      inFlightSavesRef.current.add(task);
      void task.finally(() => {
        inFlightSavesRef.current.delete(task);
      });
      return task;
    },
    [attemptId, paper.paper_type],
  );

  // Telemetry tick
  const handleTickQuestionTime = useCallback(
    (seconds: number) => {
      if (!activeQuestion) return;
      setResponses((prev) => {
        const map = new Map(prev);
        const existing = map.get(activeQuestion.id);
        const currentTime = existing?.time_spent_seconds || 0;
        const updated: ResponseData = existing
          ? { ...existing, time_spent_seconds: currentTime + seconds }
          : {
              id: crypto.randomUUID(),
              question_id: activeQuestion.id,
              input_mode: paper.paper_type === "mcq" ? "mcq" : "canvas",
              answer_object_keys: [],
              time_spent_seconds: currentTime + seconds,
              hints_used: 0,
            };
        map.set(activeQuestion.id, updated);
        return map;
      });

      // Periodically persist time every 15s
      const current = responses.get(activeQuestion.id);
      if (current && (current.time_spent_seconds + seconds) % 15 === 0) {
        saveResponseToBackend(activeQuestion.id, { incrementSeconds: 15 });
      }
    },
    [activeQuestion, paper.paper_type, responses, saveResponseToBackend],
  );

  // Global Keyboard Shortcuts (J: prev, K: next, H: hint, F: flag)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      if (e.key === "j" || e.key === "J") {
        e.preventDefault();
        setActiveQuestionIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "k" || e.key === "K") {
        e.preventDefault();
        setActiveQuestionIndex((i) => Math.min(questions.length - 1, i + 1));
      } else if (e.key === "h" || e.key === "H") {
        e.preventDefault();
        setHintDrawerOpen((v) => !v);
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        if (activeQuestion) {
          const currentFlag = activeResponse?.is_flagged || false;
          saveResponseToBackend(activeQuestion.id, { is_flagged: !currentFlag });
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeQuestion, activeResponse, questions.length, saveResponseToBackend]);

  // Submission handler: flush pending canvas ink + typed draft + in-flight saves before grading
  const handleConfirmSubmit = async () => {
    setIsSubmitting(true);
    try {
      await flushInkRef.current?.();
      if (pendingTypedDraftRef.current) {
        const { questionId, text } = pendingTypedDraftRef.current;
        pendingTypedDraftRef.current = null;
        await saveResponseToBackend(questionId, {
          input_mode: "typed",
          answer_text: text,
        });
      }
      if (inFlightSavesRef.current.size > 0) {
        await Promise.all(Array.from(inFlightSavesRef.current));
      }
      await apiClient.post(`/api/attempts/${attemptId}/submit`);
      toast.success("Exam submitted successfully! Preparing grading pipeline.");
      onExamSubmitted();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to submit exam");
      setIsSubmitting(false);
    }
  };

  // Build question navigator items
  const navItems: QuestionNavItem[] = useMemo(() => {
    return questions.map((q) => {
      const r = responses.get(q.id);
      const hasAnswer = Boolean(
        (r?.answer_text && r.answer_text.trim().length > 0) ||
          (r?.answer_object_keys && r.answer_object_keys.length > 0),
      );
      return {
        id: q.id,
        question_number: q.question_number,
        page_numbers: q.page_numbers,
        max_marks: q.max_marks,
        hasAnswer,
        isFlagged: Boolean(r?.is_flagged),
      };
    });
  }, [questions, responses]);

  const answeredCount = navItems.filter((i) => i.hasAnswer).length;
  const flaggedCount = navItems.filter((i) => i.isFlagged).length;

  if (!activeQuestion) {
    return (
      <div className="flex h-dvh items-center justify-center p-6 text-xs text-[var(--ink-muted)]">
        No questions loaded for this paper.
      </div>
    );
  }

  return (
    <div className="flex h-dvh w-full flex-col bg-[var(--bg-canvas)] overflow-hidden">
      {/* Top Telemetry Header */}
      <TelemetryBar
        paperCode={paper.paper_code}
        questionNumber={activeQuestion.question_number}
        maxMarks={activeQuestion.max_marks}
        questionIndex={activeQuestionIndex}
        totalQuestions={questions.length}
        questionTimeSeconds={activeResponse?.time_spent_seconds || 0}
        isFlagged={Boolean(activeResponse?.is_flagged)}
        durationMinutes={paper.duration_minutes}
        onPrevQuestion={() => setActiveQuestionIndex((i) => Math.max(0, i - 1))}
        onNextQuestion={() => setActiveQuestionIndex((i) => Math.min(questions.length - 1, i + 1))}
        onToggleFlag={() => {
          saveResponseToBackend(activeQuestion.id, {
            is_flagged: !activeResponse?.is_flagged,
          });
        }}
        onOpenHint={() => setHintDrawerOpen(true)}
        onSubmitExam={() => setSubmitDialogOpen(true)}
        onTickQuestionTime={handleTickQuestionTime}
      />

      {/* Main Past Paper Solving Desk (Centered, Natural Document View) */}
      <div className="relative flex-1 overflow-hidden flex flex-col">
        <PdfQuestionViewer
          qpObjectKey={paper.qp_object_key}
          questions={navItems}
          activeQuestionId={activeQuestion.id}
          attemptId={attemptId}
          stylusTool={stylusTool}
          inkColor={inkColor}
          strokeWidth={strokeWidth}
          palmRejection={palmRejection}
          undoTrigger={undoTrigger}
          redoTrigger={redoTrigger}
          clearTrigger={clearTrigger}
          onSelectQuestion={(qId) => {
            const idx = questions.findIndex((q) => q.id === qId);
            if (idx !== -1) setActiveQuestionIndex(idx);
          }}
          registerFlush={(fn) => {
            flushInkRef.current = fn;
          }}
          onPageAnnotationSaved={(page, inkKey, scriptKey) => {
            const existingKeys = responsesRef.current.get(activeQuestion.id)?.answer_object_keys || [];
            // Replace older snapshots for the same question+page slot so Gemini & Review see the latest ink & script
            const legacyToken = `/${activeQuestion.id}-p${page}/`;
            const inkToken = `/${activeQuestion.id}-ink-p${page}/`;
            const scriptToken = `/${activeQuestion.id}-script-p${page}/`;
            const nextKeys = existingKeys.filter(
              (k) =>
                !k.includes(legacyToken) &&
                !k.includes(inkToken) &&
                !k.includes(scriptToken),
            );
            nextKeys.push(inkKey);
            if (scriptKey) {
              nextKeys.push(scriptKey);
            }
            saveResponseToBackend(activeQuestion.id, {
              input_mode: "canvas",
              answer_object_keys: nextKeys,
            });
          }}
          targetPage={activeQuestion.page_numbers[0]}
        />

        {/* Floating Minimal Stylus & Drawing Palette (Direct on Paper) */}
        {paper.paper_type === "structured" && (
          <div className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 px-2 py-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] max-w-[calc(100vw-1rem)] overflow-x-auto">
            {/* Tool: Pen */}
            <button
              type="button"
              onClick={() => setStylusTool("pen")}
              className={`shrink-0 flex items-center gap-1 h-8 px-2.5 rounded-full text-xs font-medium transition-colors ${
                stylusTool === "pen"
                  ? "bg-[var(--ink-primary)] text-[var(--bg-surface)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
              }`}
              title="Pen tool"
            >
              <Pen className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span className="hidden sm:inline">Pen</span>
            </button>

            {/* Tool: Highlighter */}
            <button
              type="button"
              onClick={() => setStylusTool("highlighter")}
              className={`shrink-0 flex items-center gap-1 h-8 px-2.5 rounded-full text-xs font-medium transition-colors ${
                stylusTool === "highlighter"
                  ? "bg-[#FEF08A] text-[#854D0E] font-semibold"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
              }`}
              title="Highlighter tool"
            >
              <Highlighter className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span className="hidden sm:inline">Highlight</span>
            </button>

            {/* Tool: Eraser */}
            <button
              type="button"
              onClick={() => setStylusTool("eraser")}
              className={`shrink-0 flex items-center gap-1 h-8 px-2.5 rounded-full text-xs font-medium transition-colors ${
                stylusTool === "eraser"
                  ? "bg-[var(--ink-primary)] text-[var(--bg-surface)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
              }`}
              title="Eraser tool"
            >
              <Eraser className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span className="hidden sm:inline">Eraser</span>
            </button>

            {/* Ink Color + Compact Width Cycle */}
            {stylusTool === "pen" && (
              <div className="shrink-0 flex items-center gap-0.5 border-l border-[var(--border-hairline)] pl-1.5 ml-0.5">
                <button
                  type="button"
                  onClick={() => setInkColor("#09090B")}
                  className="h-7 w-7 rounded-full flex items-center justify-center hover:bg-[var(--bg-elevated)]"
                  title="Black Ink"
                >
                  <span
                    className={`h-4 w-4 rounded-full border bg-[#09090B] transition-transform ${
                      inkColor === "#09090B" ? "scale-110 ring-2 ring-[var(--focus-ring)] ring-offset-1" : "opacity-65"
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setInkColor("#0284C7")}
                  className="h-7 w-7 rounded-full flex items-center justify-center hover:bg-[var(--bg-elevated)]"
                  title="Cambridge Blue Ink"
                >
                  <span
                    className={`h-4 w-4 rounded-full border bg-[#0284C7] transition-transform ${
                      inkColor === "#0284C7" ? "scale-110 ring-2 ring-[var(--focus-ring)] ring-offset-1" : "opacity-65"
                    }`}
                  />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() =>
                setStrokeWidth((w) => (w === 1.5 ? 3 : w === 3 ? 5 : 1.5))
              }
              className="shrink-0 h-7 px-1.5 rounded-full flex items-center justify-center text-[10px] tabular-mono text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)] border-l border-[var(--border-hairline)] pl-2 ml-0.5"
              title="Cycle stroke thickness (1.5 / 3 / 5)"
            >
              {strokeWidth}px
            </button>

            {/* PALM REJECTION TOGGLE */}
            <div className="shrink-0 flex items-center border-l border-[var(--border-hairline)] pl-1.5 ml-0.5">
              <button
                type="button"
                onClick={() => {
                  setPalmRejection((v) => !v);
                  toast.info(
                    !palmRejection
                      ? "Palm Rejection ON: Only Apple Pencil / S-Pen draws. Hand touches will not draw."
                      : "Palm Rejection OFF: Finger touch drawing enabled.",
                  );
                }}
                className={`shrink-0 flex items-center gap-1 h-8 px-2 rounded-full text-[11px] font-medium transition-colors ${
                  palmRejection
                    ? "bg-[var(--mark-earned-bg)] text-[var(--mark-earned-fg)] border border-[var(--mark-earned-border)]"
                    : "text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)]"
                }`}
                title={
                  palmRejection
                    ? "Palm Rejection Active: Only Apple Pencil / S-Pen will write. Hand resting on screen is ignored."
                    : "Palm Rejection Inactive: Finger touches also write."
                }
              >
                {palmRejection ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                    <span className="inline font-mono text-[10px] whitespace-nowrap">Stylus Protected</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                    <span className="inline font-mono text-[10px] whitespace-nowrap">Touch Drawing</span>
                  </>
                )}
              </button>
            </div>

            {/* Undo / Redo / Clear */}
            <div className="shrink-0 flex items-center gap-0.5 border-l border-[var(--border-hairline)] pl-1 ml-0.5">
              <button
                type="button"
                onClick={() => setUndoTrigger((t) => t + 1)}
                className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
                title="Undo (Ctrl+Z)"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
              <button
                type="button"
                onClick={() => setRedoTrigger((t) => t + 1)}
                className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
                title="Redo (Ctrl+Y)"
              >
                <RotateCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Clear handwritten ink on this page?")) {
                    setClearTrigger((t) => t + 1);
                  }
                }}
                className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--mark-missed-fg)] hover:bg-[var(--bg-elevated)]"
                title="Clear ink on page"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>

            {/* Optional Scratchpad Drawers (LaTeX & Photo) */}
            <div className="shrink-0 flex items-center gap-0.5 border-l border-[var(--border-hairline)] pl-1 ml-0.5">
              <button
                type="button"
                onClick={() => setDrawerMode((m) => (m === "typed" ? "none" : "typed"))}
                className={`shrink-0 flex items-center gap-1 h-7 px-2 rounded-full text-xs font-medium transition-colors ${
                  drawerMode === "typed"
                    ? "bg-[var(--ink-primary)] text-[var(--bg-surface)]"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
                }`}
                title="Open Typed / LaTeX Scratchpad"
              >
                <Type className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="hidden lg:inline">LaTeX</span>
              </button>

              <button
                type="button"
                onClick={() => setDrawerMode((m) => (m === "photo" ? "none" : "photo"))}
                className={`shrink-0 flex items-center gap-1 h-7 px-2 rounded-full text-xs font-medium transition-colors ${
                  drawerMode === "photo"
                    ? "bg-[var(--ink-primary)] text-[var(--bg-surface)]"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
                }`}
                title="Upload Photo of Physical Paper"
              >
                <Camera className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="hidden lg:inline">Photo</span>
              </button>
            </div>
          </div>
        )}

        {/* Paper 1 MCQ: Floating Tactical Bubble Bar */}
        {paper.paper_type === "mcq" && (
          <div className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center justify-center gap-2 sm:gap-3 p-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] max-w-[calc(100vw-1rem)]">
            <div className="flex items-center gap-1 font-mono font-bold text-xs text-[var(--ink-primary)] px-2">
              <span>Q{activeQuestion.question_number}:</span>
            </div>

            <div className="flex items-center gap-2">
              {["A", "B", "C", "D"].map((opt, idx) => {
                const isSelected = activeResponse?.answer_text === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      saveResponseToBackend(activeQuestion.id, {
                        input_mode: "mcq",
                        answer_text: opt,
                      });
                    }}
                    className={`h-11 w-11 rounded-full border-2 text-base font-bold font-mono transition-all duration-150 flex flex-col items-center justify-center min-h-[44px] min-w-[44px] ${
                      isSelected
                        ? "bg-[var(--ink-primary)] border-[var(--ink-primary)] text-[var(--bg-surface)] scale-105"
                        : "bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--ink-primary)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    <span>{opt}</span>
                    <span className="text-[8px] font-normal opacity-60 leading-none">
                      {idx + 1}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 border-l border-[var(--border-hairline)] pl-2">
              <Button
                type="button"
                variant={activeResponse?.is_flagged ? "subtle" : "outline"}
                size="sm"
                onClick={() => {
                  saveResponseToBackend(activeQuestion.id, {
                    is_flagged: !activeResponse?.is_flagged,
                  });
                }}
                className="h-9 px-2 text-xs"
                title="Flag question (F)"
              >
                <Bookmark
                  className={`h-3.5 w-3.5 ${
                    activeResponse?.is_flagged ? "text-[#D97706] fill-[#D97706]" : ""
                  }`}
                  strokeWidth={1.5}
                />
              </Button>

              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => {
                  setActiveQuestionIndex((i) => Math.min(questions.length - 1, i + 1));
                }}
                className="h-9 px-3 text-xs gap-1"
              >
                <span>Next</span>
                <CornerDownLeft className="h-3 w-3 opacity-70" strokeWidth={1.5} />
              </Button>
            </div>
          </div>
        )}

        {/* Slide-over Drawer for Typed LaTeX or Photo capture */}
        {drawerMode !== "none" && (
          <aside className="absolute top-0 right-0 bottom-0 w-full sm:w-[460px] max-h-full min-h-0 z-40 border-l border-[var(--border-strong)] bg-[var(--bg-surface)] flex flex-col pb-[env(safe-area-inset-bottom,0px)] animate-in slide-in-from-right duration-150">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
              <div className="flex items-center gap-2">
                {drawerMode === "typed" ? (
                  <Type className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                ) : (
                  <Camera className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                )}
                <span className="font-semibold text-xs text-[var(--ink-primary)]">
                  {drawerMode === "typed"
                    ? `Typed / LaTeX Working • Q${activeQuestion.question_number}`
                    : `Physical Paper Photos • Q${activeQuestion.question_number}`}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setDrawerMode("none")}
                className="h-7 w-7 rounded-md flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="flex-1 overflow-hidden">
              {drawerMode === "typed" ? (
                <TypedLatexEditor
                  key={`typed-${activeQuestion.id}`}
                  initialText={activeResponse?.answer_text || ""}
                  onChangeText={(text) => {
                    pendingTypedDraftRef.current = { questionId: activeQuestion.id, text };
                  }}
                  onSaved={(text) => {
                    if (pendingTypedDraftRef.current?.questionId === activeQuestion.id) {
                      pendingTypedDraftRef.current = null;
                    }
                    void saveResponseToBackend(activeQuestion.id, {
                      input_mode: "typed",
                      answer_text: text,
                    });
                  }}
                />
              ) : (
                <PhotoAnswerUploader
                  key={`photo-${activeQuestion.id}`}
                  attemptId={attemptId}
                  questionId={activeQuestion.id}
                  initialObjectKeys={activeResponse?.answer_object_keys}
                  onSaved={(keys) => {
                    saveResponseToBackend(activeQuestion.id, {
                      input_mode: "photo",
                      answer_object_keys: keys,
                    });
                  }}
                />
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Socratic Hint Drawer */}
      <SocraticHintDrawer
        open={hintDrawerOpen}
        onOpenChange={setHintDrawerOpen}
        attemptId={attemptId}
        questionId={activeQuestion.id}
        questionNumber={activeQuestion.question_number}
        currentWorking={activeResponse?.answer_text || ""}
        hintsUsedCount={activeResponse?.hints_used || 0}
        onHintReceived={(_hint, count) => {
          setResponses((prev) => {
            const map = new Map(prev);
            const curr = map.get(activeQuestion.id);
            if (curr) {
              map.set(activeQuestion.id, { ...curr, hints_used: count });
            }
            return map;
          });
        }}
      />

      {/* Submit Confirmation Dialog */}
      <Dialog open={submitDialogOpen} onOpenChange={setSubmitDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Submit Past Paper for AI Grading?</DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-secondary)]">
              Review your attempt progress before submitting. Once submitted, answers are locked for marking.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-3 gap-2 py-3 text-center">
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
              <div className="text-lg font-bold font-mono text-[#059669]">{answeredCount}</div>
              <div className="text-[10px] text-[var(--ink-secondary)] mt-0.5">Answered</div>
            </div>

            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
              <div className="text-lg font-bold font-mono text-[#D97706]">{flaggedCount}</div>
              <div className="text-[10px] text-[var(--ink-secondary)] mt-0.5">Flagged</div>
            </div>

            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
              <div className="text-lg font-bold font-mono text-[var(--ink-primary)]">
                {questions.length - answeredCount}
              </div>
              <div className="text-[10px] text-[var(--ink-secondary)] mt-0.5">Unanswered</div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSubmitDialogOpen(false)}
              disabled={isSubmitting}
            >
              Back to Exam
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={handleConfirmSubmit}
              disabled={isSubmitting}
              className="gap-1.5"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  Confirm & Grade
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
