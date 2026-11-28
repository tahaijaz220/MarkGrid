import { useState, useEffect } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Sliders, Activity, ShieldCheck, Calendar, KeyRound } from "lucide-react";
import { Badge } from "@/components/ui/badge.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { ThemeToggle } from "@/components/ThemeToggle.tsx";
import { SubjectManager } from "@/components/subjects/SubjectManager.tsx";
import { OnboardingModal } from "@/components/onboarding/OnboardingModal.tsx";
import { apiClient } from "@/lib/apiClient.ts";
import { useAuth } from "@/contexts/AuthContext.tsx";
import {
  computeDaysUntilExam,
  DEFAULT_STUDENT_PROFILE,
  fetchStudentProfile,
  type StudentProfile,
} from "@/lib/studentProfile.ts";
import { getSyllabusById } from "../../shared/examSchedule.ts";

interface UsageModelBreakdownDto {
  modelUsed: string;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  estimatedUsd: number;
}

export interface GeminiKeyPoolKeyDto {
  index: number;
  id: string;
  maskedKey: string;
  status: "healthy" | "cooldown";
  cooldownReason: string | null;
  cooldownRemainingMs: number;
  successCount: number;
  failureCount: number;
}

export interface GeminiKeyPoolStatusDto {
  totalKeys: number;
  healthyKeys: number;
  coolingDownKeys: number;
  keys: GeminiKeyPoolKeyDto[];
}

export interface MonthlyUsageSummaryDto {
  monthLabel: string;
  periodStart: string;
  totalRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  estimatedUsd: number;
  byModel: UsageModelBreakdownDto[];
  rateLimit: {
    minuteUsed: number;
    minuteLimit: number;
    dailyUsed: number;
    dailyLimit: number;
    dailyRemaining: number;
  };
  keyPool?: GeminiKeyPoolStatusDto;
}

function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

function formatUsd(n: number): string {
  return `$${n.toFixed(4)}`;
}

