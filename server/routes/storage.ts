import { Hono } from "hono";
import { z } from "zod";
import { PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { authMiddleware, getAuthenticatedUser, type AuthContext } from "../middleware/auth.js";
import {
  getR2Client,
  getR2BucketName,
  isR2Configured,
  isR2S3Configured,
  isR2GatewayConfigured,
  r2ListObjects,
  r2GetObject,
  r2PutObject,
  r2DeleteObject,
  signProxyToken,
  verifyProxyToken,
} from "../lib/r2Client.js";
import { formatErrorEnvelope } from "../lib/errors.js";

export const storageRoutes = new Hono<AuthContext>();

// In-memory binary cache for local development when Cloudflare R2 is unconfigured
export const devStorageStore = new Map<string, { buffer: Uint8Array; mimeType: string }>();

const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/webp",
  "image/png",
  "image/jpeg",
] as const;

const MAX_PDF_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const PresignUploadSchema = z.object({
  mimeType: z.enum(ALLOWED_MIME_TYPES, {
    error: "MIME type must be application/pdf, image/webp, image/png, or image/jpeg",
  }),
  fileSize: z.number().positive(),
  fileType: z.enum(["qp", "ms", "er", "answer"]),
  paperId: z.string().optional(),
  attemptId: z.string().optional(),
  questionId: z.string().optional(),
});

const PresignReadSchema = z
  .object({
    objectKey: z.string().optional(),
    objectKeys: z.array(z.string()).optional(),
  })
  .refine((data) => data.objectKey || (data.objectKeys && data.objectKeys.length > 0), {
    message: "Either objectKey or objectKeys array must be provided",
  });

const DeleteObjectSchema = z.object({
  objectKey: z.string().min(1, "objectKey is required"),
});

function getExtension(mimeType: string): string {
  switch (mimeType) {
    case "application/pdf":
      return "pdf";
    case "image/webp":
      return "webp";
    case "image/png":
      return "png";
    case "image/jpeg":
      return "jpeg";
    default:
      return "bin";
  }
}

function isKeyReadableByUser(userId: string, key: string): boolean {
  if (!key || key.includes("..")) return false;
  return key.startsWith(`${userId}/`) || key.startsWith("catalog/");
}

/**
 * DEV UPLOAD FALLBACK ROUTE: PUT /api/storage/dev-upload
 * Handles local development uploads when R2 credentials are not set in .env
 */
storageRoutes.put("/dev-upload", async (c) => {
  const key = c.req.query("key");
  const mime = c.req.query("mime") || "application/octet-stream";

  if (!key) {
    return c.json(formatErrorEnvelope("BAD_REQUEST", "Missing object key parameter"), 400);
  }

  const arrayBuffer = await c.req.arrayBuffer();
  devStorageStore.set(key, {
    buffer: new Uint8Array(arrayBuffer),
    mimeType: mime,
  });

  return c.body(null, 200, {
    "Access-Control-Allow-Origin": "*",
    ETag: `"${crypto.randomUUID()}"`,
  });
});

/**
 * DEV DOWNLOAD FALLBACK ROUTE: GET /api/storage/dev-download
 * Serves stored files for local development
 */
storageRoutes.get("/dev-download", async (c) => {
  const key = c.req.query("key");
  if (!key) {
    return c.json(formatErrorEnvelope("BAD_REQUEST", "Missing object key parameter"), 400);
  }

  const item = devStorageStore.get(key);
  if (!item) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "Object not found in local storage cache"), 404);
  }

  return new Response(new Uint8Array(item.buffer), {
    status: 200,
    headers: {
      "Content-Type": item.mimeType,
      "Access-Control-Allow-Origin": "*",
    },
  });
});

/**
 * SIGNED PROXY READ: GET /api/storage/proxy-read
 * Streams private R2 objects through the server using short-lived HMAC tokens
 * when R2_GATEWAY_URL/TOKEN is configured instead of direct S3 presigning.
 */
storageRoutes.get("/proxy-read", async (c) => {
  const key = c.req.query("key") ?? "";
  const exp = Number(c.req.query("exp") ?? "0");
  const sig = c.req.query("sig") ?? "";

  if (!key || key.includes("..") || !verifyProxyToken("read", key, exp, sig)) {
    return c.json(formatErrorEnvelope("FORBIDDEN", "Invalid or expired signed read URL"), 403);
  }

  const rangeHeader = c.req.header("Range");
  const obj = await r2GetObject(key, rangeHeader);
  if (!obj) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "Object not found in Cloudflare R2"), 404);
  }

  const headers = new Headers({
    "Content-Type": obj.contentType,
    "Content-Length": String(obj.bytes.byteLength),
    "Accept-Ranges": "bytes",
    "Cache-Control": key.startsWith("catalog/") ? "private, max-age=1800" : "private, max-age=300",
  });
  if (obj.contentRange) {
    headers.set("Content-Range", obj.contentRange);
  }

  return new Response(new Uint8Array(obj.bytes), {
    status: obj.status === 206 ? 206 : 200,
    headers,
  });
});

