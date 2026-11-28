import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Layers,
  Play,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { apiClient } from "@/lib/apiClient.ts";
import { toast } from "sonner";
import { Button } from "@/components/ui/button.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import {
  RedemptionPracticeView,
  type RedemptionPracticeItemDto,
} from "@/components/redemption/RedemptionPracticeView.tsx";

interface RedemptionQueueListDto {
  items: RedemptionPracticeItemDto[];
  summary: {
    dueCount: number;
    activeCount: number;
    masteredCount: number;
  };
}

type QueueFilter = "due" | "active" | "mastered";

function boxLabel(boxLevel: number, mastered: boolean): string {
  if (mastered || boxLevel >= 4) return "Box 4 · Mastered";
  if (boxLevel === 3) return "Box 3 · 12d";
  if (boxLevel === 2) return "Box 2 · 5d";
  return "Box 1 · 2d";
}

function formatDueDate(iso: string, isDue: boolean, mastered: boolean): string {
  if (mastered) return "Mastered";
  if (isDue) return "Due Now";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return `Due ${d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}`;
}

export function RedemptionPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<QueueFilter>("active");
  const [activePracticeItem, setActivePracticeItem] =
    useState<RedemptionPracticeItemDto | null>(null);

  const queueQuery = useQuery({
    queryKey: ["redemption-queue"],
    queryFn: () => apiClient.get<RedemptionQueueListDto>("/api/redemption"),
  });

  const data = queueQuery.data;
  const filteredItems = useMemo(() => {
    const items = data?.items ?? [];
    if (filter === "due") return items.filter((i) => i.isDue && !i.mastered);
    if (filter === "mastered") return items.filter((i) => i.mastered);
    return items.filter((i) => !i.mastered);
  }, [data?.items, filter]);

  const handleRemoveItem = async (itemId: string) => {
    try {
      await apiClient.delete(`/api/redemption/${itemId}`);
      toast.success("Removed from Redemption Queue");
      await queryClient.invalidateQueries({ queryKey: ["redemption-queue"] });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to remove item");
    }
  };

  if (activePracticeItem) {
    return (
      <RedemptionPracticeView
        item={activePracticeItem}
        onBack={() => {
          setActivePracticeItem(null);
          void queryClient.invalidateQueries({ queryKey: ["redemption-queue"] });
        }}
        onCompleted={() => {
          void queryClient.invalidateQueries({ queryKey: ["redemption-queue"] });
        }}
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
            Leitner Spaced Repetition
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">
            Redemption Queue
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Sub-70% and manually flagged questions served completely blank. Score 85%+ to advance boxes (2d &rarr; 5d &rarr; 12d &rarr; Mastered).
          </p>
        </div>

        <Button asChild variant="outline" className="min-h-[44px] self-start sm:self-auto">
          <Link to="/papers">Browse Past Papers</Link>
        </Button>
      </div>

      {/* Summary Strip */}
      {data ? (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
              <span>Due Now</span>
              <Clock className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
              {data.summary.dueCount}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
              <span>Active Queue</span>
              <Layers className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
              {data.summary.activeCount}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
              <span>Mastered</span>
              <CheckCircle2
                className="h-4 w-4 text-[var(--mark-earned-fg)]"
                strokeWidth={1.5}
              />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
              {data.summary.masteredCount}
            </div>
          </div>
        </div>
      ) : null}

      {/* Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter redemption queue"
        className="flex flex-wrap gap-2 border-b border-[var(--border-hairline)] pb-3"
      >
        {(
          [
            { id: "active", label: `All Active (${data?.summary.activeCount ?? 0})` },
            { id: "due", label: `Due Now (${data?.summary.dueCount ?? 0})` },
            { id: "mastered", label: `Mastered (${data?.summary.masteredCount ?? 0})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={filter === tab.id}
            onClick={() => setFilter(tab.id)}
            className={`min-h-[44px] rounded-md border px-3.5 text-sm font-medium transition-colors ${
              filter === tab.id
                ? "border-[var(--ink-primary)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Queue List */}
      {queueQuery.isLoading ? (
        <div className="space-y-3" aria-label="Loading redemption queue">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : queueQuery.isError ? (
        <div className="rounded-lg border border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] p-6 text-sm text-[var(--mark-missed-fg)]">
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4" strokeWidth={1.5} />
            Unable to load Redemption Queue.
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => queueQuery.refetch()}
            className="mt-3 min-h-[44px]"
          >
            Retry
          </Button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
          <RotateCcw
            className="mx-auto h-7 w-7 text-[var(--ink-muted)]"
            strokeWidth={1.5}
          />
          <h2 className="mt-3 text-base font-medium text-[var(--ink-primary)]">
            {filter === "mastered"
              ? "No mastered questions yet"
              : filter === "due"
                ? "Nothing due right now"
                : "Redemption Queue is empty"}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-[var(--ink-secondary)]">
            Questions scoring below 70% during grading are auto-clipped here, or you can queue any question manually from Paper Review or Mistake Vault.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-3 p-4 transition-colors hover:bg-[var(--bg-elevated)] sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-[var(--ink-primary)]">
                    {item.paperCode} &middot; Q{item.questionNumber}
                  </span>
                  <Badge variant="outline" className="text-[11px] font-normal">
                    {item.topicTag}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={`font-mono text-[11px] tabular-nums ${
                      item.mastered
                        ? "border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] text-[var(--mark-earned-fg)]"
                        : item.isDue
                          ? "border-[var(--mark-warn-border)] bg-[var(--mark-warn-bg)] text-[var(--mark-warn-fg)]"
                          : ""
                    }`}
                  >
                    {boxLabel(item.boxLevel, item.mastered)}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                  <span>{item.subjectCode}</span>
                  <span>{item.maxMarks} marks</span>
                  <span>{formatDueDate(item.nextReviewAt, item.isDue, item.mastered)}</span>
                  {item.lastScorePct !== null ? (
                    <span>Last score: {item.lastScorePct}%</span>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  onClick={() => setActivePracticeItem(item)}
                  className="min-h-[44px] gap-1.5"
                >
                  <Play className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>{item.mastered ? "Practice Again" : "Practice Blank"}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleRemoveItem(item.id)}
                  aria-label={`Remove ${item.paperCode} Q${item.questionNumber} from queue`}
                  className="min-h-[44px] min-w-[44px] px-3 text-[var(--ink-muted)] hover:text-[var(--mark-missed-fg)]"
                >
                  <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