export function SettingsPage() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<StudentProfile>(DEFAULT_STUDENT_PROFILE);
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchStudentProfile(user?.id)
      .then((loaded) => {
        if (!cancelled) setProfile(loaded);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const daysUntilExam = computeDaysUntilExam(profile.exam_date);

  const usageQuery = useQuery({
    queryKey: ["monthly-usage", user?.id ?? "anon"],
    enabled: Boolean(user),
    queryFn: () => apiClient.get<MonthlyUsageSummaryDto>("/api/usage"),
  });

  const usage = usageQuery.data;

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
            Workspace Preferences
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">
            Settings &amp; Usage
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Monthly AI grading usage, active Cambridge subjects, and theme preferences.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {/* Usage & Billing Panel */}
        <section
          aria-label="Usage & Billing"
          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Activity className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
              <div>
                <h2 className="text-xs font-semibold text-[var(--ink-primary)]">
                  Usage &amp; Billing ({usage?.monthLabel ?? "Current Month"})
                </h2>
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  Monthly AI token accounting &amp; daily usage allowance
                </p>
              </div>
            </div>
            {usage ? (
              <div className="flex flex-wrap items-center gap-2">
                {usage.keyPool && usage.keyPool.totalKeys > 0 ? (
                  <Badge
                    variant="outline"
                    data-testid="usage-key-pool-badge"
                    className="font-mono text-[11px] tabular-nums gap-1"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                    Key Pool: {usage.keyPool.healthyKeys}/{usage.keyPool.totalKeys} ready
                  </Badge>
                ) : null}
                <Badge variant="outline" className="font-mono text-[11px] tabular-nums gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--mark-earned-fg)]" strokeWidth={1.5} />
                  {usage.rateLimit.dailyUsed}/{usage.rateLimit.dailyLimit} daily AI calls
                </Badge>
              </div>
            ) : null}
          </div>

          {!user ? (
            <p className="text-xs text-[var(--ink-muted)]">
              Sign in to inspect your monthly Gemini token counts and estimated spend.
            </p>
          ) : usageQuery.isLoading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : usageQuery.isError ? (
            <p className="text-xs text-[var(--mark-missed-fg)]">
              Unable to load monthly usage metrics right now.
            </p>
          ) : usage ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
                  <span className="text-[11px] text-[var(--ink-muted)]">Input Tokens</span>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[var(--ink-primary)]">
                    {formatNumber(usage.totalInputTokens)}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
                  <span className="text-[11px] text-[var(--ink-muted)]">Output Tokens</span>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[var(--ink-primary)]">
                    {formatNumber(usage.totalOutputTokens)}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
                  <span className="text-[11px] text-[var(--ink-muted)]">AI Requests</span>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[var(--ink-primary)]">
                    {formatNumber(usage.totalRequests)}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
                  <span className="text-[11px] text-[var(--ink-muted)]">Est. Spend (USD)</span>
                  <div
                    data-testid="usage-estimated-usd"
                    className="mt-1 font-mono text-sm font-semibold tabular-nums text-[var(--ink-primary)]"
                  >
                    {formatUsd(usage.estimatedUsd)}
                  </div>
                </div>
              </div>

              {usage.keyPool &&
              usage.keyPool.totalKeys > 0 &&
              (usage.keyPool.totalKeys > 1 || usage.keyPool.coolingDownKeys > 0) ? (
                <div
                  data-testid="usage-key-pool-strip"
                  className="flex flex-wrap items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-[11px]"
                >
                  <span className="font-medium text-[var(--ink-secondary)] mr-1">
                    API Keys:
                  </span>
                  {usage.keyPool.keys.map((k) => {
                    const isCooldown = k.status === "cooldown";
                    const cooldownSec = Math.max(1, Math.ceil(k.cooldownRemainingMs / 1000));
                    return (
                      <span
                        key={k.id}
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] ${
                          isCooldown
                            ? "text-[var(--mark-missed-fg)]"
                            : "text-[var(--ink-primary)]"
                        }`}
                      >
                        <span>{k.maskedKey}</span>
                        <span className="text-[var(--ink-muted)]">
                          {isCooldown
                            ? `cooldown ${cooldownSec}s${k.cooldownReason ? ` (${k.cooldownReason})` : ""}`
                            : "ready"}
                        </span>
                      </span>
                    );
                  })}
                </div>
              ) : null}

              {usage.byModel.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                        <th className="py-1.5 pr-3 font-medium">Model</th>
                        <th className="px-2 py-1.5 font-medium text-right">Calls</th>
                        <th className="px-2 py-1.5 font-medium text-right">Tokens</th>
                        <th className="pl-2 py-1.5 font-medium text-right">Est. USD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {usage.byModel.map((m) => (
                        <tr key={m.modelUsed}>
                          <td className="py-1.5 pr-3 font-mono text-[var(--ink-primary)]">
                            {m.modelUsed}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums text-[var(--ink-secondary)]">
                            {m.requests}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums text-[var(--ink-secondary)]">
                            {formatNumber(m.inputTokens + m.outputTokens)}
                          </td>
                          <td className="pl-2 py-1.5 text-right font-mono tabular-nums text-[var(--ink-primary)]">
                            {formatUsd(m.estimatedUsd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-[var(--ink-muted)]">
                  No AI grading calls logged this month yet. Paper 1 MCQ checks are always free.
                </p>
              )}
            </>
          ) : null}
        </section>

        {/* Subject Manager */}
        <SubjectManager />

        {/* Student Profile & Exam Target */}
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Calendar className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
              <div>
                <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
                  Exam Target &amp; Study Goals
                </h3>
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  {profile.study_level} &middot; {profile.exam_series}
                  {daysUntilExam !== null ? ` (${daysUntilExam} days left)` : ""} &middot; Target Grade{" "}
                  {profile.target_grade} &middot; {profile.daily_question_goal} questions/day
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setProfileOpen(true)}
                className="text-xs"
              >
                Edit Setup
              </Button>
              <Link to="/onboarding">
                <Button type="button" variant="default" size="sm" className="text-xs">
                  Recalibrate Onboarding
                </Button>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 border-t border-[var(--border-hairline)] pt-3 text-xs">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                Syllabus
              </span>
              <p className="mt-0.5 font-medium text-[var(--ink-primary)] truncate">
                {getSyllabusById(profile.syllabus).name}
              </p>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                City &amp; Exam Zone
              </span>
              <p className="mt-0.5 font-medium text-[var(--ink-primary)] truncate">
                {profile.city ? `${profile.city} (${profile.exam_zone})` : profile.exam_zone}
              </p>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                School / Centre
              </span>
              <p className="mt-0.5 font-medium text-[var(--ink-primary)] truncate">
                {profile.school || "Not set"}
              </p>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                Exam Window
              </span>
              <p className="mt-0.5 font-mono text-[11px] text-[var(--ink-primary)]">
                {profile.exam_date || "TBD"}
                {profile.exam_window_end ? ` → ${profile.exam_window_end}` : ""}
              </p>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                Registration Deadline
              </span>
              <p className="mt-0.5 font-mono text-[11px] text-[var(--ink-primary)]">
                {profile.registration_deadline || "TBD"}
              </p>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                Results Release
              </span>
              <p className="mt-0.5 font-mono text-[11px] text-[var(--ink-primary)]">
                {profile.results_date || "TBD"}
              </p>
            </div>
          </div>
        </div>

        {/* Visual Theme */}
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Sliders className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
              <div>
                <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
                  Workspace Appearance
                </h3>
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  Switch between Paper Desk (Light) and Obsidian Studio (Dark)
                </p>
              </div>
            </div>
            <ThemeToggle showLabel variant="outline" />
          </div>
        </div>
      </div>

      <OnboardingModal
        open={profileOpen}
        onOpenChange={setProfileOpen}
        userId={user?.id}
        defaultName={user?.fullName}
        initialProfile={profile}
        existingSubjects={[]}
        onCompleted={(next) => setProfile(next)}
      />
    </div>
  );
}