/**
 * SIGNED PROXY UPLOAD: PUT /api/storage/proxy-upload
 * Accepts uploads using short-lived HMAC tokens and forwards to private R2 via Gateway.
 */
storageRoutes.put("/proxy-upload", async (c) => {
  const key = c.req.query("key") ?? "";
  const mime = c.req.query("mime") || "application/octet-stream";
  const exp = Number(c.req.query("exp") ?? "0");
  const sig = c.req.query("sig") ?? "";

  if (!key || key.includes("..") || !verifyProxyToken("upload", key, exp, sig)) {
    return c.json(formatErrorEnvelope("FORBIDDEN", "Invalid or expired signed upload URL"), 403);
  }

  const arrayBuffer = await c.req.arrayBuffer();
  await r2PutObject(key, new Uint8Array(arrayBuffer), mime);

  return c.body(null, 200, {
    ETag: `"${crypto.randomUUID()}"`,
  });
});

// Protect all remaining storage management endpoints with auth middleware
storageRoutes.use("/presign-upload", authMiddleware);
storageRoutes.use("/presign-read", authMiddleware);
storageRoutes.use("/object", authMiddleware);
storageRoutes.use("/objects", authMiddleware);

/**
 * GET /api/storage/objects
 * Lists objects belonging to the authenticated user (or `catalog/` when prefix=catalog/)
 * inside the configured R2 bucket ('lockedin') or local dev storage cache.
 */
storageRoutes.get("/objects", async (c) => {
  const user = getAuthenticatedUser(c);
  const requestedPrefix = (c.req.query("prefix") ?? "").replace(/^\/+/, "");
  if (requestedPrefix.includes("..")) {
    return c.json(formatErrorEnvelope("FORBIDDEN", "Invalid prefix"), 403);
  }

  const effectivePrefix = requestedPrefix.startsWith("catalog/")
    ? requestedPrefix
    : `${user.id}/${requestedPrefix}`;
  const bucketName = getR2BucketName();

  if (isR2Configured()) {
    const objects = await r2ListObjects(effectivePrefix, 200);
    return c.json({
      bucket: bucketName,
      configured: true,
      objects,
    });
  }

  const objects: Array<{ key: string; size: number; lastModified: string | null }> = [];
  for (const [key, entry] of devStorageStore.entries()) {
    if (key.startsWith(effectivePrefix)) {
      objects.push({
        key,
        size: entry.buffer.byteLength,
        lastModified: null,
      });
    }
  }

  return c.json({
    bucket: bucketName,
    configured: false,
    objects,
  });
});

/**
 * POST /api/storage/presign-upload
 * Generates a 5-minute PUT presigned URL directly against Cloudflare R2
 * (or signed proxy upload / dev-upload fallback)
 */
storageRoutes.post("/presign-upload", async (c) => {
  const user = getAuthenticatedUser(c);
  const rawBody = await c.req.json();
  const body = PresignUploadSchema.parse(rawBody);

  // Validate file size limit based on MIME type
  const isPdf = body.mimeType === "application/pdf";
  const maxSize = isPdf ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
  if (body.fileSize > maxSize) {
    return c.json(
      formatErrorEnvelope(
        "FILE_TOO_LARGE",
        `File size ${body.fileSize} bytes exceeds maximum allowed limit of ${maxSize} bytes`,
      ),
      400,
    );
  }

  // Enforce server-generated object key structure
  let objectKey: string;
  const ext = getExtension(body.mimeType);

  if (body.fileType === "answer") {
    const attemptId = body.attemptId || "draft";
    const questionId = body.questionId || "general";
    const uniqueId = crypto.randomUUID();
    objectKey = `${user.id}/answers/${attemptId}/${questionId}/${uniqueId}.${ext}`;
  } else {
    // Paper file (qp, ms, er)
    const paperId = body.paperId || crypto.randomUUID();
    objectKey = `${user.id}/papers/${paperId}/${body.fileType}.${ext}`;
  }

  if (isR2S3Configured()) {
    const s3 = getR2Client();
    const bucketName = getR2BucketName();

    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: objectKey,
      ContentType: body.mimeType,
    });

    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 });

    return c.json({
      uploadUrl,
      objectKey,
    });
  }

  if (isR2GatewayConfigured()) {
    const exp = Math.floor(Date.now() / 1000) + 300;
    const sig = signProxyToken("upload", objectKey, exp);
    const uploadUrl = `/api/storage/proxy-upload?key=${encodeURIComponent(objectKey)}&mime=${encodeURIComponent(body.mimeType)}&exp=${exp}&sig=${sig}`;
    return c.json({
      uploadUrl,
      objectKey,
    });
  }

  // Local dev mode fallback
  const uploadUrl = `/api/storage/dev-upload?key=${encodeURIComponent(objectKey)}&mime=${encodeURIComponent(body.mimeType)}`;
  return c.json({
    uploadUrl,
    objectKey,
  });
});

