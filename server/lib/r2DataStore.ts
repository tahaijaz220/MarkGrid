import {
  isR2Configured,
  r2DeleteObject,
  r2GetObject,
  r2PutObject,
} from "./r2Client.js";

/**
 * Returns true when running outside Vitest with R2 storage configured.
 */
export function shouldUseR2Persistence(): boolean {
  return process.env.NODE_ENV !== "test" && isR2Configured();
}

export async function readR2Json<T>(key: string, fallback: T): Promise<T> {
  if (!shouldUseR2Persistence()) {
    return fallback;
  }

  try {
    const obj = await r2GetObject(key);
    if (!obj || obj.bytes.byteLength === 0) {
      return fallback;
    }
    const text = Buffer.from(obj.bytes).toString("utf8");
    return JSON.parse(text) as T;
  } catch (err) {
    console.warn(`Failed to read R2 JSON key "${key}":`, err);
    return fallback;
  }
}

export async function writeR2Json<T>(key: string, data: T): Promise<void> {
  if (!shouldUseR2Persistence()) {
    return;
  }
  await r2PutObject(key, JSON.stringify(data), "application/json");
}

export async function deleteR2Json(key: string): Promise<void> {
  if (!shouldUseR2Persistence()) {
    return;
  }
  await r2DeleteObject(key).catch(() => {});
}

export function userDbKey(userId: string, name: string): string {
  return `${userId}/db/${name}`;
}
