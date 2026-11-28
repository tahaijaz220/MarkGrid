# MarkGrid Android App Build & Release Guide (Capacitor)

This guide covers building, testing, and releasing the native **MarkGrid** Android APK via Capacitor using the exact same React + TypeScript codebase and Vercel + Clerk + Cloudflare R2 backend.

---

## 1. Prerequisites

- **Node.js 20+** and `npm install` completed at the repo root.
- **Android Studio** (Ladybug or newer) with **Android SDK Platform 34+**, Android SDK Build-Tools, and Java **JDK 17+** (`JAVA_HOME` configured).
- Deployed live Vercel API URL (see [`DEPLOY.md`](DEPLOY.md)).

---

## 2. Configure `.env.android`

Edit [`.env.android`](.env.android) with your live production values (client-safe keys only — **never** add `GEMINI_API_KEY`, `CLERK_SECRET_KEY`, or `R2_*` secrets):

```env
VITE_API_BASE_URL=https://<your-vercel-domain>.vercel.app
VITE_CLERK_PUBLISHABLE_KEY=<your-clerk-publishable-key>
```

> All Capacitor Android WebView builds serve locally over `https://localhost` (`androidScheme: "https"` in [`capacitor.config.ts`](capacitor.config.ts)). Both Vercel `/api/*` CORS ([`server/config/env.ts`](server/config/env.ts)) and Cloudflare R2 CORS allow `https://localhost` and `capacitor://localhost` by default.

---

## 3. Initialize & Sync Android Project

If the `android/` native folder has not been created yet:

```bash
npx cap add android
```

Then build the Android-mode Vite bundle and sync plugins (`@capacitor/preferences`, `@capacitor/camera`, `@capacitor/status-bar`, `@capacitor/app`):

```bash
npm run android:sync
```

> Camera permission `<uses-permission android:name="android.permission.CAMERA" />` (and optional camera hardware feature) is pre-configured in [`android/app/src/main/AndroidManifest.xml`](android/app/src/main/AndroidManifest.xml).

---

## 4. Debug APK Testing in Android Studio / Device

1. Open the native project in Android Studio:
   ```bash
   npx cap open android
   ```
2. Wait for Gradle Sync to finish.
3. Connect an Android tablet/phone via **USB Debugging** (or launch an Android Emulator).
4. Click **Run ▶** (`app`) in Android Studio to install and launch the **Debug APK**.
5. Alternatively, build a Debug APK from CLI:
   ```bash
   cd android
   ./gradlew assembleDebug
   # Output: android/app/build/outputs/apk/debug/app-debug.apk
   ```
6. **Verify on device:**
   - Sign in with Clerk (Google OAuth or email).
   - Open Solve Workspace → Photo Uploader → capture a photo via native `@capacitor/camera` → verify direct `PUT` to Cloudflare R2 succeeds from `https://localhost`.
   - Submit paper → confirm SSE grading + red-pen Review render cleanly, and Android hardware back button navigates back across screens properly.

---

## 5. Signed Release APK / Play Store AAB

1. Generate an upload/release keystore (once; back up safely outside Git):
   ```bash
   keytool -genkey -v -keystore markgrid-release.keystore -alias markgrid -keyalg RSA -keysize 2048 -validity 10000
   ```
2. In Android Studio: **Build → Generate Signed Bundle / APK... → APK (or Android App Bundle)**, select `markgrid-release.keystore`, enter your alias/passwords, and choose **`release`**.
3. Or build via CLI with Gradle properties (`android/keystore.properties`, gitignored):
   ```bash
   npm run android:sync
   cd android
   ./gradlew assembleRelease
   # Output: android/app/build/outputs/apk/release/app-release.apk
   ```

---

## 6. Optional GitHub Actions APK Build Workflow

Add `.github/workflows/android-apk.yml` to build a downloadable Debug APK artifact automatically on demand (`workflow_dispatch`):

```yaml
name: Android Debug APK

on:
  workflow_dispatch:

jobs:
  build-android:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17
      - run: npm ci
      - name: Configure .env.android
        run: |
          echo "VITE_API_BASE_URL=${{ vars.VITE_API_BASE_URL }}" > .env.android
          echo "VITE_CLERK_PUBLISHABLE_KEY=${{ vars.VITE_CLERK_PUBLISHABLE_KEY }}" >> .env.android
      - run: npm run android:sync
      - name: Build Debug APK
        working-directory: android
        run: ./gradlew assembleDebug
      - uses: actions/upload-artifact@v4
        with:
          name: markgrid-debug-apk
          path: android/app/build/outputs/apk/debug/app-debug.apk
```
