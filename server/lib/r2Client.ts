import { createHmac, timingSafeEqual } from "node:crypto";
import {
  S3Client,
  ListObjectsV2Command,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";

let r2Client: S3Client | null = null;
let ephemeralSigningSecret: string | null = null;

export interface R2ObjectSummary {
  key: string;
  size: number;
  lastModified: string | null;
}

export interface R2ObjectPayload {
  bytes: Uint8Array;
  contentType: string;
  contentLength: number;
  status: number;
  contentRange?: string;
}

export function isR2S3Configured(): boolean {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

  return Boolean(
    accountId &&
      accountId !== "mock-account-id" &&
      accessKeyId &&
      accessKeyId !== "mock-access-key" &&
      secretAccessKey &&
      secretAccessKey !== "mock-secret-key",
  );
}

export function isR2GatewayConfigured(): boolean {
  const url = process.env.R2_GATEWAY_URL?.trim();
  const token = process.env.R2_GATEWAY_TOKEN?.trim();
  return Boolean(url && token);
}

export function getR2GatewayConfig(): { url: string; token: string } | null {
  const url = process.env.R2_GATEWAY_URL?.trim();
  const token = process.env.R2_GATEWAY_TOKEN?.trim();
  if (!url || !token) return null;
  return {
    url: url.endsWith("/") ? url.slice(0, -1) : url,
    token,
  };
}

export function isR2Configured(): boolean {
  return isR2S3Configured() || isR2GatewayConfigured();
}

export function getR2BucketName(): string {
  return process.env.R2_BUCKET_NAME || "lockedin";
}

export function getR2Client(): S3Client {
  if (r2Client) {
    return r2Client;
  }

  const accountId = process.env.R2_ACCOUNT_ID || "mock-account-id";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || "mock-access-key";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || "mock-secret-key";

  r2Client = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });

  return r2Client;
}

export function setR2ClientForTesting(client: S3Client | null): void {
  r2Client = client;
}

function getProxySigningSecret(): string {
  const configured =
    process.env.R2_GATEWAY_TOKEN ||
    process.env.CLERK_SECRET_KEY ||
    process.env.R2_SECRET_ACCESS_KEY;
  if (configured) return configured;
  if (!ephemeralSigningSecret) {
    ephemeralSigningSecret = crypto.randomUUID() + crypto.randomUUID();
  }
  return ephemeralSigningSecret;
}

export function signProxyToken(action: "read" | "upload", key: string, expiresAtEpochSec: number): string {
  const payload = `${action}:${key}:${expiresAtEpochSec}`;
  return createHmac("sha256", getProxySigningSecret()).update(payload).digest("hex");
}

export function verifyProxyToken(
  action: "read" | "upload",
  key: string,
  expiresAtEpochSec: number,
  signature: string,
): boolean {
  if (!Number.isFinite(expiresAtEpochSec) || expiresAtEpochSec < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expected = signProxyToken(action, key, expiresAtEpochSec);
  if (signature.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(signature, "utf8"), Buffer.from(expected, "utf8"));
  } catch {
    return false;
  }
}

async function streamToUint8Array(body: unknown): Promise<Uint8Array> {
  if (!body) return new Uint8Array();
  if (body instanceof Uint8Array) return body;
  if (
    typeof body === "object" &&
    body !== null &&
    "transformToByteArray" in body &&
    typeof (body as { transformToByteArray: () => Promise<Uint8Array> }).transformToByteArray === "function"
  ) {
    return (body as { transformToByteArray: () => Promise<Uint8Array> }).transformToByteArray();
  }
  if (typeof body === "object" && body !== null && Symbol.asyncIterator in body) {
    const chunks: Uint8Array[] = [];
    let total = 0;
    for await (const chunk of body as AsyncIterable<Uint8Array>) {
      const part = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
      chunks.push(part);
      total += part.byteLength;
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const part of chunks) {
      merged.set(part, offset);
      offset += part.byteLength;
    }
    return merged;
  }
  return new Uint8Array();
}

export function inferContentTypeFromKey(key: string, fallback = "application/octet-stream"): string {
  const lower = key.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".json")) return "application/json";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  return fallback;
}

