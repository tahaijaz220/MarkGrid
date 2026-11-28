import type { GoogleGenAI } from "@google/genai";

export function getGeminiModelLite(): string {
  return process.env.GEMINI_MODEL_LITE || "gemini-3.1-flash-lite";
}

export function getGeminiModelGrader(): string {
  return process.env.GEMINI_MODEL_GRADER || "gemini-3.5-flash";
}

export function getGeminiModelAppeal(): string {
  return process.env.GEMINI_MODEL_APPEAL || "gemini-3.5-flash";
}

const cachedDiscoveredModelsByScope = new Map<
  string,
  { models: string[]; fetchedAt: number }
>();

/**
 * Discovers live generateContent-capable Flash/Pro models supported by the user's API key
 * (cached for 10 minutes per cacheScopeKey) so transient 503/404 model spikes fall back to real live models.
 */
export async function discoverLiveFallbackModels(
  gemini: GoogleGenAI,
  preferLite = false,
  cacheScopeKey = "default",
): Promise<string[]> {
  const now = Date.now();
  const mapKey = `${cacheScopeKey}:${preferLite ? "lite" : "std"}`;
  const cached = cachedDiscoveredModelsByScope.get(mapKey);
  if (cached && now - cached.fetchedAt < 10 * 60 * 1000) {
    return cached.models;
  }

  try {
    const pager = await gemini.models.list();
    const discovered: string[] = [];

    for await (const model of pager) {
      const name = (model.name ?? "").replace(/^models\//, "");
      if (!name || !name.startsWith("gemini-")) continue;
      const lower = name.toLowerCase();
      if (
        lower.includes("embedding") ||
        lower.includes("imagen") ||
        lower.includes("veo") ||
        lower.includes("tts") ||
        lower.includes("audio") ||
        lower.includes("robotics")
      ) {
        continue;
      }
      const actions = model.supportedActions ?? [];
      if (actions.length > 0 && !actions.includes("generateContent")) {
        continue;
      }
      discovered.push(name);
    }

    const sorted = discovered.sort((a, b) => {
      const score = (id: string): number => {
        const s = id.toLowerCase();
        if (preferLite && s.includes("lite")) return 100;
        if (s.includes("flash") && !s.includes("thinking") && !s.includes("exp")) return 80;
        if (s.includes("pro") && !s.includes("exp")) return 60;
        return 20;
      };
      return score(b) - score(a);
    });

    const topModels = sorted.slice(0, 8);
    cachedDiscoveredModelsByScope.set(mapKey, { models: topModels, fetchedAt: now });
    return topModels;
  } catch {
    return [];
  }
}

export function resetDiscoveredModelsCacheForTesting(): void {
  cachedDiscoveredModelsByScope.clear();
}

export function getGeminiFallbackModels(primaryModel: string): string[] {
  const candidates = [
    primaryModel,
    "gemini-3.5-flash",
    "gemini-3-flash-preview",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-2.5-pro",
    "gemini-3.6-flash",
    "gemini-3.5-flash-lite",
  ];
  return Array.from(new Set(candidates.filter(Boolean)));
}
