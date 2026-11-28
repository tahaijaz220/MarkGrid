import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  SlidersHorizontal,
  Target,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx";
import { apiClient } from "@/lib/apiClient.ts";
import { useTheme } from "@/theme/ThemeContext.tsx";
import {
  computeDaysUntilExam,
  EXAM_SERIES_PRESETS,
  saveStudentProfile,
  type PreferredInputMode,
  type StudentProfile,
  type StudyLevel,
  type TargetGrade,
} from "@/lib/studentProfile.ts";
import type { SubjectItem } from "@/components/subjects/SubjectManager.tsx";

const CAMBRIDGE_SUBJECT_CATALOG = [
  { code: "9709", name: "Mathematics", topics: ["Pure Mathematics 1 (P1)", "Pure Mathematics 3 (P3)", "Mechanics (P4)", "Probability & Statistics 1 (P5)"] },
  { code: "9702", name: "Physics", topics: ["Kinematics & Dynamics", "Waves & Superposition", "Electricity & D.C. circuits", "Electric & Magnetic fields", "Quantum physics"] },
  { code: "9618", name: "Computer Science", topics: ["Theory Fundamentals (P1)", "Problem-solving & Programming (P2)", "Advanced Theory (P3)", "Further Programming (P4)"] },
  { code: "9701", name: "Chemistry", topics: ["Stoichiometry & Energetics", "Equilibria & Kinetics", "Inorganic Chemistry", "Organic Chemistry", "Analysis"] },
  { code: "9700", name: "Biology", topics: ["Cell structure", "Enzymes & Membranes", "Genetics & Inheritance", "Homeostasis & Coordination"] },
  { code: "9231", name: "Further Mathematics", topics: ["Further Pure 1", "Further Pure 2", "Further Mechanics", "Further Statistics"] },
  { code: "9706", name: "Accounting", topics: ["Financial Accounting", "Cost & Management Accounting", "Partnership Accounts"] },
  { code: "9708", name: "Economics", topics: ["Price System & Microeconomy", "Macroeconomy & Trade"] },
  { code: "9609", name: "Business", topics: ["Business & Environment", "Marketing & Operations", "Finance & Strategy"] },
  { code: "9990", name: "Psychology", topics: ["Research Methods", "Biological & Cognitive", "Clinical & Consumer"] },
  { code: "9699", name: "Sociology", topics: ["Socialisation & Identity", "Education & Stratification"] },
];

interface OnboardingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId?: string | null;
  defaultName?: string | null;
  initialProfile: StudentProfile;
  existingSubjects: SubjectItem[];
  onCompleted: (profile: StudentProfile) => void;
}

