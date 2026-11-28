import { Link } from "react-router";
import { FileQuestion, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";

export function NotFoundPage() {
  return (
    <div className="flex min-h-[400px] flex-col items-center justify-center p-6 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
        <FileQuestion className="h-6 w-6 text-[var(--ink-muted)]" strokeWidth={1.5} />
      </div>
      <h2 className="mt-4 text-sm font-semibold text-[var(--ink-primary)]">
        Page Not Found
      </h2>
      <p className="mt-1 text-xs text-[var(--ink-secondary)] max-w-xs">
        The requested URL was not found in the MarkGrid workspace.
      </p>
      <div className="mt-5">
        <Link to="/">
          <Button variant="outline" size="sm" className="gap-1.5">
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            Back to Dashboard
          </Button>
        </Link>
      </div>
    </div>
  );
}
