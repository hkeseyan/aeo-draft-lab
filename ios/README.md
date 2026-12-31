# AEO Draft Lab — Native iOS Companion (SwiftUI)

Glanceable, read-only native iOS companion for [AEO Draft Lab](https://aeo-draft-lab.hkeseyan.workers.dev), built with SwiftUI + `URLSession` + `ASWebAuthenticationSession` + iOS Keychain (zero third-party dependencies).

## Generate & Run in Xcode

```bash
cd ios
xcodegen generate
open AEODraftLab.xcodeproj
```

Or build and run the unit test suite (`AEODraftLabTests`) from the command line on an iOS Simulator:

```bash
cd ios
xcodegen generate
xcodebuild -project AEODraftLab.xcodeproj \
  -scheme AEODraftLab \
  -destination 'platform=iOS Simulator,name=iPhone 17' \
  CODE_SIGNING_ALLOWED=NO \
  test
```

## Architecture

- **Auth (`Auth/`)**: `ASWebAuthenticationSession` with OAuth2 PKCE (`S256`) against `/auth/mobile/start` → Google OAuth admin sign-in → `/auth/mobile/finish` → `aeodraftlab://auth/callback` → `/auth/mobile/token`. Opaque Bearer access & refresh tokens are stored strictly in iOS Keychain (`kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`) and never written to `UserDefaults`.
- **Networking (`Networking/DraftLabAPI.swift`)**: Typed `async/await` client with automatic single-flight `401` refresh-token rotation and strict read-only platform boundaries (no Yahoo/Sleeper/Fantrax roster, waiver, or trade mutations).
- **Theme (`Theme/DesignTokens.swift`)**: Shared navy-slate dark palette and 5-state coverage badges (`VERIFIED_SAFE`, `ACTION_REQUIRED`, `PARTIAL`, `UNVERIFIED`, `ERROR`) aligned with `public/index.html` and `public/coverage-ui.js`.
- **Offline Preview Mode**: Available from the sign-in screen (`Preview Sample Data`) with a visible `SAMPLE PREVIEW` banner so UI/UX reviews and Simulator walkthroughs work without live credentials.

## Phase 2 (After Apple Developer Program Enrollment)

1. Set your `DEVELOPMENT_TEAM` in `ios/project.yml` (or Xcode Signing & Capabilities).
2. Enable the **Push Notifications** capability (`aps-environment`) and create an APNs `.p8` Auth Key in App Store Connect.
3. Add Cloudflare Worker secrets (`APNS_KEY_P8`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID`) and ship PR #2 (`/api/mobile/devices` + deduplicated actionable APNs dispatch).
