import { useMemo } from "react";
import { Link, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  FileWarning,
  Target,
  TrendingUp,
} from "lucide-react";
import { apiClient } from "@/lib/apiClient.ts";
import { Button } from "@/components/ui/button.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { GAP_LABELS, type GapCategory } from "@/components/review/types.ts";

interface SubjectOptionDto {
  id: string;
  code: string;
  name: string;
}

interface ScoreTrendPointDto {
  attemptId: string;
  paperId: string;
  paperCode: string;
  subjectCode: string;
  submittedAt: string;
  dateLabel: string;
  totalScore: number;
  maxScore: number;
  scorePct: number;
  predictedGrade: string | null;
  thresholdAPct: number | null;
  thresholdAStarPct: number | null;
}

interface GapBreakdownRowDto {
  gapCategory: Exclude<GapCategory, "none">;
  label: string;
  marksLost: number;
  pctOfLost: number;
  questionCount: number;
}

interface WeakTopicRowDto {
  topicTag: string;
  subjectCode: string;
  attemptsCount: number;
  questionsCount: number;
  totalEarned: number;
  totalMax: number;
  accuracyPct: number;
  marksLost: number;
  dominantGapCategory: GapCategory;
}

export interface AnalyticsDashboardDto {
  availableSubjects: SubjectOptionDto[];
  summary: {
    gradedAttemptsCount: number;
    averagePct: number;
    totalMarksLost: number;
    dominantGapCategory: GapCategory;
  };
  thresholds: {
    aStarPct: number | null;
    aPct: number | null;
  };
  scoreTrend: ScoreTrendPointDto[];
  gapBreakdown: GapBreakdownRowDto[];
  weakestTopics: WeakTopicRowDto[];
}

const SHORT_SUBJECT_NAMES: Record<string, string> = {
  "9709": "Maths",
  "9702": "Physics",
  "9618": "CS",
  "9701": "Chem",
};

function formatSubjectTabLabel(subject: SubjectOptionDto): string {
  const short = SHORT_SUBJECT_NAMES[subject.code];
  if (short) return `${subject.code} ${short}`;
  const cleanName = subject.name.split("(")[0]?.trim() || subject.name;
  return `${subject.code} ${cleanName}`;
}

interface TrendTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: ScoreTrendPointDto;
  }>;
}

function ScoreTrendTooltip({ active, payload }: TrendTooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;

  return (
    <div className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
      <div className="flex items-center justify-between gap-4">
        <span className="font-mono font-semibold text-[var(--ink-primary)]">
          {point.paperCode}
        </span>
        {point.predictedGrade ? (
          <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-primary)]">
            Grade {point.predictedGrade}
          </span>
        ) : null}
      </div>
      <div className="mt-1 text-[var(--ink-secondary)]">
        {point.subjectCode} &middot; {point.dateLabel}
      </div>
      <div className="mt-1.5 font-mono tabular-nums text-[var(--ink-primary)]">
        {point.totalScore} / {point.maxScore} ({point.scorePct}%)
      </div>
    </div>
  );
}

