import { cn } from "@/lib/utils.ts";

function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded bg-[var(--bg-elevated)] border border-[var(--border-hairline)]/50",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
