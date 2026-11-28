import { describe, it, expect, vi, beforeEach } from "vitest";
import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { Camera } from "@capacitor/camera";
import { StatusBar } from "@capacitor/status-bar";
import { App as CapacitorApp } from "@capacitor/app";
import { createPlatformStorageAdapter } from "./storageAdapter.ts";
import { createPlatformMediaAdapter } from "./mediaAdapter.ts";
import { syncNativeStatusBar, registerAndroidBackButton } from "./capacitorRuntime.ts";
import { app } from "../../server/app.ts";

vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: vi.fn(),
  },
}));

vi.mock("@capacitor/preferences", () => ({
  Preferences: {
    get: vi.fn(),
    set: vi.fn(),
    remove: vi.fn(),
    clear: vi.fn(),
  },
}));

vi.mock("@capacitor/camera", () => ({
  Camera: {
    getPhoto: vi.fn(),
  },
  CameraResultType: { Base64: "base64" },
  CameraSource: { Camera: "CAMERA" },
}));

vi.mock("@capacitor/status-bar", () => ({
  StatusBar: {
    setOverlaysWebView: vi.fn().mockResolvedValue(undefined),
    setStyle: vi.fn().mockResolvedValue(undefined),
    setBackgroundColor: vi.fn().mockResolvedValue(undefined),
  },
  Style: { Dark: "DARK", Light: "LIGHT" },
}));

vi.mock("@capacitor/app", () => ({
  App: {
    addListener: vi.fn(),
    minimizeApp: vi.fn().mockResolvedValue(undefined),
  },
}));

describe("Phase 9 Capacitor Native Adapters & CORS", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("switches StorageAdapter automatically to @capacitor/preferences on native Android", async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    vi.mocked(Preferences.get).mockResolvedValue({ value: "native-jwt-123" });

    const adapter = createPlatformStorageAdapter();
    await adapter.setItem("markgrid.auth.token", "native-jwt-123");
    const val = await adapter.getItem("markgrid.auth.token");

    expect(Preferences.set).toHaveBeenCalledWith({
      key: "markgrid.auth.token",
      value: "native-jwt-123",
    });
    expect(val).toBe("native-jwt-123");
  });

  it("captures native camera photo via @capacitor/camera and converts base64 to File", async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    vi.mocked(Camera.getPhoto).mockResolvedValue({
      base64String: btoa("fake-jpeg-bytes"),
      format: "jpeg",
      saved: false,
    });

    const adapter = createPlatformMediaAdapter();
    const file = await adapter.capturePhoto();

    expect(file).toBeInstanceOf(File);
    expect(file?.type).toBe("image/jpeg");
    expect(file?.size).toBeGreaterThan(0);
  });

  it("syncs StatusBar colors for Obsidian Dark / Paper Light and handles hardware back button", async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    await syncNativeStatusBar("dark");

    expect(StatusBar.setOverlaysWebView).toHaveBeenCalledWith({ overlay: false });
    expect(StatusBar.setBackgroundColor).toHaveBeenCalledWith({ color: "#0A0A0B" });

    let registeredCb: (() => void) | null = null;
    const removeSpy = vi.fn().mockResolvedValue(undefined);
    vi.mocked(CapacitorApp.addListener).mockImplementation(async (_ev, cb) => {
      registeredCb = cb as () => void;
      return { remove: removeSpy };
    });

    const cleanup = registerAndroidBackButton(() => false);
    await vi.waitFor(() => {
      expect(registeredCb).not.toBeNull();
    });
    registeredCb!();
    expect(CapacitorApp.minimizeApp).toHaveBeenCalled();

    cleanup();
    await vi.waitFor(() => {
      expect(removeSpy).toHaveBeenCalled();
    });
  });

  it("allows https://localhost and capacitor://localhost WebView origins on API CORS preflight", async () => {
    for (const origin of ["https://localhost", "capacitor://localhost"]) {
      const res = await app.request("/api/health", {
        method: "OPTIONS",
        headers: {
          Origin: origin,
          "Access-Control-Request-Method": "POST",
        },
      });
      expect(res.headers.get("Access-Control-Allow-Origin")).toBe(origin);
    }
  });
});
