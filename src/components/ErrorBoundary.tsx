import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public override state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ error, errorInfo });
    console.error("ErrorBoundary caught:", error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    this.props.onReset?.();
  };

  private handleReload = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  public override render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[300px] w-full flex-col items-center justify-center p-6 text-center">
          <div className="w-full max-w-md rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-left">
            <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400">
              <AlertCircle className="h-5 w-5 flex-shrink-0" strokeWidth={1.5} />
              <h2 className="text-sm font-semibold tracking-tight text-[var(--ink-primary)]">
                {this.props.fallbackTitle ?? "Something went wrong in this view"}
              </h2>
            </div>

            <p className="mt-2 text-xs text-[var(--ink-secondary)]">
              {this.state.error?.message || "An unexpected application error occurred."}
            </p>

            {import.meta.env.DEV && this.state.error?.stack && (
              <details className="mt-3 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2 text-[11px] text-[var(--ink-muted)]">
                <summary className="cursor-pointer font-medium text-[var(--ink-secondary)] select-none">
                  Technical Stack Details
                </summary>
                <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[10px]">
                  {this.state.error.stack}
                </pre>
              </details>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={this.handleReload}
              >
                Reload Window
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={this.handleReset}
                className="gap-1.5"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                Try Again
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
