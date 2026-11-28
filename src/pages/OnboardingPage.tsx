import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  FileCheck2,
  Globe2,
  GraduationCap,
  MapPin,
  Search,
  Sparkles,
  Target,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { ThemeToggle } from "@/components/ThemeToggle.tsx";
import { useAuth } from "@/contexts/AuthContext.tsx";
import { apiClient } from "@/lib/apiClient.ts";
import {
  DEFAULT_STUDENT_PROFILE,
  fetchStudentProfile,
  saveStudentProfile,
  type PreferredInputMode,
  type StudentProfile,
  type StudyLevel,
  type TargetGrade,
} from "@/lib/studentProfile.ts";
import {
  CITY_CATALOG,
  SYLLABUS_CATALOG,
  calculateExamSessionDates,
  getEligibleExamSessions,
  getSchoolsForCity,
  getSyllabusById,
  resolveExamZoneForCity,
  type SyllabusId,
} from "../../shared/examSchedule.ts";

const QUICK_PICK_CITIES = [
  "Lahore",
  "Karachi",
  "Dubai",
  "London",
  "Singapore",
  "Mumbai",
  "Riyadh",
  "Toronto",
];

const STEP_META = [
  { id: 1 as const, label: "City & School", short: "Location" },
  { id: 2 as const, label: "Syllabus & Subjects", short: "Curriculum" },
  { id: 3 as const, label: "Exam Session & Targets", short: "Schedule" },
];

function formatReadableDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function OnboardingPage({
  onCompleted,
}: {
  onCompleted?: (profile: StudentProfile) => void;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [saving, setSaving] = useState(false);
  const [pointer, setPointer] = useState({ x: 50, y: 24 });

  const defaultNameFromAuth =
    user?.fullName?.trim() || (user?.email ? user.email.split("@")[0] ?? "" : "");

  const [displayName, setDisplayName] = useState(defaultNameFromAuth);
  const [city, setCity] = useState("");
  const [cityDropdownOpen, setCityDropdownOpen] = useState(false);
  const [school, setSchool] = useState("");

  const [syllabus, setSyllabus] = useState<SyllabusId>("caie-alevel");
  const [studyLevel, setStudyLevel] = useState<StudyLevel>("Full A-Level");
  const [selectedCodes, setSelectedCodes] = useState<string[]>(["9709", "9702"]);

  const [examSession, setExamSession] = useState<string>("");
  const [customExamDateOverride, setCustomExamDateOverride] = useState<{
    session: string;
    date: string;
  } | null>(null);
  const [targetGrade, setTargetGrade] = useState<TargetGrade>("A*");
  const [dailyGoal, setDailyGoal] = useState<number>(10);
  const [weeklyGoalOverride, setWeeklyGoalOverride] = useState<number | null>(null);
  const [preferredMode, setPreferredMode] = useState<PreferredInputMode>("canvas");

  const [existingSubjectCodes, setExistingSubjectCodes] = useState<string[]>([]);

  // Hydrate existing profile & subjects if user revisits /onboarding
  useEffect(() => {
    let active = true;
    void fetchStudentProfile(user?.id).then((loaded) => {
      if (!active) return;
      if (loaded.display_name) setDisplayName(loaded.display_name);
      else if (defaultNameFromAuth) setDisplayName(defaultNameFromAuth);
      if (loaded.city) setCity(loaded.city);
      if (loaded.school) setSchool(loaded.school);
      if (loaded.syllabus) {
        const entry = getSyllabusById(loaded.syllabus);
        setSyllabus(entry.id);
      }
      if (loaded.study_level) setStudyLevel(loaded.study_level);
      if (loaded.selected_subject_codes && loaded.selected_subject_codes.length > 0) {
        setSelectedCodes(loaded.selected_subject_codes);
      }
      if (loaded.exam_series) setExamSession(loaded.exam_series);
      if (loaded.target_grade) setTargetGrade(loaded.target_grade);
      if (loaded.daily_question_goal) setDailyGoal(loaded.daily_question_goal);
      if (loaded.weekly_paper_goal && loaded.onboarding_completed) {
        setWeeklyGoalOverride(loaded.weekly_paper_goal);
      }
      if (loaded.preferred_input_mode) setPreferredMode(loaded.preferred_input_mode);
    });

    if (user?.id) {
      void apiClient
        .get<{ subjects: Array<{ code: string }> }>("/api/subjects")
        .then((res) => {
          if (!active) return;
          setExistingSubjectCodes((res.subjects ?? []).map((s) => s.code));
        })
        .catch(() => {
          // ignore pre-fetch error
        });
    }

    return () => {
      active = false;
    };
  }, [user?.id, defaultNameFromAuth]);

  const zoneInfo = useMemo(() => resolveExamZoneForCity(city), [city]);
  const schoolSuggestions = useMemo(() => getSchoolsForCity(city), [city]);
  const currentSyllabus = useMemo(() => getSyllabusById(syllabus), [syllabus]);

  const filteredCities = useMemo(() => {
    const q = city.trim().toLowerCase();
    if (!q) return CITY_CATALOG;
    return CITY_CATALOG.filter(
      (c) =>
        c.city.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q) ||
        c.examZone.toLowerCase().includes(q),
    );
  }, [city]);

  const eligibleSessions = useMemo(
    () => getEligibleExamSessions({ syllabusId: syllabus, city }),
    [syllabus, city],
  );

  const calculatedSession = useMemo(
    () =>
      calculateExamSessionDates({
        syllabusId: syllabus,
        city,
        examSession: examSession || undefined,
      }),
    [syllabus, city, examSession],
  );

  const handleSelectSyllabus = (nextId: SyllabusId) => {
    setSyllabus(nextId);
    const nextEntry = getSyllabusById(nextId);
    const validCodes = new Set(nextEntry.subjects.map((s) => s.code));
    setSelectedCodes((prev) => {
      const kept = prev.filter((c) => validCodes.has(c));
      if (kept.length > 0) return kept;
      return nextEntry.subjects.slice(0, 2).map((s) => s.code);
    });
  };

  const toggleSubject = (code: string) => {
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  };

  const effectiveExamDate =
    customExamDateOverride?.session === calculatedSession.sessionLabel
      ? customExamDateOverride.date
      : calculatedSession.examStartDate;
  const effectiveWeeklyGoal = weeklyGoalOverride ?? calculatedSession.recommendedWeeklyPapers;

  const handleCompleteSetup = async () => {
    setSaving(true);
    try {
      const nextProfile: StudentProfile = {
        ...DEFAULT_STUDENT_PROFILE,
        display_name: displayName.trim() || defaultNameFromAuth || "Candidate",
        study_level: studyLevel,
        exam_series: calculatedSession.sessionLabel,
        exam_date: effectiveExamDate || null,
        target_grade: targetGrade,
        daily_question_goal: dailyGoal,
        weekly_paper_goal: effectiveWeeklyGoal,
        preferred_input_mode: preferredMode,
        onboarding_completed: true,
        city: city.trim(),
        exam_zone: calculatedSession.zoneLabel,
        syllabus: currentSyllabus.id,
        school: school.trim() || "Private Candidate",
        exam_window_end: calculatedSession.examEndDate,
        registration_deadline: calculatedSession.registrationDeadline,
        results_date: calculatedSession.resultsReleaseDate,
        selected_subject_codes: selectedCodes,
      };

      if (user?.id && selectedCodes.length > 0) {
        let currentCodes = existingSubjectCodes;
        if (currentCodes.length === 0) {
          try {
            const res = await apiClient.get<{ subjects: Array<{ code: string }> }>("/api/subjects");
            currentCodes = (res.subjects ?? []).map((s) => s.code);
          } catch {
            // proceed with empty existing set if fetch fails
          }
        }
        const existingSet = new Set(currentCodes);
        const toCreate = currentSyllabus.subjects.filter(
          (sub) => selectedCodes.includes(sub.code) && !existingSet.has(sub.code),
        );
        if (toCreate.length > 0) {
          await Promise.allSettled(
            toCreate.map((sub) =>
              apiClient.post("/api/subjects", {
                code: sub.code,
                name: sub.name,
                syllabus_topics: sub.syllabus_topics,
              }),
            ),
          );
        }
      }

      const saved = await saveStudentProfile(nextProfile, user?.id);
      onCompleted?.(saved);
      toast.success(
        `Workspace calibrated for ${currentSyllabus.shortName} · ${calculatedSession.sessionLabel}`,
      );
      void navigate("/");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save onboarding setup");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setPointer({
            x: Math.round(((e.clientX - rect.left) / rect.width) * 100),
            y: Math.round(((e.clientY - rect.top) / rect.height) * 100),
          });
        }
      }}
      className="relative min-h-screen w-full overflow-x-hidden bg-[var(--bg-canvas)] text-[var(--ink-primary)] selection:bg-[var(--btn-primary-bg)] selection:text-[var(--btn-primary-fg)]"
    >
      {/* Pointer-reactive architectural drafting grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-[0.45]"
        style={{
          backgroundImage:
            "linear-gradient(to right, var(--border-hairline) 1px, transparent 1px), linear-gradient(to bottom, var(--border-hairline) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
          maskImage: `radial-gradient(620px circle at ${pointer.x}% ${pointer.y}%, black 0%, rgba(0,0,0,0.35) 45%, transparent 80%)`,
          WebkitMaskImage: `radial-gradient(620px circle at ${pointer.x}% ${pointer.y}%, black 0%, rgba(0,0,0,0.35) 45%, transparent 80%)`,
        }}
      />

      {/* Top Studio Header */}
      <header className="relative z-10 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] font-mono text-xs font-bold tracking-tight">
              MG
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-semibold tracking-tight">MarkGrid Studio</span>
              <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                CANDIDATE CALIBRATION
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              data-testid="signed-in-student-badge"
              className="hidden sm:flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] text-[var(--ink-secondary)]"
            >
              <User className="h-3 w-3 text-[var(--mark-earned-fg)]" strokeWidth={1.75} />
              <span className="max-w-[160px] truncate font-medium">
                {user?.fullName || user?.email || "Studio Session"}
              </span>
            </div>
            <ThemeToggle variant="outline" />
          </div>
        </div>
      </header>

      {/* Main Centered Studio Container */}
      <main className="relative z-10 mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
        {/* Stepper Header */}
        <div className="mb-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--mark-earned-fg)]">
                Step {step} of 3 · {STEP_META[step - 1]?.short}
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
                {STEP_META[step - 1]?.label}
              </h1>
            </div>
            <Badge variant="outline" className="font-mono text-[11px]">
              {zoneInfo.zone} · {zoneInfo.variant}
            </Badge>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-2">
            {STEP_META.map((item) => {
              const active = step === item.id;
              const completed = step > item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id <= step) setStep(item.id);
                  }}
                  className={`group flex items-center gap-2 rounded-lg border px-3 py-2 text-left transition-all ${
                    active
                      ? "border-[var(--ink-primary)] bg-[var(--bg-surface)] shadow-xs"
                      : completed
                        ? "border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] text-[var(--ink-primary)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-surface)]/60 text-[var(--ink-muted)]"
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold ${
                      active
                        ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
                        : completed
                          ? "bg-[var(--mark-earned-fg)] text-white"
                          : "bg-[var(--bg-elevated)] text-[var(--ink-muted)]"
                    }`}
                  >
                    {completed ? <Check className="h-3 w-3" strokeWidth={2.5} /> : item.id}
                  </span>
                  <span className="truncate text-xs font-medium">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step Content Card */}
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-xs sm:p-7">
          {/* STEP 1: CITY & SCHOOL */}
          {step === 1 && (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <label
                  htmlFor="onboarding-preferred-name"
                  className="text-xs font-medium text-[var(--ink-secondary)]"
                >
                  Preferred Name
                </label>
                <Input
                  id="onboarding-preferred-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Amina Khan"
                  className="h-10 text-sm"
                />
              </div>

              {/* City Selector */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="onboarding-city-input"
                    className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]"
                  >
                    <MapPin className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Exam City</span>
                  </label>
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                    Auto-resolves administrative zone & variant
                  </span>
                </div>

                {/* Curated quick picks */}
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PICK_CITIES.map((quickCity) => {
                    const isSelected = city.trim().toLowerCase() === quickCity.toLowerCase();
                    return (
                      <button
                        key={quickCity}
                        type="button"
                        onClick={() => {
                          setCity(quickCity);
                          setCityDropdownOpen(false);
                        }}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                          isSelected
                            ? "border-[var(--ink-primary)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        {quickCity}
                      </button>
                    );
                  })}
                </div>

                {/* Live searchable city input + dropdown */}
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]"
                    strokeWidth={1.5}
                  />
                  <Input
                    id="onboarding-city-input"
                    aria-label="Exam City"
                    value={city}
                    onFocus={() => setCityDropdownOpen(true)}
                    onBlur={() => {
                      setTimeout(() => setCityDropdownOpen(false), 120);
                    }}
                    onChange={(e) => {
                      setCity(e.target.value);
                      setCityDropdownOpen(true);
                    }}
                    placeholder="Search city (e.g. Lahore, London, Mumbai) or type custom city..."
                    className="h-10 pl-9 text-sm"
                  />

                  {cityDropdownOpen && filteredCities.length > 0 && (
                    <div className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 shadow-md">
                      {filteredCities.slice(0, 8).map((item) => (
                        <button
                          key={item.city}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setCity(item.city);
                            setCityDropdownOpen(false);
                          }}
                          className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs hover:bg-[var(--bg-elevated)]"
                        >
                          <span>
                            <span className="font-medium text-[var(--ink-primary)]">
                              {item.city}
                            </span>{" "}
                            <span className="text-[var(--ink-muted)]">· {item.country}</span>
                          </span>
                          <span className="font-mono text-[10px] text-[var(--ink-secondary)]">
                            {item.examZone} · {item.recommendedVariant}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Live Exam Zone Resolution Banner */}
                <div
                  data-testid="exam-zone-preview"
                  className="flex flex-col gap-1.5 rounded-lg border border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] px-3.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-2">
                    <Globe2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--mark-earned-fg)]"
                      strokeWidth={1.75}
                    />
                    <div>
                      <div className="font-semibold text-[var(--ink-primary)]">
                        {zoneInfo.zone} · {zoneInfo.variant}
                      </div>
                      <p className="text-[11px] text-[var(--ink-secondary)]">
                        {zoneInfo.regionNote}
                      </p>
                    </div>
                  </div>
                  {zoneInfo.matchedCity?.isIndiaFebMarchEligible && (
                    <Badge
                      variant="outline"
                      className="w-fit shrink-0 border-[var(--mark-earned-border)] font-mono text-[10px] text-[var(--mark-earned-fg)]"
                    >
                      Feb/March Eligible
                    </Badge>
                  )}
                </div>
              </div>

              {/* School Selector */}
              <div className="space-y-2.5">
                <label
                  htmlFor="onboarding-school-input"
                  className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]"
                >
                  <Building2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>School / Examination Centre</span>
                </label>

                <div className="flex flex-wrap gap-1.5">
                  {schoolSuggestions.map((suggested) => {
                    const active = school.trim().toLowerCase() === suggested.toLowerCase();
                    return (
                      <button
                        key={suggested}
                        type="button"
                        onClick={() => setSchool(suggested)}
                        className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                          active
                            ? "border-[var(--ink-primary)] bg-[var(--btn-primary-bg)] font-medium text-[var(--btn-primary-fg)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        {suggested}
                      </button>
                    );
                  })}
                </div>

                <Input
                  id="onboarding-school-input"
                  aria-label="School or Institution"
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                  placeholder="Select a suggested school above or type your school name..."
                  className="h-10 text-sm"
                />
              </div>

              <div className="flex items-center justify-end border-t border-[var(--border-hairline)] pt-4">
                <Button
                  type="button"
                  onClick={() => setStep(2)}
                  className="gap-2 text-xs font-medium"
                >
                  Next: Syllabus & Subjects
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 2: SYLLABUS & SUBJECTS */}
          {step === 2 && (
            <div className="space-y-6">
              <div className="space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]">
                  <GraduationCap className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Examination Board & Syllabus</span>
                </label>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {SYLLABUS_CATALOG.map((entry) => {
                    const selected = syllabus === entry.id;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => handleSelectSyllabus(entry.id)}
                        className={`flex flex-col items-start rounded-lg border p-3.5 text-left transition-all ${
                          selected
                            ? "border-[var(--ink-primary)] bg-[var(--bg-elevated)] ring-1 ring-[var(--ink-primary)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--ink-primary)]">
                            {entry.name}
                          </span>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {entry.board}
                          </Badge>
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                          {entry.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-[var(--ink-secondary)]">
                  Study Level
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["AS Level", "A2 Level", "Full A-Level"] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setStudyLevel(lvl)}
                      className={`min-h-[40px] rounded-md border px-3 text-xs font-medium transition-colors ${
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

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]">
                    <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Select your {currentSyllabus.shortName} subjects</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                    {selectedCodes.length} selected
                  </span>
                </div>

                <div className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {currentSyllabus.subjects.map((sub) => {
                    const selected = selectedCodes.includes(sub.code);
                    return (
                      <button
                        key={sub.code}
                        type="button"
                        onClick={() => toggleSubject(sub.code)}
                        className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-xs transition-colors ${
                          selected
                            ? "border-[var(--ink-primary)] bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] font-semibold">
                              {sub.code}
                            </span>
                            <span className="truncate font-medium">{sub.name}</span>
                          </div>
                          <p className="mt-0.5 truncate text-[10px] text-[var(--ink-muted)]">
                            {sub.syllabus_topics.length} syllabus units
                          </p>
                        </div>
                        {selected && (
                          <Check
                            className="h-4 w-4 shrink-0 text-[var(--mark-earned-fg)]"
                            strokeWidth={2}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStep(1)}
                  className="gap-1.5 text-xs"
                >
                  <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Back
                </Button>
                <Button
                  type="button"
                  onClick={() => setStep(3)}
                  className="gap-1.5 text-xs font-medium"
                >
                  Next: Exam Session & Targets
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 3: EXAM SESSION, AUTO DATE CALCULATION & TARGETS */}
          {step === 3 && (
            <div className="space-y-6">
              {/* Eligible Exam Sessions */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]">
                    <Calendar className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Target Exam Session ({currentSyllabus.shortName})</span>
                  </label>
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                    {zoneInfo.zone}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {eligibleSessions.slice(0, 6).map((sess) => {
                    const isSelected =
                      calculatedSession.sessionLabel.toLowerCase() ===
                      sess.sessionLabel.toLowerCase();
                    return (
                      <button
                        key={sess.sessionLabel}
                        type="button"
                        onClick={() => setExamSession(sess.sessionLabel)}
                        className={`flex flex-col items-start rounded-lg border p-3 text-left transition-all ${
                          isSelected
                            ? "border-[var(--ink-primary)] bg-[var(--bg-elevated)] ring-1 ring-[var(--ink-primary)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-[var(--ink-primary)]">
                            {sess.sessionLabel}
                          </span>
                          {sess.isRecommended && (
                            <Badge
                              variant="outline"
                              className="border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] font-mono text-[9px] text-[var(--mark-earned-fg)]"
                            >
                              Recommended
                            </Badge>
                          )}
                        </div>
                        <span className="mt-1 font-mono text-[11px] text-[var(--ink-secondary)]">
                          {sess.daysUntilExam}d away · {sess.weeksUntilExam}w
                        </span>
                        <span className="mt-1 line-clamp-2 text-[10px] text-[var(--ink-muted)]">
                          {sess.availabilityNote}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Automatic Exam Date Calculation Panel */}
              <div
                data-testid="calculated-dates-panel"
                className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)]/70 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                  <div className="flex items-center gap-2">
                    <Sparkles
                      className="h-4 w-4 text-[var(--mark-earned-fg)]"
                      strokeWidth={1.75}
                    />
                    <div>
                      <h2 className="text-xs font-semibold text-[var(--ink-primary)]">
                        Auto-Calculated {calculatedSession.sessionLabel} Schedule
                      </h2>
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        {calculatedSession.zoneLabel} · {calculatedSession.recommendedVariant}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="outline"
                      data-testid="countdown-summary"
                      className="font-mono text-[11px] font-semibold text-[var(--ink-primary)]"
                    >
                      <Clock className="mr-1 h-3 w-3" />
                      {calculatedSession.daysUntilExam} days ({calculatedSession.weeksUntilExam}{" "}
                      weeks)
                    </Badge>
                    <Badge
                      variant="outline"
                      data-testid="recommended-pace-badge"
                      className="border-[var(--mark-partial-border)] bg-[var(--mark-partial-bg)] font-mono text-[11px] text-[var(--mark-partial-fg)]"
                    >
                      {calculatedSession.recommendedWeeklyPapers} papers/wk pace
                    </Badge>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
                    <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                      Exam Window
                    </span>
                    <p
                      data-testid="calc-exam-window"
                      className="mt-1 font-mono text-xs font-semibold text-[var(--ink-primary)]"
                    >
                      {formatReadableDate(calculatedSession.examStartDate)} –{" "}
                      {formatReadableDate(calculatedSession.examEndDate)}
                    </p>
                  </div>

                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
                    <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                      Registration & Late Entry
                    </span>
                    <p
                      data-testid="calc-registration-deadline"
                      className="mt-1 font-mono text-xs font-semibold text-[var(--ink-primary)]"
                    >
                      {formatReadableDate(calculatedSession.registrationDeadline)}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                      Late: {formatReadableDate(calculatedSession.lateEntryDeadline)}
                    </p>
                  </div>

                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
                    <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                      Mock Readiness & Results
                    </span>
                    <p
                      data-testid="calc-mock-readiness"
                      className="mt-1 font-mono text-xs font-semibold text-[var(--mark-earned-fg)]"
                    >
                      Mock: {formatReadableDate(calculatedSession.mockReadinessDate)}
                    </p>
                    <p
                      data-testid="calc-results-date"
                      className="mt-0.5 font-mono text-[10px] text-[var(--ink-muted)]"
                    >
                      Results: {formatReadableDate(calculatedSession.resultsReleaseDate)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                  <label
                    htmlFor="fine-tune-exam-date"
                    className="flex items-center gap-1.5 text-[11px] text-[var(--ink-secondary)]"
                  >
                    <Compass className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Optional: Fine-tune your first paper date</span>
                  </label>
                  <Input
                    id="fine-tune-exam-date"
                    aria-label="First Exam Date"
                    type="date"
                    value={effectiveExamDate}
                    onChange={(e) =>
                      setCustomExamDateOverride({
                        session: calculatedSession.sessionLabel,
                        date: e.target.value,
                      })
                    }
                    className="h-8 w-full font-mono text-xs sm:w-44"
                  />
                </div>
              </div>

              {/* Targets & Answering Mode */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]">
                    <Target className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Target Grade</span>
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(["A*", "A", "B", "C"] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setTargetGrade(g)}
                        className={`h-9 rounded-md border font-mono text-xs font-semibold transition-colors ${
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

                <div className="space-y-1.5">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]">
                    <FileCheck2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Preferred Answering Mode</span>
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
                            ? "border-[var(--ink-primary)] bg-[var(--btn-primary-bg)] font-semibold text-[var(--btn-primary-fg)]"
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
                    Daily Question Goal
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[5, 10, 15, 20].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setDailyGoal(num)}
                        className={`h-9 rounded-md border font-mono text-xs transition-colors ${
                          dailyGoal === num
                            ? "border-[var(--ink-primary)] bg-[var(--btn-primary-bg)] font-semibold text-[var(--btn-primary-fg)]"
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
                    Weekly Paper Goal
                  </label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 5, 6].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setWeeklyGoalOverride(num)}
                        className={`h-9 rounded-md border font-mono text-xs transition-colors ${
                          effectiveWeeklyGoal === num
                            ? "border-[var(--ink-primary)] bg-[var(--btn-primary-bg)] font-semibold text-[var(--btn-primary-fg)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStep(2)}
                  className="gap-1.5 text-xs"
                >
                  <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Back
                </Button>
                <Button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleCompleteSetup()}
                  className="gap-2 text-xs font-semibold"
                >
                  <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                  {saving ? "Calibrating Studio..." : "Complete Setup"}
                </Button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
