import { r2GetObject, isR2Configured, inferContentTypeFromKey } from "../lib/r2Client.js";
import { devStorageStore } from "../routes/storage.js";
import { AppError } from "../lib/errors.js";

export interface InlineImagePart {
  objectKey: string;
  mimeType: string;
  base64Data: string;
}

type CustomFetcher = (objectKey: string) => Promise<{ bytes: Uint8Array; mimeType: string } | null>;
let testFetcher: CustomFetcher | null = null;

export function setR2MediaFetcherForTesting(fetcher: CustomFetcher | null): void {
  testFetcher = fetcher;
}

function inferImageMimeType(objectKey: string, headerType?: string): string {
  if (headerType && headerType.startsWith("image/")) {
    return headerType;
  }
  return inferContentTypeFromKey(objectKey, "image/webp");
}

/**
 * Checks whether an authenticated user may read a given R2 object key:
 * - Own user-scoped keys (`${userId}/...`)
 * - Shared pre-populated or lazy-cached catalog keys (`catalog/...`)
 */
export function isReadableObjectKeyForUser(userId: string, objectKey: string): boolean {
  if (!objectKey || objectKey.includes("..")) return false;
  return objectKey.startsWith(`${userId}/`) || objectKey.startsWith("catalog/");
}

/**
 * Fetches raw binary bytes for any user-owned or catalog R2 / local devStorage object key.
 * Returns null if the object is absent rather than throwing on optional context files.
 */
export async function fetchUserObjectBytes(
  userId: string,
  objectKey: string,
): Promise<{ bytes: Uint8Array; mimeType: string } | null> {
  if (!objectKey) return null;
  if (!isReadableObjectKeyForUser(userId, objectKey)) {
    throw new AppError(403, "FORBIDDEN", "Cross-user objectKey access is prohibited", {
      deniedKey: objectKey,
    });
  }

  if (testFetcher) {
    const mocked = await testFetcher(objectKey);
    if (mocked && mocked.bytes.byteLength > 0) {
      return mocked;
    }
    return null;
  }

  if (isR2Configured()) {
    try {
      const res = await r2GetObject(objectKey);
      if (res && res.bytes.byteLength > 0) {
        return {
          bytes: res.bytes,
          mimeType: res.contentType || inferImageMimeType(objectKey),
        };
      }
    } catch {
      return null;
    }
    return null;
  }

  const devItem = devStorageStore.get(objectKey);
  if (devItem && devItem.buffer.byteLength > 0) {
    return {
      bytes: devItem.buffer,
      mimeType: devItem.mimeType,
    };
  }
  return null;
}

/**
 * Fetches student answer images server-side directly from private R2 storage (zero egress)
 * or local devStorageStore, strictly enforcing `${userId}/` objectKey ownership.
 */
export async function fetchUserAnswerImages(
  userId: string,
  objectKeys: string[],
): Promise<InlineImagePart[]> {
  if (!objectKeys || objectKeys.length === 0) {
    return [];
  }

  const userPrefix = `${userId}/`;
  for (const key of objectKeys) {
    if (!key.startsWith(userPrefix) || key.includes("..")) {
      throw new AppError(403, "FORBIDDEN", "Cross-user objectKey access is prohibited", {
        deniedKey: key,
      });
    }
  }

  const parts: InlineImagePart[] = [];

  for (const key of objectKeys) {
    const fetched = await fetchUserObjectBytes(userId, key);
    if (fetched && fetched.bytes.byteLength > 0) {
      parts.push({
        objectKey: key,
        mimeType: inferImageMimeType(key, fetched.mimeType),
        base64Data: Buffer.from(fetched.bytes).toString("base64"),
      });
    }
  }

  return parts;
}
