import { useEffect, useRef, useState, useCallback, type ReactNode } from "react";

function prefersStaticPointer(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
  return reducedMotion || coarsePointer;
}

export function CursorField() {
  const layerRef = useRef<HTMLDivElement>(null);
  const [disabled, setDisabled] = useState<boolean>(() => prefersStaticPointer());

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const pointerQuery = window.matchMedia("(pointer: coarse)");

    const updateMode = () => {
      setDisabled(motionQuery.matches || pointerQuery.matches);
    };

    updateMode();
    motionQuery.addEventListener("change", updateMode);
    pointerQuery.addEventListener("change", updateMode);

    return () => {
      motionQuery.removeEventListener("change", updateMode);
      pointerQuery.removeEventListener("change", updateMode);
    };
  }, []);

  useEffect(() => {
    if (disabled) return;
    const layer = layerRef.current;
    if (!layer) return;

    let rafId = 0;
    let active = false;
    let targetX = -999;
    let targetY = -999;
    let currentX = -999;
    let currentY = -999;

    const tick = () => {
      if (!active) return;
      currentX += (targetX - currentX) * 0.16;
      currentY += (targetY - currentY) * 0.16;

      layer.style.setProperty("--cursor-x", `${currentX.toFixed(1)}px`);
      layer.style.setProperty("--cursor-y", `${currentY.toFixed(1)}px`);

      if (Math.abs(targetX - currentX) > 0.25 || Math.abs(targetY - currentY) > 0.25) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      targetX = e.clientX;
      targetY = e.clientY;
      if (!active) {
        active = true;
        currentX = targetX;
        currentY = targetY;
        layer.style.setProperty("--cursor-opacity", "1");
      }
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handlePointerLeave = () => {
      active = false;
      layer.style.setProperty("--cursor-opacity", "0");
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", handlePointerLeave);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      document.documentElement.removeEventListener("pointerleave", handlePointerLeave);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [disabled]);

  if (disabled) return null;

  return (
    <div
      ref={layerRef}
      className="landing-cursor-layer"
      aria-hidden="true"
      data-testid="cursor-field"
    >
      <div className="landing-cursor-glow" />
      <svg
        className="landing-cursor-reticle text-[var(--ink-muted)]"
        viewBox="0 0 28 28"
        fill="none"
      >
        <circle cx="14" cy="14" r="9.5" stroke="currentColor" strokeOpacity="0.32" strokeWidth="1" />
        <path d="M14 1.5V6.5M14 21.5V26.5M1.5 14H6.5M21.5 14H26.5" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1" />
        <circle cx="14" cy="14" r="1.5" fill="var(--mark-partial-accent)" fillOpacity="0.65" />
      </svg>
    </div>
  );
}

interface MagneticCTAProps {
  children: ReactNode;
  strength?: number;
  className?: string;
}

export function MagneticCTA({ children, strength = 7, className = "" }: MagneticCTAProps) {
  const wrapRef = useRef<HTMLDivElement>(null);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === "touch" || prefersStaticPointer()) return;
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const relX = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
      const relY = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);

      const clampedX = Math.max(-1, Math.min(1, relX)) * strength;
      const clampedY = Math.max(-1, Math.min(1, relY)) * strength;

      el.style.setProperty("--mag-x", `${clampedX.toFixed(2)}px`);
      el.style.setProperty("--mag-y", `${clampedY.toFixed(2)}px`);
    },
    [strength],
  );

  const handlePointerLeave = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    el.style.setProperty("--mag-x", "0px");
    el.style.setProperty("--mag-y", "0px");
  }, []);

  return (
    <div
      ref={wrapRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`landing-magnetic ${className}`}
    >
      {children}
    </div>
  );
}
