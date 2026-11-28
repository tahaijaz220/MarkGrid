import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  Archive,
  ArrowUpRight,
  CheckCircle2,
  FileWarning,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient, getApiBaseUrl } from "@/lib/apiClient.ts";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx";
import { KeywordDiff } from "@/components/review/KeywordDiff.tsx";
import {
  GAP_LABELS,
  type GapCategory,
  type ReviewMarkItem,
} from "@/components/review/types.ts";

interface SubjectOptionDto {
  id: string;
  code: string;
  name: string;
}

export interface VaultMistakeItemDto {
  responseId: string;
  attemptId: string;
  paperId: string;
  paperCode: string;
  paperType: "mcq" | "structured";
  subjectCode: string;
  subjectName: string;
  questionId: string;
  questionNumber: string;
  topicTag: string;
  maxMarks: number;
  earnedMarks: number;
  marksLost: number;
  gapCategory: GapCategory;
  inputMode: "canvas" | "photo" | "typed" | "mcq";
  answerText: string | null;
  answerObjectKeys: string[];
  markBreakdown: Record<string, unknown> | null;
  missingKeywords: string[];
  msText: string;
  msKeywords: string[];
  msMarkCodes: string[];
  mcqCorrectOption: string | null;
  feedbackText: string | null;
  examinerTrapNote: string | null;
  timeSpentSeconds: number;
  submittedAt: string;
}

export interface MistakeVaultDto {
  mistakes: VaultMistakeItemDto[];
  facets: {
    subjects: SubjectOptionDto[];
    topics: string[];
    gapCategories: Array<{ value: Exclude<GapCategory, "none">; label: string }>;
    totalMistakes: number;
    totalMarksLost: number;
  };
}

function resolveSignedUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) {
    return rawUrl;
  }
  const base = getApiBaseUrl();
  return `${base}${rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`}`;
}

function extractMatchedKeywords(
  breakdown: Record<string, unknown> | null,
): string[] {
  if (!breakdown) return [];
  const raw = breakdown.matched_keywords;
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
}

function extractMarkItems(
  breakdown: Record<string, unknown> | null,
): ReviewMarkItem[] {
  if (!breakdown) return [];
  const raw = breakdown.mark_items;
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is ReviewMarkItem => {
    if (!item || typeof item !== "object") return false;
    const candidate = item as Record<string, unknown>;
    return (
      typeof candidate.code === "string" &&
      typeof candidate.earned === "number" &&
      typeof candidate.max === "number"
    );
  });
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function VaultPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedMistake, setSelectedMistake] = useState<VaultMistakeItemDto | null>(null);

  const subjectFilter = searchParams.get("subject") || "all";
  const topicFilter = searchParams.get("topic") || "all";
  const gapFilter = searchParams.get("gap") || "all";
  const searchQuery = searchParams.get("q") || "";

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (!value || value === "all") {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    setSearchParams(next);
  };

  const clearAllFilters = () => {
    setSearchParams(new URLSearchParams());
  };

  const vaultQuery = useQuery({
    queryKey: ["mistake-vault", subjectFilter, topicFilter, gapFilter, searchQuery],
    queryFn: () => {
      const params = new URLSearchParams();
      if (subjectFilter !== "all") params.set("subject", subjectFilter);
      if (topicFilter !== "all") params.set("topic", topicFilter);
      if (gapFilter !== "all") params.set("gap", gapFilter);
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      const qs = params.toString();
      return apiClient.get<MistakeVaultDto>(qs ? `/api/vault?${qs}` : "/api/vault");
    },
  });

  // Load presigned R2 URLs only when inspecting a mistake that has uploaded work images
  const activeObjectKeys = selectedMistake?.answerObjectKeys ?? [];
  const activeImagesQuery = useQuery({
    queryKey: ["vault-mistake-images", selectedMistake?.responseId, activeObjectKeys],
    enabled: Boolean(selectedMistake) && activeObjectKeys.length > 0,
    staleTime: 20 * 60 * 1000,
    queryFn: async () => {
      const res = await apiClient.post<{ downloadUrls?: Record<string, string> }>(
        "/api/storage/presign-read",
        { objectKeys: activeObjectKeys },
      );
      const rawMap = res.downloadUrls ?? {};
      const resolved: Record<string, string> = {};
      for (const [k, url] of Object.entries(rawMap)) {
        resolved[k] = resolveSignedUrl(url);
      }
      return resolved;
    },
  });

  const data = vaultQuery.data;
  const mistakes = data?.mistakes ?? [];
  const hasActiveFilters =
    subjectFilter !== "all" ||
    topicFilter !== "all" ||
    gapFilter !== "all" ||
    searchQuery.trim().length > 0;

  const activeMatchedKeywords = useMemo(
    () => extractMatchedKeywords(selectedMistake?.markBreakdown ?? null),
    [selectedMistake],
  );
  const activeMarkItems = useMemo(
    () => extractMarkItems(selectedMistake?.markBreakdown ?? null),
    [selectedMistake],
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
            Targeted Revision Ledger
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">
            Mistake Vault
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Every lost-mark question indexed by subject, syllabus topic, and gap category with 1-click official Mark Scheme comparison.
          </p>
        </div>

        <Button asChild variant="outline" className="min-h-[44px] gap-1.5 self-start sm:self-auto">
          <Link to={subjectFilter !== "all" ? `/analytics?subject=${encodeURIComponent(subjectFilter)}` : "/analytics"}>
            Back to Analytics
            <ArrowUpRight className="h-4 w-4" strokeWidth={1.5} />
          </Link>
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="grid gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 md:grid-cols-12">
        <div className="relative md:col-span-5">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
            strokeWidth={1.5}
          />
          <Input
            type="search"
            aria-label="Search mistakes"
            value={searchQuery}
            onChange={(e) => updateParam("q", e.target.value)}
            placeholder="Search paper, topic, mark scheme, feedback..."
            className="min-h-[44px] pl-9"
          />
        </div>

        <div className="md:col-span-2">
          <select
            aria-label="Filter by subject"
            value={subjectFilter}
            onChange={(e) => updateParam("subject", e.target.value)}
            className="min-h-[44px] w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--focus-ring)]"
          >
            <option value="all">All Subjects</option>
            {(data?.facets.subjects ?? []).map((s) => (
              <option key={s.id} value={s.code}>
                {s.code} &middot; {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            aria-label="Filter by topic"
            value={topicFilter}
            onChange={(e) => updateParam("topic", e.target.value)}
            className="min-h-[44px] w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--focus-ring)]"
          >
            <option value="all">All Topics</option>
            {(data?.facets.topics ?? []).map((topic) => (
              <option key={topic} value={topic}>
                {topic}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3 flex items-center gap-2">
          <select
            aria-label="Filter by gap category"
            value={gapFilter}
            onChange={(e) => updateParam("gap", e.target.value)}
            className="min-h-[44px] w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--focus-ring)]"
          >
            <option value="all">All Gap Categories</option>
            {(data?.facets.gapCategories ?? []).map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </select>

          {hasActiveFilters ? (
            <Button
              type="button"
              variant="outline"
              onClick={clearAllFilters}
              aria-label="Clear filters"
              className="min-h-[44px] min-w-[44px] shrink-0 px-3"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </Button>
          ) : null}
        </div>
      </div>

      {/* Results Summary */}
      {data ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
          <span>
            Showing{" "}
            <strong className="font-mono font-semibold tabular-nums text-[var(--ink-primary)]">
              {data.facets.totalMistakes}
            </strong>{" "}
            mistake{data.facets.totalMistakes === 1 ? "" : "s"}
          </span>
          <span className="font-mono tabular-nums">
            Total marks lost in view:{" "}
            <strong className="font-semibold text-[var(--ink-primary)]">
              {data.facets.totalMarksLost}
            </strong>
          </span>
        </div>
      ) : null}

      {/* Ledger Content */}
      {vaultQuery.isLoading ? (
        <div className="space-y-3" aria-label="Loading mistake vault">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : vaultQuery.isError ? (
        <div className="rounded-lg border border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] p-6 text-sm text-[var(--mark-missed-fg)]">
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4" strokeWidth={1.5} />
            Unable to load Mistake Vault.
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => vaultQuery.refetch()}
            className="mt-3 min-h-[44px]"
          >
            Retry
          </Button>
        </div>
      ) : mistakes.length === 0 ? (
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
          <Archive
            className="mx-auto h-7 w-7 text-[var(--ink-muted)]"
            strokeWidth={1.5}
          />
          <h2 className="mt-3 text-base font-medium text-[var(--ink-primary)]">
            {hasActiveFilters ? "No mistakes match your filters" : "Your Mistake Vault is clear"}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-[var(--ink-secondary)]">
            {hasActiveFilters
              ? "Try clearing one of your subject, topic, gap, or keyword filters."
              : "Any question where you score below maximum marks is automatically captured here for revision."}
          </p>
          {hasActiveFilters ? (
            <Button type="button" variant="outline" onClick={clearAllFilters} className="mt-4 min-h-[44px]">
              Clear Filters
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {mistakes.map((item) => (
            <div
              key={item.responseId}
              className="flex flex-col gap-3 p-4 transition-colors hover:bg-[var(--bg-elevated)] sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-[var(--ink-primary)]">
                    {item.paperCode} &middot; Q{item.questionNumber}
                  </span>
                  <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                    {item.topicTag}
                  </span>
                  <span className="rounded border border-[var(--mark-warn-border)] bg-[var(--mark-warn-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--mark-warn-fg)]">
                    {GAP_LABELS[item.gapCategory] ?? item.gapCategory}
                  </span>
                </div>

                <p className="line-clamp-2 text-sm text-[var(--ink-secondary)]">
                  {item.feedbackText || item.msText || "Lost marks on this question."}
                </p>

                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                  <span>{item.subjectCode}</span>
                  <span>{formatDate(item.submittedAt)}</span>
                  {item.answerObjectKeys.length > 0 ? (
                    <span>
                      {item.answerObjectKeys.length} handwritten sheet
                      {item.answerObjectKeys.length === 1 ? "" : "s"}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                <div className="text-right font-mono tabular-nums">
                  <div className="text-sm font-semibold text-[var(--ink-primary)]">
                    {item.earnedMarks} / {item.maxMarks}
                  </div>
                  <div className="text-[11px] text-[var(--mark-missed-fg)]">
                    -{item.marksLost} mark{item.marksLost === 1 ? "" : "s"}
                  </div>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedMistake(item)}
                  className="min-h-[44px] shrink-0"
                >
                  Compare MS
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 1-Click Mistake vs Official Mark Scheme Comparison Modal */}
      <Dialog
        open={Boolean(selectedMistake)}
        onOpenChange={(open) => {
          if (!open) setSelectedMistake(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          {selectedMistake ? (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2 pr-8">
                  <DialogTitle className="font-mono text-base">
                    {selectedMistake.paperCode} &middot; Q{selectedMistake.questionNumber}
                  </DialogTitle>
                  <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-0.5 text-xs text-[var(--ink-secondary)]">
                    {selectedMistake.topicTag}
                  </span>
                  <span className="rounded border border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] px-2 py-0.5 font-mono text-xs tabular-nums text-[var(--mark-missed-fg)]">
                    {selectedMistake.earnedMarks} / {selectedMistake.maxMarks} (-{selectedMistake.marksLost})
                  </span>
                </div>
                <DialogDescription>
                  Original submission compared side-by-side with the official Cambridge Mark Scheme.
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-4 lg:grid-cols-2">
                {/* Original Mistake Panel */}
                <div className="space-y-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-medium text-[var(--ink-primary)]">
                      Your Original Attempt
                    </h3>
                    <span className="font-mono text-[11px] uppercase text-[var(--ink-muted)]">
                      {selectedMistake.inputMode}
                    </span>
                  </div>

                  {selectedMistake.answerText ? (
                    <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-sm whitespace-pre-wrap text-[var(--ink-primary)]">
                      {selectedMistake.answerText}
                    </div>
                  ) : null}

                  {selectedMistake.answerObjectKeys.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-[var(--ink-secondary)]">
                        Submitted Working Sheet
                      </p>
                      {activeImagesQuery.isLoading ? (
                        <Skeleton className="h-44 w-full" />
                      ) : (
                        <div className="space-y-2">
                          {selectedMistake.answerObjectKeys.map((key) => {
                            const url = activeImagesQuery.data?.[key];
                            return url ? (
                              <img
                                key={key}
                                src={url}
                                alt={`Student working for Q${selectedMistake.questionNumber}`}
                                className="max-h-72 w-full rounded border border-[var(--border-hairline)] bg-white object-contain"
                              />
                            ) : (
                              <div
                                key={key}
                                className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--ink-muted)]"
                              >
                                Working asset: {key}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : null}

                  {!selectedMistake.answerText &&
                  selectedMistake.answerObjectKeys.length === 0 ? (
                    <p className="text-xs italic text-[var(--ink-muted)]">
                      No written answer or working image captured for this question.
                    </p>
                  ) : null}

                  {selectedMistake.feedbackText ? (
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-[var(--ink-secondary)]">
                        Examiner Feedback
                      </p>
                      <p className="text-sm text-[var(--ink-primary)]">
                        {selectedMistake.feedbackText}
                      </p>
                    </div>
                  ) : null}

                  {activeMarkItems.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-[var(--ink-secondary)]">
                        Mark Code Breakdown
                      </p>
                      <div className="space-y-1.5">
                        {activeMarkItems.map((m, idx) => (
                          <div
                            key={`${m.code}-${idx}`}
                            className="flex items-start justify-between gap-2 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                          >
                            <div>
                              <span className="font-mono font-semibold text-[var(--ink-primary)]">
                                {m.code}
                              </span>
                              <span className="ml-2 text-[var(--ink-secondary)]">
                                {m.reason}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono tabular-nums text-[var(--ink-primary)]">
                              {m.earned}/{m.max}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Official Mark Scheme Panel */}
                <div className="space-y-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-1.5 text-sm font-medium text-[var(--ink-primary)]">
                      <CheckCircle2
                        className="h-4 w-4 text-[var(--mark-earned-fg)]"
                        strokeWidth={1.5}
                      />
                      Official Mark Scheme
                    </h3>
                    <div className="flex flex-wrap gap-1">
                      {selectedMistake.msMarkCodes.map((code, idx) => (
                        <span
                          key={`${code}-${idx}`}
                          className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-primary)]"
                        >
                          {code}
                        </span>
                      ))}
                    </div>
                  </div>

                  {selectedMistake.paperType === "mcq" && selectedMistake.mcqCorrectOption ? (
                    <div className="rounded border border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] px-3 py-2 text-xs text-[var(--mark-earned-fg)]">
                      Correct MCQ Key:{" "}
                      <strong className="font-mono">
                        Option {selectedMistake.mcqCorrectOption}
                      </strong>
                    </div>
                  ) : null}

                  <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-sm whitespace-pre-wrap text-[var(--ink-primary)]">
                    {selectedMistake.msText || "No text description in mark scheme."}
                  </div>

                  <KeywordDiff
                    msKeywords={selectedMistake.msKeywords}
                    matchedKeywords={activeMatchedKeywords}
                    missingKeywords={selectedMistake.missingKeywords}
                    studentAnswerText={selectedMistake.answerText}
                    hasEvaluatedWorking={selectedMistake.answerObjectKeys.length > 0}
                  />

                  {selectedMistake.examinerTrapNote ? (
                    <div className="rounded border border-[var(--mark-warn-border)] bg-[var(--mark-warn-bg)] p-3 text-xs text-[var(--mark-warn-fg)]">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <FileWarning className="h-4 w-4" strokeWidth={1.5} />
                        Examiner Report Trap
                      </div>
                      <p className="mt-1 leading-relaxed">
                        {selectedMistake.examinerTrapNote}
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>

              <DialogFooter className="gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={async () => {
                    try {
                      await apiClient.post("/api/redemption/enqueue", {
                        questionId: selectedMistake.questionId,
                        responseId: selectedMistake.responseId,
                      });
                      toast.success(`Q${selectedMistake.questionNumber} added to Redemption Queue`);
                    } catch (err: unknown) {
                      toast.error(
                        err instanceof Error ? err.message : "Failed to queue retry",
                      );
                    }
                  }}
                  className="min-h-[44px]"
                >
                  Add to Redemption Queue
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedMistake(null)}
                  className="min-h-[44px]"
                >
                  Close
                </Button>
                <Button asChild className="min-h-[44px] gap-1.5">
                  <Link to={`/review/${selectedMistake.attemptId}?q=${selectedMistake.questionId}`}>
                    Open Full Paper Review
                    <ArrowUpRight className="h-4 w-4" strokeWidth={1.5} />
                  </Link>
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
