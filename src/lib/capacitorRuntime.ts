import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";
import { App as CapacitorApp } from "@capacitor/app";

/**
 * Syncs native Android status bar colors & icon contrast with Paper Desk / Obsidian Studio.
 * No-ops safely in web browser builds.
 */
export async function syncNativeStatusBar(theme: "light" | "dark"): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({
      style: theme === "dark" ? Style.Dark : Style.Light,
    });
    await StatusBar.setBackgroundColor({
      color: theme === "dark" ? "#0A0A0B" : "#FAFAFA",
    });
  } catch {
    // Ignore on platforms/emulators that don't support StatusBar styling
  }
}

/**
 * Wires the Android hardware back button so inner routes navigate back cleanly
 * and root "/" minimizes the app rather than abruptly killing it.
 */
export function registerAndroidBackButton(
  handleBack: () => boolean,
): () => void {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }

  const listenerPromise = CapacitorApp.addListener("backButton", () => {
    const navigated = handleBack();
    if (!navigated) {
      void CapacitorApp.minimizeApp();
    }
  });

  return () => {
    void listenerPromise.then((handle) => handle.remove()).catch(() => {});
  };
}
