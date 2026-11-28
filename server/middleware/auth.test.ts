import { describe, it, expect, vi, beforeEach } from "vitest";
import { verifyToken } from "@clerk/backend";
import { app } from "../app.js";

vi.mock("@clerk/backend", () => ({
  verifyToken: vi.fn(),
}));

describe("Auth Middleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.CLERK_SECRET_KEY;
  });

  it("rejects unauthenticated requests to protected routes with 401", async () => {
    const res = await app.request("/api/storage/presign-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("UNAUTHORIZED");
    expect(body.error.message).toContain("Missing or malformed Authorization header");
  });

  it("rejects invalid test tokens with 401", async () => {
    const res = await app.request("/api/storage/presign-upload", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer test-token-invalid",
      },
      body: JSON.stringify({}),
    });

    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("accepts valid test tokens and authenticates user", async () => {
    const res = await app.request("/api/subjects", {
      method: "GET",
      headers: {
        Authorization: "Bearer test-token-user-alex",
      },
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { subjects: unknown[] };
    expect(Array.isArray(body.subjects)).toBe(true);
  });

  it("verifies Clerk Bearer JWTs and sets Clerk user_id on context", async () => {
    process.env.CLERK_SECRET_KEY = "sk_test_dummy_secret";
    vi.mocked(verifyToken).mockResolvedValueOnce({
      sub: "user_clerk_123",
      email: "student@example.com",
    } as never);

    const res = await app.request("/api/subjects", {
      method: "GET",
      headers: {
        Authorization: "Bearer clerk-jwt-sample",
      },
    });

    expect(res.status).toBe(200);
    expect(verifyToken).toHaveBeenCalledWith("clerk-jwt-sample", {
      secretKey: "sk_test_dummy_secret",
    });
  });

  it("rejects invalid Clerk JWTs with 401", async () => {
    process.env.CLERK_SECRET_KEY = "sk_test_dummy_secret";
    vi.mocked(verifyToken).mockRejectedValueOnce(new Error("JWT expired"));

    const res = await app.request("/api/subjects", {
      method: "GET",
      headers: {
        Authorization: "Bearer expired-clerk-jwt",
      },
    });

    expect(res.status).toBe(401);
  });
});
