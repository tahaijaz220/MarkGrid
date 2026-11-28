import { useEffect, useRef, useState } from "react";

function isReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Hero3DExamStack() {
  const stageRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => isReducedMotion());

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const stage = stageRef.current;
    const stack = stackRef.current;
    if (!stage || !stack) return;

    let rafId = 0;
    let targetRx = 4;
    let targetRy = -6;
    let currentRx = 4;
    let currentRy = -6;
    let targetScrollLift = 0;
    let currentScrollLift = 0;

    const applyTransform = () => {
      currentRx += (targetRx - currentRx) * 0.12;
      currentRy += (targetRy - currentRy) * 0.12;
      currentScrollLift += (targetScrollLift - currentScrollLift) * 0.12;

      stack.style.transform = `rotateX(${currentRx.toFixed(2)}deg) rotateY(${currentRy.toFixed(2)}deg) translateY(${currentScrollLift.toFixed(1)}px)`;

      if (
        Math.abs(targetRx - currentRx) > 0.03 ||
        Math.abs(targetRy - currentRy) > 0.03 ||
        Math.abs(targetScrollLift - currentScrollLift) > 0.1
      ) {
        rafId = window.requestAnimationFrame(applyTransform);
      } else {
        rafId = 0;
      }
    };

    const scheduleTick = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(applyTransform);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const rect = stage.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;

      targetRy = Math.max(-1, Math.min(1, nx)) * 9 - 2;
      targetRx = Math.max(-1, Math.min(1, -ny)) * 7 + 3;
      scheduleTick();
    };

    const handlePointerLeave = () => {
      targetRx = 4;
      targetRy = -6;
      scheduleTick();
    };

    const handleScroll = () => {
      const y = Math.min(window.scrollY || 0, 500);
      targetScrollLift = -(y / 500) * 14;
      targetRx = 4 + (y / 500) * 4;
      scheduleTick();
    };

    stage.addEventListener("pointermove", handlePointerMove, { passive: true });
    stage.addEventListener("pointerleave", handlePointerLeave);
    window.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      stage.removeEventListener("pointermove", handlePointerMove);
      stage.removeEventListener("pointerleave", handlePointerLeave);
      window.removeEventListener("scroll", handleScroll);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [reducedMotion]);

  return (
    <div
      ref={stageRef}
      className="landing-stage-3d relative mx-auto w-full max-w-[540px] py-6 sm:py-8"
      data-testid="hero-3d-stage"
    >
      {/* Architectural corner registration marks */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 border border-dashed border-[var(--border-hairline)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-1.5 -left-1.5 h-3 w-3 border-t-2 border-l-2 border-[var(--border-strong)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-1.5 -bottom-1.5 h-3 w-3 border-r-2 border-b-2 border-[var(--border-strong)]"
      />

      <div
        ref={stackRef}
        className="landing-preserve-3d relative mx-auto w-[92%] sm:w-[90%]"
        style={
          reducedMotion
            ? undefined
            : { transform: "rotateX(4deg) rotateY(-6deg)" }
        }
      >
        {/* LAYER 0: Physical Exam Script Sheet */}
        <div
          className="landing-layer-3d landing-ruled-sheet relative border border-[var(--border-strong)] p-5 sm:p-6"
          style={reducedMotion ? undefined : { transform: "translateZ(0px)" }}
        >
          {/* Paper Header Strip */}
          <div className="mb-4 flex items-center justify-between border-b border-[var(--border-strong)] pb-3">
            <div>
              <p className="tabular-mono text-[11px] font-semibold tracking-tight text-[var(--ink-primary)]">
                CAMBRIDGE INTERNATIONAL A-LEVEL
              </p>
              <p className="tabular-mono text-[10px] text-[var(--ink-muted)]">
                9709/32/M/J/25 — Pure Mathematics 3
              </p>
            </div>
            <div className="border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-1 text-right">
              <span className="tabular-mono block text-[10px] text-[var(--ink-muted)]">
                CANDIDATE SCRIPT
              </span>
              <span className="tabular-mono text-xs font-semibold text-[var(--ink-primary)]">
                Q4 (b) [4 marks]
              </span>
            </div>
          </div>

          {/* Question Prompt */}
          <p className="mb-3 text-xs leading-relaxed text-[var(--ink-secondary)]">
            Solve the differential equation{" "}
            <span className="tabular-mono font-medium text-[var(--ink-primary)]">
              dy/dx = y² cos x
            </span>
            , given that y = 1 when x = π/6.
          </p>

          {/* Ruled Working Lines */}
          <div className="space-y-2.5 border-l-2 border-[var(--mark-missed-border)] pl-3.5 pt-1 pb-6">
            <div className="flex items-center justify-between">
              <code className="tabular-mono text-xs text-[var(--ink-primary)]">
                ∫ y⁻² dy = ∫ cos x dx
              </code>
              <span className="tabular-mono text-[10px] font-semibold text-[var(--mark-earned-fg)]">
                [M1]
              </span>
            </div>
            <div className="flex items-center justify-between">
              <code className="tabular-mono text-xs text-[var(--ink-primary)]">
                −y⁻¹ = sin x
              </code>
              <span className="tabular-mono text-[10px] font-semibold text-[var(--mark-missed-fg)]">
                [A0]
              </span>
            </div>
            <div className="flex items-center justify-between">
              <code className="tabular-mono text-xs text-[var(--ink-secondary)]">
                y = −1 / sin x
              </code>
              <span className="tabular-mono text-[10px] text-[var(--ink-muted)]">
                omitted +c
              </span>
            </div>
          </div>
        </div>

        {/* LAYER 1: Architectural Drafting Ruler */}
        <div
          aria-hidden="true"
          className="landing-layer-3d mt-2 flex items-center justify-between border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/95 px-3 py-1.5 backdrop-blur-xs"
          style={reducedMotion ? undefined : { transform: "translateZ(26px)" }}
        >
          <span className="tabular-mono text-[10px] text-[var(--ink-muted)]">
            SCALE 1:1
          </span>
          <div className="flex items-end gap-3">
            {[0, 10, 20, 30, 40, 50].map((tick) => (
              <div key={tick} className="flex flex-col items-center">
                <span className="h-2 w-px bg-[var(--border-strong)]" />
                <span className="tabular-mono text-[9px] text-[var(--ink-muted)]">
                  {tick}
                </span>
              </div>
            ))}
          </div>
          <span className="tabular-mono text-[10px] font-medium text-[var(--ink-secondary)]">
            75 MAX
          </span>
        </div>

        {/* LAYER 2: Examiner Mark-Scheme Overlay */}
        <div
          className="landing-layer-3d relative -mt-8 ml-auto w-[86%] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 sm:w-[80%]"
          style={reducedMotion ? undefined : { transform: "translateZ(52px)" }}
        >
          <div className="mb-2 flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
            <span className="tabular-mono text-[11px] font-semibold text-[var(--ink-primary)]">
              EXAMINER MARK SCHEME
            </span>
            <span className="tabular-mono rounded-sm border border-[var(--mark-partial-border)] bg-[var(--mark-partial-bg)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--mark-partial-fg)]">
              3 / 4
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-2">
                <span className="tabular-mono rounded-xs border border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] px-1.5 py-0.5 font-semibold text-[var(--mark-earned-fg)]">
                  M1
                </span>
                <span className="text-[var(--ink-secondary)]">
                  Separate variables & integrate
                </span>
              </div>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M3 8.5L6.5 12L13 4.5"
                  stroke="var(--mark-earned-fg)"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <div className="flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-2">
                <span className="tabular-mono rounded-xs border border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] px-1.5 py-0.5 font-semibold text-[var(--mark-missed-fg)]">
                  A0
                </span>
                <span className="text-[var(--ink-primary)] font-medium">
                  Constant of integration +c missing
                </span>
              </div>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M4 4L12 12M12 4L4 12"
                  stroke="var(--mark-missed-fg)"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>
        </div>

        {/* LAYER 3: Mistake Vault Recovery Card */}
        <div
          className="landing-layer-3d relative -mt-3 mr-auto w-[76%] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 sm:w-[70%]"
          style={reducedMotion ? undefined : { transform: "translateZ(76px)" }}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="tabular-mono block text-[10px] font-semibold text-[var(--mark-warn-fg)]">
                MISTAKE VAULT QUEUE
              </span>
              <span className="text-xs font-medium text-[var(--ink-primary)]">
                Separable ODE boundary constant
              </span>
            </div>
            <span className="tabular-mono shrink-0 border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)]">
              DUE IN 2D
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
