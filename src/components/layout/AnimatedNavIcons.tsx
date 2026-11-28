import { cn } from "@/lib/utils.ts";
import "@/styles/nav-icons.css";

export interface AnimatedIconProps {
  className?: string;
}

/**
 * Multi-part SVG icons with grounded outer frames and internal path animations
 * triggered by `.group/nav:hover` or `.group/mnav:hover`.
 */

export function AnimatedDashboardIcon({ className }: AnimatedIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("nav-anim-icon", className)}
    >
      <rect width="7" height="9" x="3" y="3" rx="1" className="nav-tile nav-tile-1" />
      <rect width="7" height="5" x="14" y="3" rx="1" className="nav-tile nav-tile-2" />
      <rect width="7" height="9" x="14" y="12" rx="1" className="nav-tile nav-tile-3" />
      <rect width="7" height="5" x="3" y="16" rx="1" className="nav-tile nav-tile-4" />
    </svg>
  );
}

export function AnimatedPapersIcon({ className }: AnimatedIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("nav-anim-icon", className)}
    >
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="M10 9H8" pathLength={1} className="nav-doc-line nav-doc-line-1" />
      <path d="M16 13H8" pathLength={1} className="nav-doc-line nav-doc-line-2" />
      <path d="M16 17H8" pathLength={1} className="nav-doc-line nav-doc-line-3" />
    </svg>
  );
}

export function AnimatedSolveIcon({ className }: AnimatedIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("nav-anim-icon", className)}
    >
      <g className="nav-pen-group">
        <path d="M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414z" />
        <path d="m18 13-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18" />
        <path d="m2.3 2.3 7.286 7.286" />
        <circle cx="11" cy="11" r="2" />
      </g>
    </svg>
  );
}

export function AnimatedVaultIcon({ className }: AnimatedIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("nav-anim-icon", className)}
    >
      <rect width="20" height="5" x="2" y="3" rx="1" className="nav-archive-lid" />
      <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" />
      <path d="M10 12h4" className="nav-archive-slot" />
    </svg>
  );
}

export function AnimatedRedemptionIcon({ className }: AnimatedIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("nav-anim-icon nav-rotate-ccw", className)}
    >
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

export function AnimatedAnalyticsIcon({ className }: AnimatedIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("nav-anim-icon", className)}
    >
      <path d="M3 3v16a2 2 0 0 0 2 2h16" />
      <path d="M18 17V9" className="nav-bar nav-bar-3" />
      <path d="M13 17V5" className="nav-bar nav-bar-2" />
      <path d="M8 17v-3" className="nav-bar nav-bar-1" />
    </svg>
  );
}

export function AnimatedSettingsIcon({ className }: AnimatedIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("nav-anim-icon nav-gear-spin", className)}
    >
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