/**
 * POST /api/storage/presign-read
 * Generates 30-minute GET URLs against Cloudflare R2
 * Strictly verifies objectKey starts with `${user.id}/` or `catalog/`
 */
storageRoutes.post("/presign-read", async (c) => {
  const user = getAuthenticatedUser(c);
  const rawBody = await c.req.json();
  const body = PresignReadSchema.parse(rawBody);

  const keysToCheck = body.objectKeys ?? (body.objectKey ? [body.objectKey] : []);

  // Verify ownership (user-owned or shared catalog) of every single key
  for (const key of keysToCheck) {
    if (!isKeyReadableByUser(user.id, key)) {
      return c.json(
        formatErrorEnvelope("FORBIDDEN", "Cross-user objectKey access is prohibited", {
          deniedKey: key,
        }),
        403,
      );
    }
  }

  if (isR2S3Configured()) {
    const s3 = getR2Client();
    const bucketName = getR2BucketName();

    if (body.objectKey && !body.objectKeys) {
      const command = new GetObjectCommand({
        Bucket: bucketName,
        Key: body.objectKey,
      });
      const downloadUrl = await getSignedUrl(s3, command, { expiresIn: 1800 });
      return c.json({ downloadUrl });
    }

    const downloadUrls: Record<string, string> = {};
    for (const key of keysToCheck) {
      const command = new GetObjectCommand({
        Bucket: bucketName,
        Key: key,
      });
      downloadUrls[key] = await getSignedUrl(s3, command, { expiresIn: 1800 });
    }

    return c.json({ downloadUrls });
  }

  if (isR2GatewayConfigured()) {
    const exp = Math.floor(Date.now() / 1000) + 1800;
    if (body.objectKey && !body.objectKeys) {
      const sig = signProxyToken("read", body.objectKey, exp);
      const downloadUrl = `/api/storage/proxy-read?key=${encodeURIComponent(body.objectKey)}&exp=${exp}&sig=${sig}`;
      return c.json({ downloadUrl });
    }

    const downloadUrls: Record<string, string> = {};
    for (const key of keysToCheck) {
      const sig = signProxyToken("read", key, exp);
      downloadUrls[key] = `/api/storage/proxy-read?key=${encodeURIComponent(key)}&exp=${exp}&sig=${sig}`;
    }
    return c.json({ downloadUrls });
  }

  // Local dev mode fallback
  if (body.objectKey && !body.objectKeys) {
    const downloadUrl = `/api/storage/dev-download?key=${encodeURIComponent(body.objectKey)}`;
    return c.json({ downloadUrl });
  }

  const downloadUrls: Record<string, string> = {};
  for (const key of keysToCheck) {
    downloadUrls[key] = `/api/storage/dev-download?key=${encodeURIComponent(key)}`;
  }

  return c.json({ downloadUrls });
});

/**
 * DELETE /api/storage/object
 * Deletes object from Cloudflare R2 (or local cache) with strict ownership verification
 */
storageRoutes.delete("/object", async (c) => {
  const user = getAuthenticatedUser(c);
  const rawBody = await c.req.json();
  const body = DeleteObjectSchema.parse(rawBody);

  if (!body.objectKey.startsWith(`${user.id}/`) || body.objectKey.includes("..")) {
    return c.json(
      formatErrorEnvelope("FORBIDDEN", "Cross-user objectKey deletion is prohibited"),
      403,
    );
  }

  if (isR2Configured()) {
    await r2DeleteObject(body.objectKey);
  } else {
    devStorageStore.delete(body.objectKey);
  }

  return c.json({
    success: true,
    objectKey: body.objectKey,
  });
});
