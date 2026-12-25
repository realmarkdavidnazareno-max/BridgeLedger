# BudgetLedger — How to Get the `.apk`

Because this workspace runs in a web container without the Android SDK, you have **three easy ways** to get your real `.apk`:

## Option 1 — Easiest No-Code `.apk` (PWABuilder, ~2 minutes)
1. Click **Publish** to make sure your latest version is live on a public HTTPS URL.
2. Go to **https://www.pwabuilder.com** and paste your published HTTPS URL.
3. Click **Package for Stores → Android → Download** to get an installable `.apk` (for sideloading) and `.aab` (for Google Play).

## Option 2 — Automatic Cloud `.apk` Build (GitHub Actions, no Android Studio needed)
This project already includes **`.github/workflows/android-apk.yml`**.
1. Click **GitHub** to sync this project to your GitHub repository.
2. Open the repo on GitHub → **Actions** tab → **Build Android APK** → **Run workflow** (optionally paste your published HTTPS URL so live FX, AI, and SMS OTP stay connected).
3. When it finishes (~3–5 minutes), download **`BudgetLedger-debug-apk`** from the workflow run's **Artifacts** and install `app-debug.apk` on your Android phone.

## Option 3 — Local Android Studio Build (Capacitor)
This project includes a ready-to-use `capacitor.config.json`.

```bash
npm install --legacy-peer-deps
npm run build
npm install --no-save --legacy-peer-deps @capacitor/core@7 @capacitor/cli@7 @capacitor/android@7
npx cap add android
npx cap sync android
npx cap open android
```

Then in **Android Studio**, go to **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
