# Publishing BudgetLedger to Google Play Store & Apple App Store

Both stores require **your own developer account**, **store review approval**, and a **public Privacy Policy URL** (already included at **`/privacy.html`**).

## Ready-Made URLs After You Publish
- **App URL:** `https://<your-published-domain>`
- **Privacy Policy URL (required by both stores):** `https://<your-published-domain>/privacy.html`
- **App ID (Bundle ID / Package Name):** `app.budgetledger.finance`

---

## 1. Google Play Store (Android)
1. **Create a developer account** at [play.google.com/console](https://play.google.com/console) (**$25 one-time fee**).
2. **Generate your signed `.aab` (Android App Bundle):**
   - **No-code option:** Paste your published HTTPS URL into **[pwabuilder.com](https://www.pwabuilder.com)** → **Package for Stores → Android** → download the **Google Play `.aab`** and signing keystore.
   - **GitHub Actions option:** Open **Actions → Build Android APK → Run workflow**, choose **`aab`** (for an unsigned bundle you sign in Android Studio or Play App Signing).
3. **Complete Play Console listing:**
   - App name: `BudgetLedger`
   - Privacy Policy URL: `https://<your-published-domain>/privacy.html`
   - Category: **Finance**
   - Upload app icon (`public/pwa-512x512.png`), feature graphic, and phone screenshots.
   - Complete the **Data Safety** form (account info, user-entered financial entries, HTTPS encryption, deletion via email `realmarkdavidnazareno@gmail.com`).
4. **Testing & Rollout:** Personal Play Console accounts created after Nov 2023 must run a **14-day closed test with at least 12 testers** before requesting production access.

---

## 2. Apple App Store (iPhone & iPad)
1. **Enroll in the Apple Developer Program** at [developer.apple.com/programs](https://developer.apple.com/programs) (**$99/year**).
2. **Build the iOS app (requires macOS / Xcode):**
   - Sync this repo to GitHub, then open it on a Mac (or a cloud Mac CI such as **Xcode Cloud** or **Codemagic**).
   - Run:
     ```bash
     npm install --legacy-peer-deps
     npm run build
     npm install --no-save --legacy-peer-deps @capacitor/core@7 @capacitor/cli@7 @capacitor/ios@7
     npx cap add ios
     npx cap sync ios
     npx cap open ios
     ```
   - In **Xcode**, select your **Signing Team**, set Bundle Identifier to **`app.budgetledger.finance`**, choose **Product → Archive**, and upload to **App Store Connect / TestFlight**.
3. **Complete App Store Connect listing:**
   - Privacy Policy URL: `https://<your-published-domain>/privacy.html`
   - Category: **Finance**
   - Upload iPhone screenshots and fill out App Privacy details.
   - **Tip for Apple Review (Guideline 4.2):** Make sure you highlight native/interactive capabilities in review notes (biometric lock, offline caching, voice quick-logging, 3D savings jar, reminders/notifications, and daily journal/planner) and provide a test phone/login note if needed.
4. **Submit for Review** (typically 24–72 hours).