export async function r2ListObjects(prefix: string, maxKeys = 500): Promise<R2ObjectSummary[]> {
  if (isR2S3Configured()) {
    const s3 = getR2Client();
    const res = await s3.send(
      new ListObjectsV2Command({
        Bucket: getR2BucketName(),
        Prefix: prefix || undefined,
        MaxKeys: maxKeys,
      }),
    );
    return (res.Contents ?? []).map((item) => ({
      key: item.Key ?? "",
      size: item.Size ?? 0,
      lastModified: item.LastModified?.toISOString() ?? null,
    }));
  }

  const gw = getR2GatewayConfig();
  if (!gw) return [];

  const objects: R2ObjectSummary[] = [];
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams();
    if (prefix) params.set("prefix", prefix);
    params.set("limit", String(Math.min(1000, maxKeys)));
    if (cursor) params.set("cursor", cursor);

    const res = await fetch(`${gw.url}/objects?${params.toString()}`, {
      headers: { Authorization: `Bearer ${gw.token}` },
    });
    if (!res.ok) {
      throw new Error(`R2 gateway list failed (${res.status})`);
    }
    const data = (await res.json()) as {
      objects?: Array<{ key: string; size: number; uploaded?: string | null }>;
      truncated?: boolean;
      cursor?: string | null;
    };
    for (const item of data.objects ?? []) {
      objects.push({
        key: item.key,
        size: item.size,
        lastModified: item.uploaded ?? null,
      });
    }
    cursor = data.truncated && data.cursor && objects.length < maxKeys ? data.cursor : null;
  } while (cursor);

  return objects.slice(0, maxKeys);
}

export async function r2HeadObject(key: string): Promise<{ exists: boolean; size: number; contentType?: string }> {
  if (isR2S3Configured()) {
    try {
      const s3 = getR2Client();
      const head = await s3.send(
        new HeadObjectCommand({
          Bucket: getR2BucketName(),
          Key: key,
        }),
      );
      return {
        exists: true,
        size: head.ContentLength ?? 0,
        contentType: head.ContentType,
      };
    } catch {
      return { exists: false, size: 0 };
    }
  }

  const gw = getR2GatewayConfig();
  if (!gw) return { exists: false, size: 0 };

  const res = await fetch(`${gw.url}/object?key=${encodeURIComponent(key)}`, {
    method: "HEAD",
    headers: { Authorization: `Bearer ${gw.token}` },
  });
  if (!res.ok) return { exists: false, size: 0 };
  return {
    exists: true,
    size: Number(res.headers.get("content-length") ?? "0") || 0,
    contentType: res.headers.get("content-type") ?? undefined,
  };
}

export async function r2GetObject(key: string, rangeHeader?: string | null): Promise<R2ObjectPayload | null> {
  if (isR2S3Configured()) {
    try {
      const s3 = getR2Client();
      const res = await s3.send(
        new GetObjectCommand({
          Bucket: getR2BucketName(),
          Key: key,
          ...(rangeHeader ? { Range: rangeHeader } : {}),
        }),
      );
      const bytes = await streamToUint8Array(res.Body);
      if (bytes.byteLength === 0) return null;
      return {
        bytes,
        contentType: res.ContentType || inferContentTypeFromKey(key),
        contentLength: res.ContentLength ?? bytes.byteLength,
        status: res.ContentRange ? 206 : 200,
        contentRange: res.ContentRange,
      };
    } catch {
      return null;
    }
  }

  const gw = getR2GatewayConfig();
  if (!gw) return null;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${gw.token}`,
  };
  if (rangeHeader) {
    headers["Range"] = rangeHeader;
  }

  const res = await fetch(`${gw.url}/object?key=${encodeURIComponent(key)}`, {
    method: "GET",
    headers,
  });
  if (!res.ok) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  return {
    bytes,
    contentType: res.headers.get("content-type") || inferContentTypeFromKey(key),
    contentLength: Number(res.headers.get("content-length") ?? bytes.byteLength) || bytes.byteLength,
    status: res.status,
    contentRange: res.headers.get("content-range") ?? undefined,
  };
}

export async function r2PutObject(
  key: string,
  body: Uint8Array | Buffer | string,
  contentType: string,
): Promise<void> {
  const payload = typeof body === "string" ? Buffer.from(body, "utf8") : body;

  if (isR2S3Configured()) {
    const s3 = getR2Client();
    await s3.send(
      new PutObjectCommand({
        Bucket: getR2BucketName(),
        Key: key,
        Body: payload,
        ContentType: contentType,
      }),
    );
    return;
  }

  const gw = getR2GatewayConfig();
  if (!gw) {
    throw new Error("R2 storage is not configured");
  }

  const res = await fetch(`${gw.url}/object?key=${encodeURIComponent(key)}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${gw.token}`,
      "Content-Type": contentType,
    },
    body: new Uint8Array(payload),
  });
  if (!res.ok) {
    throw new Error(`R2 gateway upload failed (${res.status})`);
  }
}

export async function r2DeleteObject(key: string): Promise<void> {
  if (isR2S3Configured()) {
    const s3 = getR2Client();
    await s3.send(
      new DeleteObjectCommand({
        Bucket: getR2BucketName(),
        Key: key,
      }),
    );
    return;
  }

  const gw = getR2GatewayConfig();
  if (!gw) return;

  const res = await fetch(`${gw.url}/object?key=${encodeURIComponent(key)}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${gw.token}`,
    },
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`R2 gateway delete failed (${res.status})`);
  }
}
