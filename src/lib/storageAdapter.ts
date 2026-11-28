import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";

export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  clear(): Promise<void>;
}

export class LocalStorageAdapter implements StorageAdapter {
  async getItem(key: string): Promise<string | null> {
    try {
      if (typeof window === "undefined" || !window.localStorage) return null;
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  async setItem(key: string, value: string): Promise<void> {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(key, value);
      }
    } catch {
      // storage unavailable / quota exceeded
    }
  }

  async removeItem(key: string): Promise<void> {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // ignore
    }
  }

  async clear(): Promise<void> {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.clear();
      }
    } catch {
      // ignore
    }
  }
}

export class CapacitorPreferencesAdapter implements StorageAdapter {
  async getItem(key: string): Promise<string | null> {
    const { value } = await Preferences.get({ key });
    return value;
  }

  async setItem(key: string, value: string): Promise<void> {
    await Preferences.set({ key, value });
  }

  async removeItem(key: string): Promise<void> {
    await Preferences.remove({ key });
  }

  async clear(): Promise<void> {
    await Preferences.clear();
  }
}

export function createPlatformStorageAdapter(): StorageAdapter {
  return Capacitor.isNativePlatform()
    ? new CapacitorPreferencesAdapter()
    : new LocalStorageAdapter();
}

let activeStorage: StorageAdapter = createPlatformStorageAdapter();

export function setStorageAdapter(adapter: StorageAdapter): void {
  activeStorage = adapter;
}

export function getStorageAdapter(): StorageAdapter {
  return activeStorage;
}

const AUTH_TOKEN_KEY = "markgrid.auth.token";

export async function getAuthToken(): Promise<string | null> {
  return activeStorage.getItem(AUTH_TOKEN_KEY);
}

export async function setAuthToken(token: string): Promise<void> {
  await activeStorage.setItem(AUTH_TOKEN_KEY, token);
}

export async function removeAuthToken(): Promise<void> {
  await activeStorage.removeItem(AUTH_TOKEN_KEY);
}
