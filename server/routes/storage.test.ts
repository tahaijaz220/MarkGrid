import { describe, it, expect } from "vitest";
import { app } from "../app.js";

describe("Cloudflare R2 Storage Broker Routes", () => {
  const user1Token = "Bearer test-token-user-student1";
  const user2Token = "Bearer test-token-user-student2";

  it("rejects unauthenticated calls with 401", async () => {
    const res = await app.request("/api/storage/presign-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mimeType: "application/pdf",
        fileSize: 1024,
        fileType: "qp",
      }),
    });

    expect(res.status).toBe(401);
  });

  it("validates MIME type and rejects unsupported formats with 400", async () => {
    const res = await app.request("/api/storage/presign-upload", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: user1Token,
      },
      body: JSON.stringify({
        mimeType: "text/plain",
        fileSize: 1024,
        fileType: "qp",
      }),
    });

    expect(res.status).toBe(400);
  });

  it("enforces max file size limits (PDF <= 25MB, image <= 5MB)", async () => {
    // 26 MB PDF (exceeds 25 MB limit)
    const resLargePdf = await app.request("/api/storage/presign-upload", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: user1Token,
      },
      body: JSON.stringify({
        mimeType: "application/pdf",
        fileSize: 26 * 1024 * 1024,
        fileType: "qp",
      }),
    });
    expect(resLargePdf.status).toBe(400);
    const bodyPdf = (await resLargePdf.json()) as { error: { code: string } };
    expect(bodyPdf.error.code).toBe("FILE_TOO_LARGE");

    // 6 MB image (exceeds 5 MB limit)
    const resLargeImg = await app.request("/api/storage/presign-upload", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: user1Token,
      },
      body: JSON.stringify({
        mimeType: "image/webp",
        fileSize: 6 * 1024 * 1024,
        fileType: "answer",
      }),
    });
    expect(resLargeImg.status).toBe(400);
    const bodyImg = (await resLargeImg.json()) as { error: { code: string } };
    expect(bodyImg.error.code).toBe("FILE_TOO_LARGE");
  });

  it("generates 5-minute PUT presigned URL with server-enforced objectKey structure", async () => {
    const res = await app.request("/api/storage/presign-upload", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: user1Token,
      },
      body: JSON.stringify({
        mimeType: "application/pdf",
        fileSize: 2 * 1024 * 1024,
        fileType: "qp",
        paperId: "paper-9702-s26",
      }),
    });

    expect(res.status).toBe(200);
    const data = (await res.json()) as { uploadUrl: string; objectKey: string };
    expect(data.uploadUrl).toBeDefined();
    expect(typeof data.uploadUrl).toBe("string");
    // Must start with userId and follow pattern: ${userId}/papers/${paperId}/qp.pdf
    expect(data.objectKey).toBe("student1/papers/paper-9702-s26/qp.pdf");
  });

  it("CRITICAL: cross-user objectKey access returns 403 Forbidden on presign-read", async () => {
    // student2 attempts to access student1's objectKey
    const res = await app.request("/api/storage/presign-read", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: user2Token,
      },
      body: JSON.stringify({
        objectKey: "student1/papers/paper-9702-s26/qp.pdf",
      }),
    });

    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("FORBIDDEN");
    expect(body.error.message).toContain("Cross-user objectKey access is prohibited");
  });

  it("CRITICAL: cross-user objectKey deletion returns 403 Forbidden", async () => {
    // student2 attempts to delete student1's objectKey
    const res = await app.request("/api/storage/object", {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: user2Token,
      },
      body: JSON.stringify({
        objectKey: "student1/papers/paper-9702-s26/qp.pdf",
      }),
    });

    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("FORBIDDEN");
  });

  it("allows owner to generate presign-read for their own files", async () => {
    const res = await app.request("/api/storage/presign-read", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: user1Token,
      },
      body: JSON.stringify({
        objectKey: "student1/papers/paper-9702-s26/qp.pdf",
      }),
    });

    expect(res.status).toBe(200);
    const data = (await res.json()) as { downloadUrl: string };
    expect(data.downloadUrl).toBeDefined();
    expect(typeof data.downloadUrl).toBe("string");
  });

  it("handles local dev-upload and dev-download when R2 is unconfigured", async () => {
    const testKey = "student1/papers/test-doc.pdf";
    const putRes = await app.request(`/api/storage/dev-upload?key=${encodeURIComponent(testKey)}&mime=application/pdf`, {
      method: "PUT",
      body: new Uint8Array([1, 2, 3, 4]),
    });
    expect(putRes.status).toBe(200);

    const getRes = await app.request(`/api/storage/dev-download?key=${encodeURIComponent(testKey)}`);
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("Content-Type")).toBe("application/pdf");
    const bytes = new Uint8Array(await getRes.arrayBuffer());
    expect(bytes).toEqual(new Uint8Array([1, 2, 3, 4]));
  });

  it("defaults bucket to 'lockedin' and lists owner-scoped objects via GET /api/storage/objects", async () => {
    const res = await app.request("/api/storage/objects", {
      headers: { Authorization: user1Token },
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      bucket: string;
      objects: Array<{ key: string; size: number }>;
    };
    expect(body.bucket).toBe("lockedin");
    expect(body.objects.some((o) => o.key === "student1/papers/test-doc.pdf")).toBe(true);
  });
});
