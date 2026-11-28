import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  FileCheck2,
  FileText,
  ListChecks,
  Loader2,
  PenTool,
  Scale,
} from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { apiClient, getApiBaseUrl } from "@/lib/apiClient.ts";
import { PaperResultsHeader } from "@/components/review/PaperResultsHeader.tsx";
import { QuestionReviewCard } from "@/components/review/QuestionReviewCard.tsx";
import type {
  PaperInsightSummaryDto,
  ReviewAppealEntry,
  ReviewAttempt,
  ReviewPaper,
  ReviewQuestion,
  ReviewResponse,
} from "@/components/review/types.ts";

const GradedPdfViewer = lazy(() =>
  import("@/components/review/GradedPdfViewer.tsx").then((m) => ({
    default: m.GradedPdfViewer,
  })),
);

interface AttemptDetailResponse {
  attempt: ReviewAttempt;
  paper: ReviewPaper;
  questions: ReviewQuestion[];
  responses: ReviewResponse[];
}

type ReviewFilter = "all" | "lost_marks" | "pacing_traps" | "flagged" | "appealed";

function resolveSignedUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) {
    return rawUrl;
  }
  const base = getApiBaseUrl();
  return `${base}${rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`}`;
}

export function ReviewPage() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [viewMode, setViewMode] = useState<"pdf" | "cards">("pdf");
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [activeIndex, setActiveIndex] = useState(0);

  // Fallback list view when navigating to /review without an attemptId
  const attemptsListQuery = useQuery({
    queryKey: ["graded-attempts-list"],
    enabled: !attemptId,
    queryFn: async () => {
      const [attRes, papRes] = await Promise.all([
        apiClient.get<{ attempts: ReviewAttempt[] }>("/api/attempts?status=graded"),
        apiClient.get<{ papers: ReviewPaper[] }>("/api/papers"),
      ]);
      return {
        attempts: attRes.attempts ?? [],
        papers: papRes.papers ?? [],
      };
    },
  });

  // Load full attempt details for /review/:attemptId
  const attemptQuery = useQuery({
    queryKey: ["attempt-review", attemptId],
    enabled: Boolean(attemptId),
    queryFn: async () => {
      return apiClient.get<AttemptDetailResponse>(`/api/attempts/${attemptId}`);
    },
  });

  const data = attemptQuery.data;

  // Collect all unique R2 answer image keys across all responses in this attempt
  const allObjectKeys = useMemo(() => {
    if (!data?.responses) return [];
    const set = new Set<string>();
    for (const r of data.responses) {
      for (const k of r.answer_object_keys ?? []) {
        if (k) set.add(k);
      }
    }
    return Array.from(set).sort();
  }, [data?.responses]);

  // Batch presign-read all answer images in a single request (20-min cache)
  const batchImagesQuery = useQuery({
    queryKey: ["review-batch-images", attemptId, allObjectKeys],
    enabled: Boolean(attemptId) && allObjectKeys.length > 0,
    staleTime: 20 * 60 * 1000,
    queryFn: async () => {
      const res = await apiClient.post<{ downloadUrls?: Record<string, string> }>(
        "/api/storage/presign-read",
        { objectKeys: allObjectKeys },
      );
      const rawMap = res.downloadUrls ?? {};
      const resolved: Record<string, string> = {};
      for (const [k, url] of Object.entries(rawMap)) {
        resolved[k] = resolveSignedUrl(url);
      }
      return resolved;
    },
  });

  const signedImageUrls = batchImagesQuery.data ?? {};

  const responseByQuestionId = useMemo(() => {
    const map = new Map<string, ReviewResponse>();
    for (const r of data?.responses ?? []) {
      map.set(r.question_id, r);
    }
    return map;
  }, [data?.responses]);

  const filteredQuestions = useMemo(() => {
    const list = data?.questions ?? [];
    return list.filter((q) => {
      const r = responseByQuestionId.get(q.id);
      const earned = r?.earned_marks ?? 0;
      const isLost = earned < q.max_marks;
      const isPacingTrap =
        earned >= q.max_marks &&
        q.max_marks > 0 &&
        (r?.time_spent_seconds ?? 0) > q.max_marks * 144;

      switch (filter) {
        case "lost_marks":
          return isLost;
        case "pacing_traps":
          return isPacingTrap;
        case "flagged":
          return Boolean(r?.is_flagged);
        case "appealed":
          return Boolean(r?.appeal_history && r.appeal_history.length > 0);
        default:
          return true;
      }
    });
  }, [data?.questions, filter, responseByQuestionId]);

  const filterCounts = useMemo(() => {
    const list = data?.questions ?? [];
    let lost = 0;
    let pacing = 0;
    let flagged = 0;
    let appealed = 0;

    for (const q of list) {
      const r = responseByQuestionId.get(q.id);
      const earned = r?.earned_marks ?? 0;
      if (earned < q.max_marks) lost += 1;
      if (
        earned >= q.max_marks &&
        q.max_marks > 0 &&
        (r?.time_spent_seconds ?? 0) > q.max_marks * 144
      ) {
        pacing += 1;
      }
      if (r?.is_flagged) flagged += 1;
      if (r?.appeal_history && r.appeal_history.length > 0) appealed += 1;
    }

    return {
      all: list.length,
      lost,
      pacing,
      flagged,
      appealed,
    };
  }, [data?.questions, responseByQuestionId]);

  // Keyboard navigation J (next) / K (prev) between visible questions, ignoring Cmd/Ctrl/Alt chords
  useEffect(() => {
    if (!attemptId || filteredQuestions.length === 0) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === "j" || e.key === "J") {
        e.preventDefault();
        setActiveIndex((prev) =>
          Math.min(filteredQuestions.length - 1, prev + 1),
        );
      } else if (e.key === "k" || e.key === "K") {
        e.preventDefault();
        setActiveIndex((prev) => Math.max(0, prev - 1));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [attemptId, filteredQuestions.length]);

  const safeActiveIndex = Math.min(
    activeIndex,
    Math.max(0, filteredQuestions.length - 1),
  );

  const handleAppealSuccess = (payload: {
    response: ReviewResponse;
    appeal: ReviewAppealEntry;
    attempt: ReviewAttempt;
    summary: PaperInsightSummaryDto | null;
  }) => {
    queryClient.setQueryData<AttemptDetailResponse>(
      ["attempt-review", attemptId],
      (prev) => {
        if (!prev) return prev;
        const nextResponses = prev.responses.map((r) =>
          r.id === payload.response.id ? payload.response : r,
        );
        const mergedAttempt: ReviewAttempt = payload.summary
          ? { ...payload.attempt, paper_insight_summary: payload.summary }
          : payload.attempt;
        return {
          ...prev,
          attempt: mergedAttempt,
          responses: nextResponses,
        };
      },
    );
    queryClient.invalidateQueries({ queryKey: ["graded-attempts-list"] });
  };

  // Directory View: /review without attemptId
  if (!attemptId) {
    const gradedAttempts = attemptsListQuery.data?.attempts ?? [];
    const paperMap = new Map<string, ReviewPaper>(
      (attemptsListQuery.data?.papers ?? []).map((p) => [p.id, p]),
    );

    return (
      <div className="mx-auto max-w-4xl p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-4">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
              Graded Script Reviews
            </h1>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">
              Inspect mark breakdowns, underlined keyword diffs, pacing traps, and submit examiner appeals.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate("/papers")}
            className="text-xs gap-1.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            Paper Library
          </Button>
        </div>

        {attemptsListQuery.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : gradedAttempts.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center space-y-3">
            <FileCheck2 className="h-7 w-7 mx-auto text-[var(--ink-muted)]" strokeWidth={1.5} />
            <h2 className="text-xs font-semibold text-[var(--ink-primary)]">
              No Graded Attempts Yet
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] max-w-sm mx-auto">
              Complete and grade a past paper in the Solve Workspace to unlock the full post-paper review screen.
            </p>
            <Button size="sm" onClick={() => navigate("/solve")} className="text-xs">
              Open Solve Workspace
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            {gradedAttempts.map((att) => {
              const p = paperMap.get(att.paper_id);
              return (
                <div
                  key={att.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4 hover:bg-[var(--bg-elevated)]/50 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-[var(--ink-primary)]">
                        {p?.paper_code ?? "Cambridge Paper"}
                      </span>
                      {att.predicted_grade && (
                        <Badge variant="outline" className="font-mono text-[11px]">
                          Grade {att.predicted_grade}
                        </Badge>
                      )}
                    </div>
                    <p className="font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
                      Score: {att.total_score ?? 0}/{att.max_score}
                      {att.submitted_at &&
                        ` • Submitted ${new Date(att.submitted_at).toLocaleString()}`}
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    onClick={() => navigate(`/review/${att.id}`)}
                    className="h-9 min-h-[44px] sm:min-h-0 px-3 text-xs"
                  >
                    Open Review
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (attemptQuery.isLoading) {
    return (
      <div className="mx-auto max-w-6xl p-4 sm:p-6 space-y-6">
        <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
          <span>Loading graded script and submitted working...</span>
        </div>
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (attemptQuery.isError || !data) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center space-y-4">
        <div className="rounded-lg border border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] p-5 text-xs text-[var(--mark-missed-fg)]">
          {attemptQuery.error instanceof Error
            ? attemptQuery.error.message
            : "Unable to load attempt review."}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => navigate("/papers")}
          className="gap-1.5 text-xs"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
          Back to Papers
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Top Action Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => navigate("/papers")}
          className="h-9 min-h-[44px] sm:min-h-0 px-2.5 text-xs gap-1.5 text-[var(--ink-secondary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
          Back to Paper Library
        </Button>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate(`/solve?paperId=${data.paper.id}`)}
            className="h-9 min-h-[44px] sm:min-h-0 px-3 text-xs gap-1.5"
          >
            <PenTool className="h-3.5 w-3.5" strokeWidth={1.5} />
            Solve Again
          </Button>
        </div>
      </div>

      {/* 1. Paper Results Header */}
      <PaperResultsHeader
        paper={data.paper}
        attempt={data.attempt}
        questions={data.questions}
        responses={data.responses}
      />

      {/* View Mode Switcher: Graded Paper (Red Pen) vs Detailed Breakdown */}
      {data.paper.qp_object_key && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1">
            <button
              type="button"
              onClick={() => setViewMode("pdf")}
              className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                viewMode === "pdf"
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold border border-[var(--border-hairline)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <FileText className="h-3.5 w-3.5 text-[#DC2626]" strokeWidth={1.5} />
              <span>Graded Paper (Red Pen)</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                viewMode === "cards"
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold border border-[var(--border-hairline)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <ListChecks className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Detailed Breakdown</span>
            </button>
          </div>
        </div>
      )}

      {/* Graded Paper (Direct Red-Pen PDF) Mode */}
      {data.paper.qp_object_key && viewMode === "pdf" ? (
        <Suspense
          fallback={
            <div className="flex h-64 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs text-[var(--ink-muted)]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" strokeWidth={1.5} />
              Loading Red-Pen Graded PDF...
            </div>
          }
        >
          <GradedPdfViewer
            qpObjectKey={data.paper.qp_object_key}
            paperCode={data.paper.paper_code}
            paperType={data.paper.paper_type}
            questions={data.questions}
            responses={data.responses}
            signedImageUrls={signedImageUrls}
            loadingImages={batchImagesQuery.isLoading}
            onAppealSuccess={handleAppealSuccess}
          />
        </Suspense>
      ) : (
        <>
          {/* 2. Review Filter Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setFilter("all");
              setActiveIndex(0);
            }}
            className={`min-h-[44px] sm:min-h-0 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === "all"
                ? "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] font-semibold"
                : "border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
            }`}
          >
            All ({filterCounts.all})
          </button>

          <button
            type="button"
            onClick={() => {
              setFilter("lost_marks");
              setActiveIndex(0);
            }}
            className={`min-h-[44px] sm:min-h-0 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === "lost_marks"
                ? "border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] text-[var(--mark-missed-fg)] font-semibold"
                : "border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
            }`}
          >
            Lost Marks ({filterCounts.lost})
          </button>

          <button
            type="button"
            onClick={() => {
              setFilter("pacing_traps");
              setActiveIndex(0);
            }}
            className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === "pacing_traps"
                ? "border-[var(--mark-warn-border)] bg-[var(--mark-warn-bg)] text-[var(--mark-warn-fg)] font-semibold"
                : "border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} />
            Pacing Traps ({filterCounts.pacing})
          </button>

          <button
            type="button"
            onClick={() => {
              setFilter("flagged");
              setActiveIndex(0);
            }}
            className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === "flagged"
                ? "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] font-semibold"
                : "border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" strokeWidth={1.5} />
            Flagged ({filterCounts.flagged})
          </button>

          <button
            type="button"
            onClick={() => {
              setFilter("appealed");
              setActiveIndex(0);
            }}
            className={`min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === "appealed"
                ? "border-[var(--mark-partial-border)] bg-[var(--mark-partial-bg)] text-[var(--mark-partial-fg)] font-semibold"
                : "border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
            }`}
          >
            <Scale className="h-3.5 w-3.5" strokeWidth={1.5} />
            Appealed ({filterCounts.appealed})
          </button>
        </div>

        <span className="hidden md:inline font-mono text-[11px] text-[var(--ink-muted)]">
          J / K to step questions
        </span>
      </div>

      {/* 3. Question-by-Question Review Workspace */}
      {filteredQuestions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center space-y-2">
          <CheckCircle2 className="h-6 w-6 mx-auto text-[var(--mark-earned-fg)]" strokeWidth={1.5} />
          <p className="text-xs font-semibold text-[var(--ink-primary)]">
            No questions match this filter
          </p>
          <p className="text-xs text-[var(--ink-secondary)]">
            Switch back to &ldquo;All&rdquo; to inspect every question in this paper.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredQuestions.map((q, idx) => (
            <QuestionReviewCard
              key={q.id}
              question={q}
              response={responseByQuestionId.get(q.id)}
              paperType={data.paper.paper_type}
              signedImageUrls={signedImageUrls}
              loadingImages={batchImagesQuery.isLoading}
              isActive={idx === safeActiveIndex}
              onAppealSuccess={handleAppealSuccess}
            />
          ))}
        </div>
      )}
        </>
      )}
    </div>
  );
}
