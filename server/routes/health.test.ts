import { describe, it, expect } from "vitest";
import { app } from "../app.js";

describe("Health & Base API Routes", () => {
  it("GET /api/health returns 200 with status ok and ISO timestamp", async () => {
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);

    const data = (await res.json()) as { status: string; timestamp: string };
    expect(data.status).toBe("ok");
    expect(typeof data.timestamp).toBe("string");
    expect(new Date(data.timestamp).toISOString()).toBe(data.timestamp);
  });

  it("GET /api/unknown-route returns structured 404 error envelope", async () => {
    const res = await app.request("/api/unknown-route");
    expect(res.status).toBe(404);

    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error).toBeDefined();
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.message).toContain("GET /api/unknown-route");
  });
});
