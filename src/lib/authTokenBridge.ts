import { getAuthToken } from "./storageAdapter.ts";

type TokenProvider = () => Promise<string | null>;

let activeTokenProvider: TokenProvider | null = null;

/**
 * Registers the active session JWT provider (wired by Clerk AuthProvider).
 */
export function setAuthTokenProvider(provider: TokenProvider | null): void {
  activeTokenProvider = provider;
}

/**
 * Resolves a fresh session Bearer JWT for API requests, falling back to
 * storageAdapter when running in tests or outside a Clerk session.
 */
export async function getBearerToken(): Promise<string | null> {
  if (activeTokenProvider) {
    try {
      const token = await activeTokenProvider();
      if (token) return token;
    } catch {
      // Fall through to stored token fallback if provider temporarily fails
    }
  }
  return getAuthToken();
}
