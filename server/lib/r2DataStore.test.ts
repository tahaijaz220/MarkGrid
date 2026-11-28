import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as r2Client from "./r2Client.js";
import { readR2Json, writeR2Json, shouldUseR2Persistence, userDbKey } from "./r2DataStore.js";

describe("Cloudflare R2 JSON Data Store", () => {
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it("uses user-scoped private keys under ${userId}/db/", () => {
    expect(userDbKey("user_123", "subjects.json")).toBe("user_123/db/subjects.json");
    expect(userDbKey("user_123", "questions/p1.json")).toBe("user_123/db/questions/p1.json");
  });

  it("reads and writes JSON documents via R2 when active outside test mode", async () => {
    process.env.NODE_ENV = "production";
    vi.spyOn(r2Client, "isR2Configured").mockReturnValue(true);
    const putSpy = vi.spyOn(r2Client, "r2PutObject").mockResolvedValue(undefined);
    const getSpy = vi.spyOn(r2Client, "r2GetObject").mockResolvedValue({
      bytes: new TextEncoder().encode(JSON.stringify([{ code: "9702" }])),
      contentType: "application/json",
      contentLength: 17,
      status: 200,
    });

    expect(shouldUseR2Persistence()).toBe(true);

    await writeR2Json("user_abc/db/subjects.json", [{ code: "9702" }]);
    expect(putSpy).toHaveBeenCalledWith(
      "user_abc/db/subjects.json",
      JSON.stringify([{ code: "9702" }]),
      "application/json",
    );

    const loaded = await readR2Json<Array<{ code: string }>>("user_abc/db/subjects.json", []);
    expect(getSpy).toHaveBeenCalledWith("user_abc/db/subjects.json");
    expect(loaded).toEqual([{ code: "9702" }]);
  });
});
