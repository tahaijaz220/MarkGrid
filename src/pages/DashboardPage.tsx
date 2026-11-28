import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  FileCheck2,
  PenTool,
  RotateCcw,
  SlidersHorizontal,
  Target,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { SubjectManager, type SubjectItem } from "@/components/subjects/SubjectManager.tsx";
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
import { GAP_LABELS, type GapCategory } from "@/components/review/types.ts";

interface RecentAttemptItem {
  id: string;
  paper_id: string;
  status: string;
  total_score?: number | null;
  max_score: number;
  predicted_grade?: string | null;
  submitted_at?: string | null;
}

interface RecentPaperItem {
  id: string;
  paper_code: string;
}

interface DashboardAnalyticsSnippet {
  summary: {
    gradedAttemptsCount: number;
    averagePct: number;
    totalMarksLost: number;
    dominantGapCategory: GapCategory;
  };
  weakestTopics: Array<{
    topicTag: string;
    subjectCode: string;
    questionsCount: number;
    accuracyPct: number;
    marksLost: number;
  }>;
}

interface RedemptionSummarySnippet {
  summary: {
    dueCount: number;
    activeCount: number;
    masteredCount: number;
  };
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function DashboardPage() {
  const { user, openSignIn } = useAuth();
  const [telemetry, setTelemetry] = useState<{
    userId: string;
    recentAttempts: RecentAttemptItem[];
    paperCodeMap: Map<string, string>;
    papersCount: number;
    analytics: DashboardAnalyticsSnippet | null;
    redemption: RedemptionSummarySnippet | null;
    subjects: SubjectItem[];
  } | null>(null);

  const [profileState, setProfileState] = useState<{
    key: string | null;
    profile: StudentProfile;
  }>({ key: null, profile: DEFAULT_STUDENT_PROFILE });
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  const profileKey = user?.id ?? "anon";
  const profile = profileState.profile;
  const profileLoaded = profileState.key === profileKey;

  const activeTelemetry = user && telemetry?.userId === user.id ? telemetry : null;
  const recentAttempts = activeTelemetry?.recentAttempts ?? [];
  const paperCodeMap = activeTelemetry?.paperCodeMap ?? new Map<string, string>();
  const papersCount = activeTelemetry?.papersCount ?? 0;
  const analytics = activeTelemetry?.analytics ?? null;
  const redemption = activeTelemetry?.redemption ?? null;
  const subjects = activeTelemetry?.subjects ?? [];

  // Load student profile & auto-open onboarding once for first-time signed-in users
  useEffect(() => {
    let cancelled = false;

    fetchStudentProfile(user?.id)
      .then((loaded) => {
        if (cancelled) return;
        setProfileState({ key: profileKey, profile: loaded });
        if (user && !loaded.onboarding_completed) {
          setOnboardingOpen(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProfileState((prev) => ({ key: profileKey, profile: prev.profile }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [profileKey, user]);

  // Load live study telemetry when signed in
  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;
    Promise.all([
      apiClient.get<{ attempts: RecentAttemptItem[] }>("/api/attempts?status=graded").catch(() => ({ attempts: [] })),
      apiClient.get<{ papers: RecentPaperItem[] }>("/api/papers").catch(() => ({ papers: [] })),
      apiClient.get<DashboardAnalyticsSnippet>("/api/analytics?subject=all").catch(() => null),
      apiClient.get<RedemptionSummarySnippet>("/api/redemption").catch(() => null),
      apiClient.get<{ subjects: SubjectItem[] }>("/api/subjects").catch(() => ({ subjects: [] })),
    ]).then(([attRes, papRes, analyticsRes, redemptionRes, subRes]) => {
      if (cancelled) return;
      setTelemetry({
        userId: user.id,
        recentAttempts: (attRes.attempts ?? []).slice(0, 4),
        papersCount: (papRes.papers ?? []).length,
        paperCodeMap: new Map((papRes.papers ?? []).map((p) => [p.id, p.paper_code])),
        analytics: analyticsRes,
        redemption: redemptionRes,
        subjects: subRes.subjects ?? [],
      });
    });

    return () => {
      cancelled = true;
    };
  }, [user]);

  const daysUntilExam = useMemo(
    () => computeDaysUntilExam(profile.exam_date),
    [profile.exam_date],
  );

  const questionsSolved = useMemo(() => {
    if (!analytics?.weakestTopics) return 0;
    return analytics.weakestTopics.reduce((sum, topic) => sum + topic.questionsCount, 0);
  }, [analytics]);

  const weakestTopic = analytics?.weakestTopics?.[0] ?? null;
  const studentDisplayName =
    profile.display_name.trim() || user?.fullName?.split(" ")[0] || "";
  const syllabusEntry = useMemo(
    () => getSyllabusById(profile.syllabus),
    [profile.syllabus],
  );

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Personalized Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
            {syllabusEntry.shortName} &middot; {profile.study_level} &middot; {profile.exam_series}
            {profile.city ? ` · ${profile.city}` : ""}
            {profile.school ? ` · ${profile.school}` : ""}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">
            {studentDisplayName
              ? `${getTimeGreeting()}, ${studentDisplayName}`
              : "MarkGrid Workspace"}
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            {syllabusEntry.name} past paper solving, red-pen grading, and gap diagnostics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOnboardingOpen(true)}
            className="gap-1.5 text-xs"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.5} />
            Personalize
          </Button>
          <Link to="/onboarding">
            <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-xs">
              Recalibrate Setup
            </Button>
          </Link>
          <Link to="/solve">
            <Button variant="outline" size="sm" className="gap-1.5 text-xs">
              <PenTool className="h-3.5 w-3.5" strokeWidth={1.5} />
              Solve Paper
            </Button>
          </Link>
          <Link to="/papers">
            <Button variant="default" size="sm" className="gap-1.5 text-xs">
              Past Papers
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            </Button>
          </Link>
        </div>
      </div>

      {/* Onboarding CTA Banner if not completed */}
      {profileLoaded && !profile.onboarding_completed && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-[var(--ink-primary)]">
              Finish your student setup in 30 seconds
            </p>
            <p className="text-xs text-[var(--ink-secondary)]">
              Set your Cambridge exam date, target grade, and subjects to track your daily countdown and readiness.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => setOnboardingOpen(true)}
            className="shrink-0 gap-1.5 text-xs"
          >
            Start Setup
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Button>
        </div>
      )}

      {/* Personalized Exam Countdown & Study Analytics Strip */}
      <section aria-label="Study Overview" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Days Till Exam */}
        <button
          type="button"
          onClick={() => setOnboardingOpen(true)}
          className="text-left rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)] transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span>Days Till Exam</span>
            <Calendar className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} />
          </div>
          <div
            data-testid="days-until-exam"
            className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--ink-primary)]"
          >
            {daysUntilExam !== null ? `${daysUntilExam}d` : "Set date"}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
            <span className="truncate">{profile.exam_series}</span>
            <Badge variant="outline" className="font-mono text-[10px]">
              Target {profile.target_grade}
            </Badge>
          </div>
          {(profile.city || profile.school || profile.syllabus) && (
            <p className="mt-1.5 truncate text-[10px] text-[var(--ink-muted)]">
              {[syllabusEntry.shortName, profile.city, profile.school]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </button>

        {/* Questions Solved */}
        <Link
          to="/analytics"
          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)] transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span>Questions Solved</span>
            <CheckCircle2 className="h-4 w-4 text-[var(--mark-earned-fg)]" strokeWidth={1.5} />
          </div>
          <div
            data-testid="questions-solved-count"
            className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--ink-primary)]"
          >
            {questionsSolved}
          </div>
          <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
            Daily goal: {profile.daily_question_goal}/day
          </p>
        </Link>

        {/* Mean Accuracy & Papers Graded */}
        <Link
          to="/analytics"
          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)] transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span>Mean Accuracy</span>
            <TrendingUp className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
            {analytics ? `${analytics.summary.averagePct}%` : "—"}
          </div>
          <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
            {analytics?.summary.gradedAttemptsCount ?? 0} graded &middot; {papersCount} in library
          </p>
        </Link>

        {/* Redemption Queue */}
        <Link
          to="/redemption"
          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)] transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span>Redemption Due</span>
            <RotateCcw className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[var(--ink-primary)]">
            {redemption ? redemption.summary.dueCount : 0}
          </div>
          <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
            {redemption ? `${redemption.summary.masteredCount} mastered` : "Spaced repetition"}
          </p>
        </Link>
      </section>

      {/* Weakest Topic / Primary Gap Focus Banner */}
      {user && weakestTopic ? (
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
              <Target className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[var(--ink-primary)]">
                  Priority Focus: {weakestTopic.topicTag}
                </span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {weakestTopic.subjectCode} &middot; {weakestTopic.accuracyPct}% accuracy
                </Badge>
                {analytics?.summary.dominantGapCategory &&
                  analytics.summary.dominantGapCategory !== "none" && (
                    <Badge variant="secondary" className="text-[10px]">
                      Primary gap: {GAP_LABELS[analytics.summary.dominantGapCategory]}
                    </Badge>
                  )}
              </div>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                {weakestTopic.marksLost} marks lost across {weakestTopic.questionsCount} graded question
                {weakestTopic.questionsCount === 1 ? "" : "s"}. Review these in your Mistake Vault.
              </p>
            </div>
          </div>

          <Link
            to={`/vault?subject=${encodeURIComponent(weakestTopic.subjectCode)}&topic=${encodeURIComponent(weakestTopic.topicTag)}`}
            className="shrink-0"
          >
            <Button variant="outline" size="sm" className="text-xs gap-1.5">
              Review Topic Mistakes
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            </Button>
          </Link>
        </section>
      ) : !user ? (
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-[var(--ink-primary)]">
              Sign in to track your live Cambridge analytics
            </p>
            <p className="text-xs text-[var(--ink-secondary)]">
              Sync solved questions, predicted grades, Mistake Vault entries, and Redemption Queue across devices.
            </p>
          </div>
          <Button type="button" size="sm" onClick={openSignIn} className="shrink-0 text-xs">
            Sign In
          </Button>
        </section>
      ) : null}

      {/* Recent Graded Scripts */}
      {recentAttempts.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Recent Graded Scripts
            </h2>
            <Link
              to="/review"
              className="text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors"
            >
              View all →
            </Link>
          </div>
          <div className="divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            {recentAttempts.map((att) => (
              <div
                key={att.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <FileCheck2 className="h-4 w-4 text-[var(--mark-earned-fg)]" strokeWidth={1.5} />
                  <span className="font-mono font-semibold text-[var(--ink-primary)]">
                    {paperCodeMap.get(att.paper_id) ?? "Past Paper"}
                  </span>
                  <span className="font-mono tabular-nums text-[var(--ink-secondary)]">
                    {att.total_score ?? 0}/{att.max_score}
                  </span>
                  {att.predicted_grade && (
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {att.predicted_grade}
                    </Badge>
                  )}
                </div>

                <Link to={`/review/${att.id}`}>
                  <Button variant="outline" size="sm" className="h-7 px-2.5 text-[11px]">
                    Open Red-Pen Review
                  </Button>
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Cambridge Subjects */}
      <SubjectManager />

      {/* Student Onboarding / Personalization Dialog */}
      <OnboardingModal
        open={onboardingOpen}
        onOpenChange={setOnboardingOpen}
        userId={user?.id}
        defaultName={user?.fullName}
        initialProfile={profile}
        existingSubjects={subjects}
        onCompleted={(next) => {
          setProfileState({ key: profileKey, profile: next });
          if (user) {
            apiClient
              .get<{ subjects: SubjectItem[] }>("/api/subjects")
              .then((res) =>
                setTelemetry((prev) =>
                  prev && prev.userId === user.id
                    ? { ...prev, subjects: res.subjects ?? [] }
                    : prev,
                ),
              )
              .catch(() => {});
          }
        }}
      />
    </div>
  );
}
