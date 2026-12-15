# Publishing Strafe Mobile

This guide covers submitting Strafe to **F-Droid (FOSS build)**, **Google Play**, and the **Apple App Store**.

## Version bump checklist (all stores)

Before cutting a store release tag (`vX.Y.Z`):

1. Bump the full version in `package.json` and `package-lock.json`. In `app.json`, use its numeric base in `expo.version` (native stores require it), its full value in `expo.extra.releaseVersion`, and increment `expo.android.versionCode` and `expo.ios.buildNumber`. Run `npm run check:release`.
2. Add `fastlane/metadata/android/en-US/changelogs/<versionCode>.txt` (max 500 characters).
3. Update `fdroid/chat.strafe.mobile.yml` (`versionName`, `versionCode`, `commit`, `CurrentVersion`, `CurrentVersionCode`) and verify `srclibs` versions match `package-lock.json` (`hermes-compiler`, `esbuild`, `@matrix-org/matrix-sdk-crypto-wasm`).
4. Run all verification checks:
   ```bash
   npm run typecheck && npm run lint && npm test && npm run check:i18n && npm run check:overrides && npm run check:perm-bits && npm run check:drift
   ```
5. Tag and push `vX.Y.Z` so `.github/workflows/build.yml` builds the `play` APK + AAB and `foss` APK.

---

## 1. F-Droid (FOSS build)

### What is already configured
- `STRAFE_DISTRIBUTION=foss` strips all Google/Firebase/Play Services/InstallReferrer dependencies and manifest entries (`plugins/withStrafePushAndroid.js`, `foss-stubs/`), shipping UnifiedPush-only notifications.
- `fdroid/chat.strafe.mobile.yml` builds `hermesc`, `esbuild`, and `matrix-sdk-crypto-wasm` from source, matches `LICENSE` (`AGPL-3.0-only`), and raises Gradle heap/metaspace (`-Xmx6g -XX:MaxMetaspaceSize=1536m`) so release packaging does not OOM.
- Fastlane text metadata and 512x512 icon live in `fastlane/metadata/android/en-US/`.

### Remaining manual steps to submit
1. **Add store graphics** (recommended for a complete F-Droid listing):
   - `fastlane/metadata/android/en-US/images/featureGraphic.png` (1024x500 PNG)
   - `fastlane/metadata/android/en-US/images/phoneScreenshots/1.png` .. `4.png` (portrait phone screenshots)
2. **Test the recipe locally with `fdroidserver`** (see `fdroid/README.md`):
   ```bash
   fdroid checkupdates --auto chat.strafe.mobile
   fdroid build -v -l chat.strafe.mobile
   fdroid scanner --verbose chat.strafe.mobile
   ```
3. **Open a Merge Request on `gitlab.com/fdroid/fdroiddata`**:
   - Copy `fdroid/chat.strafe.mobile.yml` to `metadata/chat.strafe.mobile.yml` in your fork of `fdroiddata`.
   - Run `fdroid rewritemeta chat.strafe.mobile` and `fdroid lint chat.strafe.mobile`.
   - Be prepared to address two upstream native Maven binaries if a reviewer asks:
     - `io.github.webrtc-sdk:android-prefixed` (pulled by `@livekit/react-native-webrtc`)
     - `io.github.ronickg:openssl-static` (pulled by `react-native-quick-crypto`)

---

## 2. Google Play

