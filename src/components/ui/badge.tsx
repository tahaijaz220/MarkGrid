import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils.ts";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium transition-colors tabular-mono leading-none",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]",
        secondary:
          "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)]",
        outline:
          "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)]",
        earned:
          "border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] text-[var(--mark-earned-fg)] font-semibold",
        partial:
          "border-[var(--mark-partial-border)] bg-[var(--mark-partial-bg)] text-[var(--mark-partial-fg)] font-semibold",
        missed:
          "border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] text-[var(--mark-missed-fg)] font-semibold",
        warn:
          "border-[var(--mark-warn-border)] bg-[var(--mark-warn-bg)] text-[var(--mark-warn-fg)] font-semibold",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
