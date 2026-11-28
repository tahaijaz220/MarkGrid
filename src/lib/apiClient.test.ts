import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { apiClient, ApiClientError } from "./apiClient.ts";
import { setAuthToken, removeAuthToken } from "./storageAdapter.ts";

describe("apiClient", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    await removeAuthToken();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("makes GET request and returns JSON", async () => {
    const mockData = { status: "ok", timestamp: "2026-11-24T00:00:00.000Z" };
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => mockData,
    });

    const result = await apiClient.get<{ status: string }>("/api/health");
    expect(result).toEqual(mockData);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "/api/health",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("attaches Authorization header when auth token exists", async () => {
    await setAuthToken("test-jwt-token-123");

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({ user: "test" }),
    });

    await apiClient.get("/api/user");
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "/api/user",
      expect.objectContaining({
        headers: expect.any(Headers),
      }),
    );

    const callHeaders = (globalThis.fetch as unknown as { mock: { calls: Array<[string, RequestInit]> } }).mock.calls[0]?.[1]?.headers as Headers;
    expect(callHeaders.get("Authorization")).toBe("Bearer test-jwt-token-123");
  });

  it("throws ApiClientError with structured envelope on 4xx/5xx", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({
        error: { code: "NOT_FOUND", message: "Resource missing" },
      }),
    });

    await expect(apiClient.get("/api/missing")).rejects.toThrowError(ApiClientError);

    try {
      await apiClient.get("/api/missing");
    } catch (err) {
      const apiErr = err as ApiClientError;
      expect(apiErr.status).toBe(404);
      expect(apiErr.code).toBe("NOT_FOUND");
      expect(apiErr.message).toBe("Resource missing");
    }
  });
});
