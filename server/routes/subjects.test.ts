import { describe, it, expect } from "vitest";
import { app } from "../app.js";

describe("Subject Routes & Templates", () => {
  const token = "Bearer test-token-user-charlie";

  it("returns 401 when unauthenticated", async () => {
    const res = await app.request("/api/subjects");
    expect(res.status).toBe(401);
  });

  it("allows authenticated user to create, list, and delete a subject", async () => {
    // 1. Create subject
    const createRes = await app.request("/api/subjects", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: token,
      },
      body: JSON.stringify({
        code: "9709",
        name: "A-Level Mathematics",
        syllabus_topics: ["Pure 1", "Pure 3", "Mechanics", "Stats 1"],
      }),
    });

    expect(createRes.status).toBe(201);
    const createData = (await createRes.json()) as { subject: { id: string; code: string; name: string } };
    expect(createData.subject.code).toBe("9709");
    const subjectId = createData.subject.id;

    // 2. List subjects
    const listRes = await app.request("/api/subjects", {
      method: "GET",
      headers: { Authorization: token },
    });
    expect(listRes.status).toBe(200);
    const listData = (await listRes.json()) as { subjects: Array<{ id: string; code: string }> };
    expect(listData.subjects.some((s) => s.id === subjectId)).toBe(true);

    // 3. Delete subject
    const deleteRes = await app.request(`/api/subjects/${subjectId}`, {
      method: "DELETE",
      headers: { Authorization: token },
    });
    expect(deleteRes.status).toBe(200);

    // 4. Verify deleted
    const listAfterRes = await app.request("/api/subjects", {
      method: "GET",
      headers: { Authorization: token },
    });
    const listAfterData = (await listAfterRes.json()) as { subjects: Array<{ id: string }> };
    expect(listAfterData.subjects.some((s) => s.id === subjectId)).toBe(false);
  });

  it("installs 1-click Cambridge A-Level templates (9709, 9702, 9618, 9701)", async () => {
    const tmplToken = "Bearer test-token-user-templates-user";
    const res = await app.request("/api/subjects/templates", {
      method: "POST",
      headers: { Authorization: tmplToken },
    });

    expect(res.status).toBe(200);
    const data = (await res.json()) as { subjects: Array<{ code: string; name: string }> };
    expect(data.subjects.length).toBeGreaterThanOrEqual(4);

    const codes = data.subjects.map((s) => s.code);
    expect(codes).toContain("9709");
    expect(codes).toContain("9702");
    expect(codes).toContain("9618");
    expect(codes).toContain("9701");
  });
});