export function AnalyticsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeSubject = searchParams.get("subject") || "all";

  const analyticsQuery = useQuery({
    queryKey: ["analytics-dashboard", activeSubject],
    queryFn: () => {
      const qs =
        activeSubject && activeSubject !== "all"
          ? `?subject=${encodeURIComponent(activeSubject)}`
          : "?subject=all";
      return apiClient.get<AnalyticsDashboardDto>(`/api/analytics${qs}`);
    },
  });

  const data = analyticsQuery.data;
  const subjects = data?.availableSubjects ?? [];

  const maxGapLost = useMemo(() => {
    const rows = data?.gapBreakdown ?? [];
    return rows.reduce((max, row) => Math.max(max, row.marksLost), 0);
  }, [data?.gapBreakdown]);

  const handleSubjectSelect = (subjectCode: string) => {
    const next = new URLSearchParams(searchParams);
    if (subjectCode === "all") {
      next.delete("subject");
    } else {
      next.set("subject", subjectCode);
    }
    setSearchParams(next);
  };

  const buildVaultLink = (extra: Record<string, string>): string => {
    const params = new URLSearchParams();
    if (activeSubject !== "all") {
      params.set("subject", activeSubject);
    }
    for (const [k, v] of Object.entries(extra)) {
      if (v) params.set(k, v);
    }
    const str = params.toString();
    return str ? `/vault?${str}` : "/vault";
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
            Performance Diagnostics
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">
            Gap Analytics
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Score progression against Cambridge thresholds, exact marks lost by gap taxonomy, and weakest syllabus topics.
          </p>
        </div>

        <Button asChild variant="outline" className="min-h-[44px] gap-1.5 self-start sm:self-auto">
          <Link to={buildVaultLink({})}>
            Inspect Mistake Vault
            <ArrowUpRight className="h-4 w-4" strokeWidth={1.5} />
          </Link>
        </Button>
      </div>

      {/* Subject filter tabs */}
      <div
        role="tablist"
        aria-label="Filter analytics by subject"
        className="flex flex-wrap items-center gap-2 border-b border-[var(--border-hairline)] pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubject === "all"}
          onClick={() => handleSubjectSelect("all")}
          className={`min-h-[44px] rounded-md border px-3.5 text-sm font-medium transition-colors ${
            activeSubject === "all"
              ? "border-[var(--ink-primary)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
              : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
          }`}
        >
          All
        </button>

        {subjects.map((subject) => {
          const isSelected =
            activeSubject === subject.code || activeSubject === subject.id;
          return (
            <button
              key={subject.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => handleSubjectSelect(subject.code)}
              className={`min-h-[44px] rounded-md border px-3.5 text-sm font-medium transition-colors ${
                isSelected
                  ? "border-[var(--ink-primary)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {formatSubjectTabLabel(subject)}
            </button>
          );
        })}
      </div>

      {analyticsQuery.isLoading ? (
        <div className="space-y-4" aria-label="Loading analytics">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
          <Skeleton className="h-72 w-full" />
          <div className="grid gap-4 lg:grid-cols-2">
            <Skeleton className="h-72 w-full" />
            <Skeleton className="h-72 w-full" />
          </div>
        </div>
      ) : analyticsQuery.isError ? (
        <div className="rounded-lg border border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] p-6 text-sm text-[var(--mark-missed-fg)]">
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4" strokeWidth={1.5} />
            Unable to load analytics right now.
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => analyticsQuery.refetch()}
            className="mt-3 min-h-[44px]"
          >
            Retry
          </Button>
        </div>
      ) : data && data.summary.gradedAttemptsCount === 0 ? (
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
          <BarChart3
            className="mx-auto h-7 w-7 text-[var(--ink-muted)]"
            strokeWidth={1.5}
          />
          <h2 className="mt-3 text-base font-medium text-[var(--ink-primary)]">
            No graded papers in this view yet
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-[var(--ink-secondary)]">
            Complete and submit a Cambridge past paper to populate your score trend, gap breakdown, and weakest syllabus topics.
          </p>
          <Button asChild className="mt-4 min-h-[44px]">
            <Link to="/papers">Browse Past Papers</Link>
          </Button>
        </div>
      ) : data ? (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
                <span>Graded Papers</span>
                <BookOpen className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} />
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
                {data.summary.gradedAttemptsCount}
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
                <span>Mean Score</span>
                <TrendingUp className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} />
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
                {data.summary.averagePct}%
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
                <span>Marks Lost</span>
                <FileWarning className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} />
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
                {data.summary.totalMarksLost}
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
                <span>Primary Gap</span>
                <Target className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} />
              </div>
              <div className="mt-2 truncate text-lg font-semibold text-[var(--ink-primary)]">
                {GAP_LABELS[data.summary.dominantGapCategory] ?? "No Gap"}
              </div>
            </div>
          </div>

          {/* Score & Grade Trend Chart */}
          <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-medium text-[var(--ink-primary)]">
                  Score &amp; Grade Trend
                </h2>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Chronological paper percentages against Cambridge grade boundary baselines.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
                {data.thresholds.aStarPct !== null ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-0 w-4 border-t-2 border-dashed border-[var(--mark-earned-fg)]" />
                    A* {data.thresholds.aStarPct}%
                  </span>
                ) : null}
                {data.thresholds.aPct !== null ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-0 w-4 border-t-2 border-dashed border-[var(--mark-warn-fg)]" />
                    A {data.thresholds.aPct}%
                  </span>
                ) : null}
              </div>
            </div>

            <div className="mt-4 h-[260px] w-full">
              <ResponsiveContainer width="100%" height={260} minWidth={240}>
                <LineChart
                  data={data.scoreTrend}
                  margin={{ top: 12, right: 20, left: 0, bottom: 4 }}
                >
                  <CartesianGrid
                    stroke="var(--border-hairline)"
                    strokeDasharray="2 2"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="paperCode"
                    tick={{ fill: "var(--ink-secondary)", fontSize: 11 }}
                    axisLine={{ stroke: "var(--border-hairline)" }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tickFormatter={(val: number) => `${val}%`}
                    tick={{ fill: "var(--ink-secondary)", fontSize: 11 }}
                    axisLine={{ stroke: "var(--border-hairline)" }}
                    tickLine={false}
                    width={42}
                  />
                  <Tooltip content={<ScoreTrendTooltip />} />
                  {data.thresholds.aStarPct !== null ? (
                    <ReferenceLine
                      y={data.thresholds.aStarPct}
                      stroke="var(--mark-earned-fg)"
                      strokeDasharray="4 4"
                      label={{
                        value: `A* (${data.thresholds.aStarPct}%)`,
                        position: "insideTopRight",
                        fill: "var(--mark-earned-fg)",
                        fontSize: 11,
                      }}
                    />
                  ) : null}
                  {data.thresholds.aPct !== null ? (
                    <ReferenceLine
                      y={data.thresholds.aPct}
                      stroke="var(--mark-warn-fg)"
                      strokeDasharray="4 4"
                      label={{
                        value: `A (${data.thresholds.aPct}%)`,
                        position: "insideBottomRight",
                        fill: "var(--mark-warn-fg)",
                        fontSize: 11,
                      }}
                    />
                  ) : null}
                  <Line
                    type="monotone"
                    dataKey="scorePct"
                    stroke="var(--ink-primary)"
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: "var(--ink-primary)", strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: "var(--ink-primary)" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Gap Breakdown + Weakest Topics */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Marks Lost by Gap Type */}
            <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-medium text-[var(--ink-primary)]">
                    Marks Lost by Gap Type
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Click any gap category to review matching mistakes in the Vault.
                  </p>
                </div>
                <span className="font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                  Total: {data.summary.totalMarksLost}m
                </span>
              </div>

              <div className="mt-4 space-y-2">
                {data.gapBreakdown.map((row) => {
                  const barPct =
                    maxGapLost > 0 ? Math.round((row.marksLost / maxGapLost) * 100) : 0;
                  return (
                    <Link
                      key={row.gapCategory}
                      to={buildVaultLink({ gap: row.gapCategory })}
                      className="block min-h-[44px] rounded-md border border-transparent p-2 transition-colors hover:border-[var(--border-hairline)] hover:bg-[var(--bg-elevated)]"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[var(--ink-primary)]">
                          {row.label}
                        </span>
                        <span className="font-mono tabular-nums text-[var(--ink-secondary)]">
                          <strong className="font-semibold text-[var(--ink-primary)]">
                            {row.marksLost}
                          </strong>{" "}
                          marks ({row.pctOfLost}%) &middot; {row.questionCount}q
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-sm bg-[var(--bg-elevated)]">
                        <div
                          className="h-full rounded-sm bg-[var(--ink-primary)] transition-all duration-150"
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>

            {/* Weakest Syllabus Topics */}
            <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
              <div>
                <h2 className="text-base font-medium text-[var(--ink-primary)]">
                  Weakest Syllabus Topics
                </h2>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Sorted by lowest average accuracy across graded attempts.
                </p>
              </div>

              {data.weakestTopics.length === 0 ? (
                <p className="mt-4 text-sm text-[var(--ink-muted)]">
                  No syllabus topic metrics recorded yet.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                        <th className="py-2 pr-3 font-medium">Topic</th>
                        <th className="px-2 py-2 font-medium text-right">Attempts</th>
                        <th className="px-2 py-2 font-medium text-right">Avg %</th>
                        <th className="pl-2 py-2 font-medium text-right">Primary Gap</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {data.weakestTopics.map((topic) => (
                        <tr
                          key={`${topic.subjectCode}:${topic.topicTag}`}
                          className="transition-colors hover:bg-[var(--bg-elevated)]"
                        >
                          <td className="py-2 pr-3">
                            <Link
                              to={buildVaultLink({
                                subject: topic.subjectCode,
                                topic: topic.topicTag,
                              })}
                              className="flex min-h-[44px] flex-col justify-center font-medium text-[var(--ink-primary)] hover:underline"
                            >
                              <span>{topic.topicTag}</span>
                              <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                                {topic.subjectCode} &middot; {topic.totalEarned}/{topic.totalMax}m
                              </span>
                            </Link>
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--ink-secondary)]">
                            {topic.attemptsCount}
                          </td>
                          <td className="px-2 py-2 text-right font-mono font-semibold tabular-nums text-[var(--ink-primary)]">
                            {topic.accuracyPct}%
                          </td>
                          <td className="pl-2 py-2 text-right text-[var(--ink-secondary)]">
                            {GAP_LABELS[topic.dominantGapCategory] ?? "No Gap"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
