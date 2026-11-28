import { Hono } from "hono";
import { z } from "zod";
import { authMiddleware, getAuthenticatedUser, type AuthContext } from "../middleware/auth.js";
import {
  readR2Json,
  shouldUseR2Persistence,
  userDbKey,
  writeR2Json,
} from "../lib/r2DataStore.js";

export interface StudentProfileRecord {
  user_id: string;
  display_name: string;
  study_level: "AS Level" | "A2 Level" | "Full A-Level";
  exam_series: string;
  exam_date: string | null;
  target_grade: "A*" | "A" | "B" | "C" | "D" | "E";
  daily_question_goal: number;
  weekly_paper_goal: number;
  preferred_input_mode: "canvas" | "photo" | "typed";
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
}

export const devProfilesStore = new Map<string, StudentProfileRecord>();

const UpdateProfileSchema = z.object({
  display_name: z.string().trim().max(80).default(""),
  study_level: z.enum(["AS Level", "A2 Level", "Full A-Level"]).default("Full A-Level"),
  exam_series: z.string().trim().min(1).max(60).default("May/June 2027"),
  exam_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  target_grade: z.enum(["A*", "A", "B", "C", "D", "E"]).default("A*"),
  daily_question_goal: z.number().int().min(1).max(100).default(10),
  weekly_paper_goal: z.number().int().min(1).max(30).default(3),
  preferred_input_mode: z.enum(["canvas", "photo", "typed"]).default("canvas"),
  onboarding_completed: z.boolean().default(true),
});

function buildDefaultProfile(userId: string): StudentProfileRecord {
  const now = new Date().toISOString();
  return {
    user_id: userId,
    display_name: "",
    study_level: "Full A-Level",
    exam_series: "May/June 2027",
    exam_date: "2027-05-03",
    target_grade: "A*",
    daily_question_goal: 10,
    weekly_paper_goal: 3,
    preferred_input_mode: "canvas",
    onboarding_completed: false,
    created_at: now,
    updated_at: now,
  };
}

export const profileRoutes = new Hono<AuthContext>();

profileRoutes.use("*", authMiddleware);

/**
 * GET /api/profile
 * Returns the authenticated student's personalized profile & exam target from R2.
 */
profileRoutes.get("/", async (c) => {
  const user = getAuthenticatedUser(c);

  if (shouldUseR2Persistence()) {
    const profile = await readR2Json<StudentProfileRecord>(
      userDbKey(user.id, "profile.json"),
      buildDefaultProfile(user.id),
    );
    devProfilesStore.set(user.id, profile);
    return c.json({ profile });
  }

  return c.json({
    profile: devProfilesStore.get(user.id) ?? buildDefaultProfile(user.id),
  });
});

/**
 * PUT /api/profile
 * Saves the authenticated student's onboarding preferences and exam goals to R2.
 */
profileRoutes.put("/", async (c) => {
  const user = getAuthenticatedUser(c);
  const rawBody = await c.req.json();
  const parsed = UpdateProfileSchema.parse(rawBody);
  const now = new Date().toISOString();

  const existing = shouldUseR2Persistence()
    ? await readR2Json<StudentProfileRecord | null>(userDbKey(user.id, "profile.json"), null)
    : devProfilesStore.get(user.id) ?? null;

  const saved: StudentProfileRecord = {
    user_id: user.id,
    display_name: parsed.display_name,
    study_level: parsed.study_level,
    exam_series: parsed.exam_series,
    exam_date: parsed.exam_date ?? null,
    target_grade: parsed.target_grade,
    daily_question_goal: parsed.daily_question_goal,
    weekly_paper_goal: parsed.weekly_paper_goal,
    preferred_input_mode: parsed.preferred_input_mode,
    onboarding_completed: parsed.onboarding_completed,
    created_at: existing?.created_at ?? now,
    updated_at: now,
  };

  devProfilesStore.set(user.id, saved);
  await writeR2Json(userDbKey(user.id, "profile.json"), saved);

  return c.json({ profile: saved });
});
