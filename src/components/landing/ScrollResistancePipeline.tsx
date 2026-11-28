import { useEffect, useRef, useState, useCallback } from "react";

export interface PipelineStage {
  id: string;
  indexLabel: string;
  title: string;
  paperCode: string;
  summary: string;
  scoreLabel: string;
  markCode: string;
  markTone: "partial" | "earned" | "missed";
}

export const PIPELINE_STAGES: PipelineStage[] = [
  {
    id: "solve",
    indexLabel: "01",
    title: "Solve authentic papers",
    paperCode: "9709/32/M/J/25",
    summary:
      "Write directly on ruled exam sheets or typed LaTeX with Cambridge mark allocations and timed paper pressure.",
    scoreLabel: "18:40 elapsed",
    markCode: "Q4 [4]",
    markTone: "partial",
  },
  {
    id: "grade",
    indexLabel: "02",
    title: "Line-by-line mark scheme check",
    paperCode: "MS 9709/32",
    summary:
      "Every step is checked against official M1, A1, and B1 mark-scheme criteria with red-pen ink annotations.",
    scoreLabel: "3 / 4 marks",
    markCode: "M1 A1 M1 A0",
    markTone: "missed",
  },
  {
    id: "recover",
    indexLabel: "03",
    title: "Targeted mistake recovery",
    paperCode: "VAULT SM-2",
    summary:
      "Dropped marks enter your Mistake Vault with the exact gap tag and resurface at spaced intervals until mastered.",
    scoreLabel: "4 / 4 redeemed",
    markCode: "MASTERED",
    markTone: "earned",
  },
];

/**
 * Applies a damped resistance & magnetic detent curve across [0, 1].
 * Near each stage center (0.16, 0.50, 0.84), slope flattens so the user
 * feels tangible weight before snapping smoothly to the next stage.
 */
export function computeScrollResistanceProgress(rawProgress: number): number {
  const t = Math.max(0, Math.min(1, rawProgress));
  const detents = [0.16, 0.5, 0.84];
  let adjusted = t;

  for (const center of detents) {
    const dist = t - center;
    const radius = 0.14;
    if (Math.abs(dist) < radius) {
      const normalized = dist / radius;
      // Cubic flattening inside the detent zone
      const damped = normalized * normalized * normalized * radius;
      adjusted = center + damped * 0.55 + dist * 0.45;
      break;
    }
  }

  return Math.max(0, Math.min(1, adjusted));
}

export function stageFromProgress(progress: number): number {
  if (progress < 0.34) return 0;
  if (progress < 0.67) return 1;
  return 2;
}

