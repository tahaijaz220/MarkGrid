import { apiClient } from "./apiClient.ts";
import { getStorageAdapter } from "./storageAdapter.ts";

export type StudyLevel = "AS Level" | "A2 Level" | "Full A-Level";
export type TargetGrade = "A*" | "A" | "B" | "C" | "D" | "E";
export type PreferredInputMode = "canvas" | "photo" | "typed";

export interface StudentProfile {
  display_name: string;
  study_level: StudyLevel;
  exam_series: string;
  exam_date: string | null;
  target_grade: TargetGrade;
  daily_question_goal: number;
  weekly_paper_goal: number;
  preferred_input_mode: PreferredInputMode;
  onboarding_completed: boolean;
  city: string;
  exam_zone: string;
  syllabus: string;
  school: string;
  exam_window_end: string | null;
  registration_deadline: string | null;
  results_date: string | null;
  selected_subject_codes: string[];
}

export const EXAM_SERIES_PRESETS: Array<{ label: string; defaultDate: string }> = [
  { label: "Feb/March 2027", defaultDate: "2027-02-15" },
  { label: "May/June 2027", defaultDate: "2027-05-03" },
  { label: "Oct/Nov 2027", defaultDate: "2027-10-04" },
  { label: "May/June 2028", defaultDate: "2028-05-01" },
];

export const DEFAULT_STUDENT_PROFILE: StudentProfile = {
  display_name: "",
  study_level: "Full A-Level",
  exam_series: "May/June 2027",
  exam_date: "2027-05-03",
  target_grade: "A*",
  daily_question_goal: 10,
  weekly_paper_goal: 3,
  preferred_input_mode: "canvas",
  onboarding_completed: false,
  city: "",
  exam_zone: "Zone 4",
  syllabus: "caie-alevel",
  school: "",
  exam_window_end: "2027-06-11",
  registration_deadline: "2027-02-21",
  results_date: "2027-08-12",
  selected_subject_codes: ["9709", "9702"],
};

function profileStorageKey(userId?: string | null): string {
  return `markgrid.student.profile.${userId || "local"}`;
}

export async function loadCachedProfile(userId?: string | null): Promise<StudentProfile | null> {
  try {
    const raw = await getStorageAdapter().getItem(profileStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StudentProfile>;
    return { ...DEFAULT_STUDENT_PROFILE, ...parsed };
  } catch {
    return null;
  }
}

export async function saveCachedProfile(
  profile: StudentProfile,
  userId?: string | null,
): Promise<void> {
  try {
    await getStorageAdapter().setItem(profileStorageKey(userId), JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

export async function fetchStudentProfile(userId?: string | null): Promise<StudentProfile> {
  if (!userId) {
    return (await loadCachedProfile(null)) ?? DEFAULT_STUDENT_PROFILE;
  }

  try {
    const res = await apiClient.get<{ profile: StudentProfile }>("/api/profile");
    const merged = { ...DEFAULT_STUDENT_PROFILE, ...res.profile };
    await saveCachedProfile(merged, userId);
    return merged;
  } catch {
    return (await loadCachedProfile(userId)) ?? DEFAULT_STUDENT_PROFILE;
  }
}

export async function saveStudentProfile(
  profile: StudentProfile,
  userId?: string | null,
): Promise<StudentProfile> {
  await saveCachedProfile(profile, userId);
  if (!userId) {
    return profile;
  }

  try {
    const res = await apiClient.put<{ profile: StudentProfile }>("/api/profile", profile);
    const merged = { ...DEFAULT_STUDENT_PROFILE, ...res.profile };
    await saveCachedProfile(merged, userId);
    return merged;
  } catch {
    return profile;
  }
}

export function computeDaysUntilExam(examDate: string | null): number | null {
  if (!examDate) return null;
  const target = new Date(`${examDate}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffMs = target.getTime() - todayMidnight.getTime();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}
