import { describe, it, expect, beforeEach } from "vitest";
import {
  getStorageAdapter,
  getAuthToken,
  setAuthToken,
  removeAuthToken,
} from "./storageAdapter.ts";

describe("storageAdapter", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("stores, retrieves, and removes items", async () => {
    const adapter = getStorageAdapter();
    expect(await adapter.getItem("test_key")).toBeNull();

    await adapter.setItem("test_key", "test_val");
    expect(await adapter.getItem("test_key")).toBe("test_val");

    await adapter.removeItem("test_key");
    expect(await adapter.getItem("test_key")).toBeNull();
  });

  it("manages auth bearer tokens", async () => {
    expect(await getAuthToken()).toBeNull();

    await setAuthToken("mock-jwt-token-xyz");
    expect(await getAuthToken()).toBe("mock-jwt-token-xyz");

    await removeAuthToken();
    expect(await getAuthToken()).toBeNull();
  });
});