export function OnboardingModal({
  open,
  onOpenChange,
  userId,
  defaultName,
  initialProfile,
  existingSubjects,
  onCompleted,
}: OnboardingModalProps) {
  const { theme, setTheme } = useTheme();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [saving, setSaving] = useState(false);

  const [displayName, setDisplayName] = useState(
    initialProfile.display_name || defaultName || "",
  );
  const [studyLevel, setStudyLevel] = useState<StudyLevel>(initialProfile.study_level);
  const [examSeries, setExamSeries] = useState(initialProfile.exam_series);
  const [examDate, setExamDate] = useState(initialProfile.exam_date || "2027-05-03");
  const [targetGrade, setTargetGrade] = useState<TargetGrade>(initialProfile.target_grade);
  const [dailyGoal, setDailyGoal] = useState<number>(initialProfile.daily_question_goal);
  const [weeklyGoal, setWeeklyGoal] = useState<number>(initialProfile.weekly_paper_goal);
  const [preferredMode, setPreferredMode] = useState<PreferredInputMode>(
    initialProfile.preferred_input_mode,
  );

  const [selectedCodes, setSelectedCodes] = useState<string[]>(() => {
    if (existingSubjects.length > 0) {
      return existingSubjects.map((s) => s.code);
    }
    return ["9709", "9702"];
  });

  useEffect(() => {
    if (open) {
      setStep(1);
      setDisplayName(initialProfile.display_name || defaultName || "");
      setStudyLevel(initialProfile.study_level);
      setExamSeries(initialProfile.exam_series);
      setExamDate(initialProfile.exam_date || "2027-05-03");
      setTargetGrade(initialProfile.target_grade);
      setDailyGoal(initialProfile.daily_question_goal);
      setWeeklyGoal(initialProfile.weekly_paper_goal);
      setPreferredMode(initialProfile.preferred_input_mode);
      if (existingSubjects.length > 0) {
        setSelectedCodes(existingSubjects.map((s) => s.code));
      }
    }
  }, [open, initialProfile, defaultName, existingSubjects]);

  const toggleSubject = (code: string) => {
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  };

  const daysRemaining = computeDaysUntilExam(examDate);

  const handleSave = async (skip = false) => {
    setSaving(true);
    try {
      const nextProfile: StudentProfile = {
        display_name: displayName.trim(),
        study_level: studyLevel,
        exam_series: examSeries,
        exam_date: examDate || null,
        target_grade: targetGrade,
        daily_question_goal: dailyGoal,
        weekly_paper_goal: weeklyGoal,
        preferred_input_mode: preferredMode,
        onboarding_completed: true,
      };

      // Provision newly selected Cambridge subjects when signed in
      if (!skip && userId && selectedCodes.length > 0) {
        const existingCodeSet = new Set(existingSubjects.map((s) => s.code));
        const toCreate = CAMBRIDGE_SUBJECT_CATALOG.filter(
          (item) => selectedCodes.includes(item.code) && !existingCodeSet.has(item.code),
        );
        await Promise.allSettled(
          toCreate.map((sub) =>
            apiClient.post("/api/subjects", {
              code: sub.code,
              name: sub.name,
              syllabus_topics: sub.topics,
            }),
          ),
        );
      }

      const saved = await saveStudentProfile(nextProfile, userId);
      onCompleted(saved);
      onOpenChange(false);
      if (!skip) {
        toast.success("Workspace personalized for your Cambridge exam target");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save preferences");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between pr-6">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
              <DialogTitle>Personalize Your Study Workspace</DialogTitle>
            </div>
            <Badge variant="outline" className="font-mono text-[10px]">
              Step {step} / 3
            </Badge>
          </div>
          <DialogDescription>
            Configure your exam countdown, Cambridge subjects, and daily solving goals.
          </DialogDescription>
        </DialogHeader>

        {/* Step Indicator Strip */}
        <div className="grid grid-cols-3 gap-1.5 pt-1">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`h-1 rounded-full transition-colors ${
                step >= idx ? "bg-[var(--btn-primary-bg)]" : "bg-[var(--bg-elevated)]"
              }`}
            />
          ))}
        </div>

        {/* STEP 1: IDENTITY & EXAM COUNTDOWN */}
        {step === 1 && (
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--ink-secondary)]">
                Preferred Name
              </label>
              <Input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Alex"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--ink-secondary)]">
                Cambridge Level
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(["AS Level", "A2 Level", "Full A-Level"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setStudyLevel(lvl)}
                    className={`min-h-[40px] rounded-md border px-2.5 text-xs font-medium transition-colors ${
                      studyLevel === lvl
                        ? "border-[var(--ink-primary)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--ink-secondary)]">
                  Target Exam Series
                </label>
                <select
                  aria-label="Target Exam Series"
                  value={examSeries}
                  onChange={(e) => {
                    const nextLabel = e.target.value;
                    setExamSeries(nextLabel);
                    const preset = EXAM_SERIES_PRESETS.find((p) => p.label === nextLabel);
                    if (preset) setExamDate(preset.defaultDate);
                  }}
                  className="h-9 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--ink-primary)]"
                >
                  {EXAM_SERIES_PRESETS.map((p) => (
                    <option key={p.label} value={p.label}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--ink-secondary)]">
                  First Exam Date
                </label>
                <Input
                  type="date"
                  aria-label="First Exam Date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            {daysRemaining !== null && (
              <div className="flex items-center justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2.5 text-xs">
                <span className="flex items-center gap-2 text-[var(--ink-secondary)]">
                  <Calendar className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Countdown preview</span>
                </span>
                <span className="font-mono font-semibold tabular-nums text-[var(--ink-primary)]">
                  {daysRemaining} days until {examSeries}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void handleSave(true)}
                disabled={saving}
                className="text-xs text-[var(--ink-muted)]"
              >
                Skip for now
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setStep(2)}
                className="gap-1.5 text-xs"
              >
                Next: Subjects
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Button>
            </div>
          </div>
        )}

        {/* STEP 2: SUBJECTS */}
        {step === 2 && (
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]">
                <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Select your active Cambridge A-Level subjects</span>
              </div>
              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                {selectedCodes.length} selected
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
              {CAMBRIDGE_SUBJECT_CATALOG.map((sub) => {
                const selected = selectedCodes.includes(sub.code);
                return (
                  <button
                    key={sub.code}
                    type="button"
                    onClick={() => toggleSubject(sub.code)}
                    className={`flex items-center justify-between rounded-md border px-3 py-2.5 text-left text-xs transition-colors ${
                      selected
                        ? "border-[var(--ink-primary)] bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] font-semibold">
                        {sub.code}
                      </span>
                      <span className="truncate font-medium">{sub.name}</span>
                    </div>
                    {selected && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-[var(--mark-earned-fg)]" strokeWidth={2} />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setStep(1)}
                className="gap-1.5 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
                Back
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setStep(3)}
                className="gap-1.5 text-xs"
              >
                Next: Targets
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Button>
            </div>
          </div>
        )}

        {/* STEP 3: TARGETS & PREFERENCES */}
        {step === 3 && (
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]">
                <Target className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Target Cambridge Grade</span>
              </label>
              <div className="grid grid-cols-4 gap-2">
                {(["A*", "A", "B", "C"] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setTargetGrade(g)}
                    className={`min-h-[40px] rounded-md border font-mono text-xs font-semibold transition-colors ${
                      targetGrade === g
                        ? "border-[var(--ink-primary)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--ink-secondary)]">
                  Daily Questions Goal
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[5, 10, 15, 20].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setDailyGoal(num)}
                      className={`h-9 rounded-md border font-mono text-xs transition-colors ${
                        dailyGoal === num
                          ? "border-[var(--ink-primary)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] font-semibold"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--ink-secondary)]">
                  Weekly Papers Goal
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 5].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setWeeklyGoal(num)}
                      className={`h-9 rounded-md border font-mono text-xs transition-colors ${
                        weeklyGoal === num
                          ? "border-[var(--ink-primary)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] font-semibold"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--ink-secondary)]">
                  Preferred Answering Mode
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "canvas", label: "Stylus" },
                      { id: "photo", label: "Photo" },
                      { id: "typed", label: "Typed" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPreferredMode(m.id)}
                      className={`h-9 rounded-md border text-xs transition-colors ${
                        preferredMode === m.id
                          ? "border-[var(--ink-primary)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] font-semibold"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--ink-secondary)]">
                  Workspace Theme
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTheme("light")}
                    className={`h-9 rounded-md border text-xs transition-colors ${
                      theme === "light"
                        ? "border-[var(--ink-primary)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] font-semibold"
                        : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    Paper Desk
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme("dark")}
                    className={`h-9 rounded-md border text-xs transition-colors ${
                      theme === "dark"
                        ? "border-[var(--ink-primary)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] font-semibold"
                        : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    Obsidian Studio
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setStep(2)}
                className="gap-1.5 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
                Back
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={saving}
                onClick={() => void handleSave(false)}
                className="gap-1.5 text-xs"
              >
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                {saving ? "Saving..." : "Finish Setup"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