export function ScrollResistancePipeline() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeStage, setActiveStage] = useState<number>(0);
  const [resistedProgress, setResistedProgress] = useState<number>(0.16);

  const handleScroll = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;

    const rect = track.getBoundingClientRect();
    const scrollableDistance = track.offsetHeight - window.innerHeight;
    if (scrollableDistance <= 0) return;

    const raw = Math.max(0, Math.min(1, -rect.top / scrollableDistance));
    const resisted = computeScrollResistanceProgress(raw);

    setResistedProgress(resisted);
    setActiveStage(stageFromProgress(resisted));
  }, []);

  useEffect(() => {
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [handleScroll]);

  const jumpToStage = (stageIndex: number) => {
    const detentTargets = [0.16, 0.5, 0.84];
    const targetProgress = detentTargets[stageIndex] ?? 0.16;
    setActiveStage(stageIndex);
    setResistedProgress(targetProgress);

    const track = trackRef.current;
    if (!track || typeof window === "undefined") return;
    const scrollableDistance = track.offsetHeight - window.innerHeight;
    if (scrollableDistance > 0 && typeof window.scrollTo === "function") {
      const top = track.offsetTop + scrollableDistance * targetProgress;
      window.scrollTo({ top, behavior: "smooth" });
    }
  };

  const current: PipelineStage = PIPELINE_STAGES[activeStage] ?? {
    id: "solve",
    indexLabel: "01",
    title: "Solve authentic papers",
    paperCode: "9709/32/M/J/25",
    summary:
      "Write directly on ruled exam sheets or typed LaTeX with Cambridge mark allocations and timed paper pressure.",
    scoreLabel: "18:40 elapsed",
    markCode: "Q4 [4]",
    markTone: "partial",
  };
  const inkRevealRatio = Math.max(0, Math.min(1, (resistedProgress - 0.28) / 0.36));
  const tickDashOffset = 32 * (1 - inkRevealRatio);
  const crossDashOffset = 28 * (1 - Math.max(0, (resistedProgress - 0.36) / 0.32));

  return (
    <section
      id="workflow"
      ref={trackRef}
      data-testid="scroll-resistance-pipeline"
      data-active-stage={activeStage}
      data-resistance-progress={resistedProgress.toFixed(2)}
      className="relative border-t border-[var(--border-hairline)] lg:min-h-[220vh]"
      aria-label="Exam solving and grading workflow"
    >
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:sticky lg:top-16 lg:py-20">
        <div className="mb-8 flex flex-col justify-between gap-4 border-b border-[var(--border-hairline)] pb-6 md:flex-row md:items-end">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-[var(--ink-primary)] sm:text-3xl">
              From blank script to full recovery
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--ink-secondary)]">
              Scroll through the three examination stages or select a chapter directly.
            </p>
          </div>

          <div
            className="tabular-mono flex items-center gap-3 border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
            aria-live="polite"
          >
            <span className="text-[var(--ink-muted)]">STAGE</span>
            <span className="font-semibold text-[var(--ink-primary)]">
              {current.indexLabel} / 03
            </span>
            <span className="h-3 w-px bg-[var(--border-hairline)]" aria-hidden="true" />
            <span className="text-[var(--ink-secondary)]">{current.paperCode}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left: Clickable Chapter Detent Rail */}
          <div className="space-y-2 lg:col-span-5" role="tablist" aria-label="Workflow stages">
            {PIPELINE_STAGES.map((stage, idx) => {
              const isSelected = idx === activeStage;
              return (
                <button
                  key={stage.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => jumpToStage(idx)}
                  className={`w-full border text-left transition-colors duration-150 p-4 focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] ${
                    isSelected
                      ? "border-[var(--border-strong)] bg-[var(--bg-surface)]"
                      : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-surface)]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="tabular-mono text-xs font-semibold text-[var(--ink-muted)]">
                      {stage.indexLabel}
                    </span>
                    <span
                      className={`tabular-mono border px-1.5 py-0.5 text-[10px] font-medium ${
                        stage.markTone === "earned"
                          ? "border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] text-[var(--mark-earned-fg)]"
                          : stage.markTone === "missed"
                            ? "border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] text-[var(--mark-missed-fg)]"
                            : "border-[var(--mark-partial-border)] bg-[var(--mark-partial-bg)] text-[var(--mark-partial-fg)]"
                      }`}
                    >
                      {stage.markCode}
                    </span>
                  </div>
                  <h3 className="mt-2 text-base font-semibold tracking-tight text-[var(--ink-primary)]">
                    {stage.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {stage.summary}
                  </p>
                </button>
              );
            })}

            {/* Resistance Progress Rail */}
            <div className="pt-2">
              <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
                <span className="tabular-mono">DETENT PROGRESS</span>
                <span className="tabular-mono">{Math.round(resistedProgress * 100)}%</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                <div
                  className="h-full bg-[var(--ink-primary)] transition-[width] duration-150"
                  style={{ width: `${Math.round(resistedProgress * 100)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Right: Live Stage Inspector with SVG Examiner Ink & 3D Depth */}
          <div className="landing-stage-3d lg:col-span-7">
            <div
              className="landing-preserve-3d border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 sm:p-7"
              style={{
                transform: `rotateX(${(2 - activeStage * 1.2).toFixed(1)}deg) rotateY(${(-2 + activeStage * 2).toFixed(1)}deg)`,
              }}
            >
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-4">
                <div>
                  <span className="tabular-mono text-xs font-semibold text-[var(--ink-primary)]">
                    {current.paperCode}
                  </span>
                  <span className="ml-3 text-xs text-[var(--ink-muted)]">
                    {current.title}
                  </span>
                </div>
                <span
                  data-testid="pipeline-live-score"
                  className="tabular-mono border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-primary)]"
                >
                  {current.scoreLabel}
                </span>
              </div>

              {/* Ruled Script Canvas */}
              <div className="landing-ruled-sheet border border-[var(--border-hairline)] p-4 sm:p-5">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <code className="tabular-mono text-xs text-[var(--ink-primary)] sm:text-sm">
                      1. ∫ y⁻² dy = ∫ cos x dx
                    </code>
                    <div className="flex items-center gap-2">
                      <span className="tabular-mono text-[11px] font-semibold text-[var(--mark-earned-fg)]">
                        [M1]
                      </span>
                      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                        <path
                          d="M3 10.5L7.5 15L17 5"
                          stroke="var(--mark-earned-fg)"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeDasharray="32"
                          strokeDashoffset={activeStage >= 1 ? 0 : tickDashOffset}
                          className="landing-ink-stroke"
                        />
                      </svg>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <code className="tabular-mono text-xs text-[var(--ink-primary)] sm:text-sm">
                      2. −1/y = sin x {activeStage === 2 ? "+ c  ⇒  c = −3/2" : ""}
                    </code>
                    <div className="flex items-center gap-2">
                      {activeStage === 2 ? (
                        <span className="tabular-mono text-[11px] font-semibold text-[var(--mark-earned-fg)]">
                          [A1]
                        </span>
                      ) : (
                        <>
                          <span className="tabular-mono text-[11px] font-semibold text-[var(--mark-missed-fg)]">
                            [A0]
                          </span>
                          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                            <path
                              d="M5 5L15 15M15 5L5 15"
                              stroke="var(--mark-missed-fg)"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeDasharray="28"
                              strokeDashoffset={activeStage === 1 ? 0 : crossDashOffset}
                              className="landing-ink-stroke"
                            />
                          </svg>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Examiner Diagnostic Footer */}
              <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[var(--border-hairline)] pt-4 sm:grid-cols-3">
                <div className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                  <span className="tabular-mono block text-[10px] text-[var(--ink-muted)]">
                    METHOD MARKS
                  </span>
                  <span className="tabular-mono mt-1 block text-sm font-semibold text-[var(--mark-earned-fg)]">
                    M1 M1
                  </span>
                </div>
                <div className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                  <span className="tabular-mono block text-[10px] text-[var(--ink-muted)]">
                    GAP DIAGNOSIS
                  </span>
                  <span className="mt-1 block text-xs font-medium text-[var(--ink-primary)]">
                    {activeStage === 2 ? "Resolved in Vault" : "Omitted +c constant"}
                  </span>
                </div>
                <div className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                  <span className="tabular-mono block text-[10px] text-[var(--ink-muted)]">
                    NEXT REVIEW
                  </span>
                  <span className="tabular-mono mt-1 block text-xs font-medium text-[var(--ink-secondary)]">
                    {activeStage === 2 ? "14 days (SM-2)" : "Queued today"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