### What is already configured
- `compileSdkVersion` / `targetSdkVersion` default to API 36 (exceeding Play's API 35+ requirement); `minSdkVersion` is 26.
- 16 KB page-size alignment is verified across all 64-bit native libraries (`arm64-v8a`, `x86_64`).
- Photo/video storage permissions are blocked (`READ_MEDIA_*`, `READ_EXTERNAL_STORAGE`), unused `SYSTEM_ALERT_WINDOW`, `expo-background-task`, and `FOREGROUND_SERVICE_MEDIA_PLAYBACK` are removed.
- `.github/workflows/build.yml` produces a signed `.aab` (`strafe-android-play-aab`) for `play`, and `eas.json` defines `production` (`app-bundle`).
- In-app account deletion (`Settings -> Security -> Delete account`) and public web account deletion (`https://app.strafe.chat/delete-account`) are implemented.

### Remaining manual steps in Play Console
1. **Provision an upload keystore & GitHub secrets** (never upload a debug-signed bundle):
   ```bash
   keytool -genkeypair -v -storetype PKCS12 -keystore strafe-upload.keystore \
     -alias strafe-upload -keyalg RSA -keysize 2048 -validity 10000
   base64 -w0 strafe-upload.keystore
   ```
   Set repository secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, plus FCM variables (`STRAFE_FCM_PROJECT_ID`, `STRAFE_FCM_APP_ID`, `STRAFE_FCM_API_KEY`, `STRAFE_FCM_SENDER_ID`). Enroll the app in **Play App Signing**.
2. **Host required legal URLs** (on `strafe.chat`):
   - **Privacy Policy URL** (required by Play & Apple)
   - **Child Safety Standards (CSAE) URL** (required by Google Play for social/messaging apps)
   - **Account deletion URL**: `https://app.strafe.chat/delete-account`
3. **Play Console store listing**:
   - Do **not** reuse `fastlane/metadata/android/en-US/full_description.txt` verbatim on Google Play without editing the "Notifications without Google" section, since the `play` build includes Firebase Cloud Messaging (alongside UnifiedPush).
   - Upload app icon (512x512), feature graphic (1024x500), and at least 2 phone screenshots (plus 7"/10" tablet screenshots).
4. **Foreground Service declarations** (App content -> Foreground service permissions):
   - Declare and attach a short screen-recording video for the 3 used types:
     - `FOREGROUND_SERVICE_MICROPHONE` (ongoing E2EE voice call)
     - `FOREGROUND_SERVICE_CAMERA` (ongoing E2EE video call)
     - `FOREGROUND_SERVICE_MEDIA_PROJECTION` (in-call screen sharing)
5. **Data Safety form**:
   - Declare: Email address, Date of birth (age check), User IDs, User messages/photos/videos/audio (encrypted in transit; PMs/group PMs and opted-in rooms end-to-end encrypted), Device/FCM push tokens (Play build).
   - Mark **Data is encrypted in transit**, **No data shared with third parties for advertising/tracking**, and **Users can request data/account deletion**.
6. **Optional security tightening**:
   - `app.json` currently keeps `usesCleartextTraffic: true` so self-hosters can test local HTTP instances. If Play's pre-launch security scan warns on cleartext traffic, scope cleartext to local/RFC1918 addresses with a `network_security_config.xml` plugin or restrict it to debug builds.

---

## 3. Apple App Store

### What is already configured
- Bundle ID: `chat.strafe.mobile` + Notification Service Extension `chat.strafe.mobile.NotificationService` (`plugins/withStrafePushIos.js`, App Group `group.chat.strafe.mobile`, shared keychain group, Time Sensitive Notifications, matching versions).
- `UIBackgroundModes` uses `["audio", "remote-notification"]` (unused `voip`, `fetch`, and `processing` modes have been removed to comply with Guideline 2.5.4).
- `PrivacyInfo.xcprivacy` / `ios.privacyManifests` declared for both the main app (`app.json`) and `StrafeNotificationService` (`plugins/withStrafePushIos.js`), with `NSPrivacyTracking: false` and required-reason API codes (`UserDefaults`, `FileTimestamp`, `SystemBootTime`, `DiskSpace`).
- `ITSAppUsesNonExemptEncryption: false` set in `app.json` (see Export Compliance below).
- Unused `NSFaceIDUsageDescription` removed (`expo-secure-store` `faceIDPermission: false`), `NSCameraUsageDescription` aligned across plugins, and `"Public beta"` label removed from Settings UI (Guideline 2.2).
- In-app account deletion (Guideline 5.1.1(v)), user/space reporting, and blocking (Guideline 1.2) are implemented.

### Remaining manual steps in Apple Developer Portal & App Store Connect
1. **Register identifiers & capabilities** in Apple Developer Portal:
   - App ID `chat.strafe.mobile`: enable **App Groups** (`group.chat.strafe.mobile`), **Push Notifications**, **Time Sensitive Notifications**, and **Keychain Sharing**.
   - App ID `chat.strafe.mobile.NotificationService`: enable **App Groups** (`group.chat.strafe.mobile`) and **Keychain Sharing**.
   - Add your `appleTeamId` in `app.json` (or sign interactively with `eas build`).
2. **Build & submit via EAS** (recommended, handles extension provisioning automatically via `extra.eas.build.experimental.ios.appExtensions`):
   ```bash
   npx eas login
   npx eas build --platform ios --profile production
   npx eas submit --platform ios --profile production
   ```
   *(If archiving locally with `xcodebuild`, ensure `aps-environment` is `production` in the Release provisioning profile.)*
3. **Export Compliance (E2EE)**:
   - Strafe uses real end-to-end encryption (Olm/Megolm, AES-GCM, RFC 8291 Web Push, LiveKit E2EE).
   - `ITSAppUsesNonExemptEncryption: false` relies on the US EAR 742.15(b) exemption for publicly available open-source encryption software — send the one-time TSU public-availability notification email to BIS/NSA (`crypt@bis.doc.gov` and `enc@nsa.gov`) pointing to `https://github.com/StrafeChat/mobile` before shipping, and check French encryption declaration requirements if distributing in France. If you prefer not to rely on the exemption, set `ITSAppUsesNonExemptEncryption: true` and complete App Store Connect's export compliance questionnaire.
4. **Guideline 1.2 (User-Generated Content)**:
   - Host public **Privacy Policy**, **Terms of Service / EULA** (explicitly stating zero tolerance for objectionable content or abusive users), and **Support URL** on `strafe.chat`, and link them in App Store Connect and the registration screen before App Review.
5. **App Review Notes**:
   - Provide a demo account on `app.strafe.chat` (username/password) in App Store Connect's Review Notes so reviewers can test chat, rooms, reporting, blocking, and account deletion without needing an invite code or hitting registration rate limits.
   - Note that the app connects to any self-hosted Strafe instance (defaulting to `app.strafe.chat`) and that E2EE voice/video calls can be tested in any PM or voice room.
