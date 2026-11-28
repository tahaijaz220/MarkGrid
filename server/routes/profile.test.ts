import { describe, it, expect, beforeEach } from "vitest";
import { app } from "../app.js";
import { devProfilesStore } from "./profile.js";

describe("Student Profile & Onboarding API (/api/profile)", () => {
  const token = "Bearer test-token-user-onboarding-student";

  beforeEach(() => {
    devProfilesStore.clear();
  });

  it("returns default uncompleted profile on initial GET /api/profile", async () => {
    const res = await app.request("/api/profile", {
      method: "GET",
      headers: { Authorization: token },
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      profile: { onboarding_completed: boolean; target_grade: string };
    };
    expect(body.profile.onboarding_completed).toBe(false);
    expect(body.profile.target_grade).toBe("A*");
  });

  it("persists student onboarding preferences on PUT /api/profile", async () => {
    const putRes = await app.request("/api/profile", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: token,
      },
      body: JSON.stringify({
        display_name: "Mekael",
        study_level: "A2 Level",
        exam_series: "May/June 2027",
        exam_date: "2027-05-03",
        target_grade: "A*",
        daily_question_goal: 15,
        weekly_paper_goal: 4,
        preferred_input_mode: "canvas",
        onboarding_completed: true,
      }),
    });

    expect(putRes.status).toBe(200);
    const saved = (await putRes.json()) as {
      profile: { display_name: string; daily_question_goal: number; onboarding_completed: boolean };
    };
    expect(saved.profile.display_name).toBe("Mekael");
    expect(saved.profile.daily_question_goal).toBe(15);
    expect(saved.profile.onboarding_completed).toBe(true);
  });
});
