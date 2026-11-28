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
      profile: {
        onboarding_completed: boolean;
        target_grade: string;
        city: string;
        exam_zone: string;
        syllabus: string;
        school: string;
        exam_window_end: string | null;
        registration_deadline: string | null;
        results_date: string | null;
        selected_subject_codes: string[];
      };
    };
    expect(body.profile.onboarding_completed).toBe(false);
    expect(body.profile.target_grade).toBe("A*");
    expect(body.profile.city).toBe("");
    expect(body.profile.exam_zone).toBe("Zone 4");
    expect(body.profile.syllabus).toBe("caie-alevel");
    expect(body.profile.school).toBe("");
    expect(body.profile.exam_window_end).toBe("2027-06-11");
    expect(body.profile.registration_deadline).toBe("2027-02-21");
    expect(body.profile.results_date).toBe("2027-08-12");
    expect(body.profile.selected_subject_codes).toEqual(["9709", "9702"]);
  });

  it("persists student onboarding preferences on PUT /api/profile with backward compatibility", async () => {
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
      profile: {
        display_name: string;
        daily_question_goal: number;
        onboarding_completed: boolean;
        exam_zone: string;
        syllabus: string;
        selected_subject_codes: string[];
      };
    };
    expect(saved.profile.display_name).toBe("Mekael");
    expect(saved.profile.daily_question_goal).toBe(15);
    expect(saved.profile.onboarding_completed).toBe(true);
    expect(saved.profile.exam_zone).toBe("Zone 4");
    expect(saved.profile.syllabus).toBe("caie-alevel");
    expect(saved.profile.selected_subject_codes).toEqual(["9709", "9702"]);
  });

  it("persists extended city, exam_zone, syllabus, school, and session dates on PUT /api/profile", async () => {
    const putRes = await app.request("/api/profile", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: token,
      },
      body: JSON.stringify({
        display_name: "Aisha",
        study_level: "AS Level",
        exam_series: "Oct/Nov 2027",
        exam_date: "2027-10-04",
        target_grade: "A",
        daily_question_goal: 12,
        weekly_paper_goal: 3,
        preferred_input_mode: "typed",
        onboarding_completed: true,
        city: "Singapore",
        exam_zone: "Zone 5",
        syllabus: "caie-alevel",
        school: "Raffles Institution",
        exam_window_end: "2027-11-13",
        registration_deadline: "2027-07-28",
        results_date: "2028-01-10",
        selected_subject_codes: ["9709", "9702", "9618"],
      }),
    });

    expect(putRes.status).toBe(200);
    const saved = (await putRes.json()) as {
      profile: {
        city: string;
        exam_zone: string;
        syllabus: string;
        school: string;
        exam_window_end: string | null;
        registration_deadline: string | null;
        results_date: string | null;
        selected_subject_codes: string[];
      };
    };
    expect(saved.profile.city).toBe("Singapore");
    expect(saved.profile.exam_zone).toBe("Zone 5");
    expect(saved.profile.syllabus).toBe("caie-alevel");
    expect(saved.profile.school).toBe("Raffles Institution");
    expect(saved.profile.exam_window_end).toBe("2027-11-13");
    expect(saved.profile.registration_deadline).toBe("2027-07-28");
    expect(saved.profile.results_date).toBe("2028-01-10");
    expect(saved.profile.selected_subject_codes).toEqual(["9709", "9702", "9618"]);

    const getRes = await app.request("/api/profile", {
      method: "GET",
      headers: { Authorization: token },
    });
    expect(getRes.status).toBe(200);
    const fetched = (await getRes.json()) as {
      profile: { city: string; school: string; selected_subject_codes: string[] };
    };
    expect(fetched.profile.city).toBe("Singapore");
    expect(fetched.profile.school).toBe("Raffles Institution");
    expect(fetched.profile.selected_subject_codes).toEqual(["9709", "9702", "9618"]);
  });
});
