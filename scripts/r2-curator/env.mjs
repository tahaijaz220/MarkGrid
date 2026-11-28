import fs from "node:fs";
import path from "node:path";

/**
 * Loads key=value pairs from .env without ever logging secret values.
 */
export function loadEnv(repoRoot = process.cwd()) {
  const envPath = path.resolve(repoRoot, ".env");
  if (!fs.existsSync(envPath)) {
    throw new Error(`.env file not found at ${envPath}`);
  }
  const raw = fs.readFileSync(envPath, "utf8");
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

export function getR2Gateway(repoRoot = process.cwd()) {
  const env = loadEnv(repoRoot);
  const url = (process.env.R2_GATEWAY_URL || env.R2_GATEWAY_URL || "").trim().replace(/\/+$/, "");
  const token = (process.env.R2_GATEWAY_TOKEN || env.R2_GATEWAY_TOKEN || "").trim();
  if (!url || !token) {
    throw new Error("R2_GATEWAY_URL or R2_GATEWAY_TOKEN missing in .env");
  }
  return { url, token };
}

export async function r2ListAll(gw, prefix = "catalog/") {
  const objects = [];
  let cursor = null;
  do {
    const params = new URLSearchParams();
    if (prefix) params.set("prefix", prefix);
    params.set("limit", "1000");
    if (cursor) params.set("cursor", cursor);

    const res = await fetch(`${gw.url}/objects?${params.toString()}`, {
      headers: { Authorization: `Bearer ${gw.token}` },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`R2 gateway list failed (${res.status}): ${text.slice(0, 200)}`);
    }
    const data = await res.json();
    for (const item of data.objects ?? []) {
      objects.push(item);
    }
    cursor = data.truncated && data.cursor ? data.cursor : null;
  } while (cursor);
  return objects;
}

export async function r2Put(gw, key, bodyBytes, contentType) {
  const res = await fetch(`${gw.url}/object?key=${encodeURIComponent(key)}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${gw.token}`,
      "Content-Type": contentType,
    },
    body: bodyBytes,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`R2 gateway PUT failed (${res.status}) for ${key}: ${text.slice(0, 200)}`);
  }
}

export async function r2Head(gw, key) {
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
