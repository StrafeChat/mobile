# Strafe mobile

[Strafe](https://github.com/StrafeChat) for Android and iOS: a native app built with React
Native and Expo. It works with any Strafe instance, and has the same end-to-end encryption,
voice and video, federation and settings as the web and desktop apps.

The app is in preview. Android builds are on the
[releases page](https://github.com/StrafeChat/mobile/releases); iOS builds are not published
yet.

## How it is built

The screens are native, but the logic is not rewritten. The web client
([web.strafe.chat](https://github.com/StrafeChat/web.strafe.chat)) is a pinned submodule in
`web/`, and the app imports its stores, API client and libraries directly. Gateway handling,
unread counts, message paging, permissions and encryption are therefore one implementation,
shared with the web, and a fix there reaches both.

- **Shims** (`src/platform/shims/`) give that code the browser APIs it expects: storage,
  WebCrypto, `window` events and the like.
- **Overrides** (`src/platform/overrides/`) swap the few web modules that need a browser
  (IndexedDB, WebAssembly, Web Audio) for mobile versions with the same exports.
- **Encryption**: Hermes has no WebAssembly, so the Olm/Megolm engine
  (`@matrix-org/matrix-sdk-crypto-wasm`) runs in a hidden WebView, behind a facade with the
  same API. Same library and wire format as the web.
- **Push notifications** are standard Web Push, encrypted to the device and decrypted on it.
  The `play` build uses Firebase and APNs through a relay that cannot read them; the `foss`
  build uses [UnifiedPush](https://unifiedpush.org) and contains no Google code.

## Running it

You need Node.js 22 or newer, plus Android Studio (Android) or Xcode (iOS).

```bash
git clone --recursive https://github.com/StrafeChat/mobile.git
cd mobile
npm ci
npm run android   # or: npm run ios
```

Checks: `npm run typecheck`, `npm run lint`, `npm test`, `npm run check:i18n`,
`npm run check:overrides` and `npm run check:drift`.

To pick up newer web client code, move the `web/` submodule and commit the new pointer.

## Layout

| Path | What |
| --- | --- |
| `src/app/` | Routes (expo-router). |
| `src/features/` | Feature UI: chat, composer, rooms, settings, voice and so on. |
| `src/ui/`, `src/theme/` | The design system and the theme taken from your appearance settings. |
| `src/platform/` | Shims, overrides, the crypto host, notifications. |
| `src/bridge/` | Reading Solid stores from React. |
| `modules/strafe-push/` | The native half of push notifications (Kotlin and Swift). |
| `fdroid/`, `fastlane/` | F-Droid recipe and store listings. |
| `web/` | The web client (submodule). Don't edit it from here. |

Releasing to the stores is covered in [docs/PUBLISHING.md](docs/PUBLISHING.md). Contributors
should read [AGENTS.md](AGENTS.md) first.

## Licence

AGPL-3.0. See [LICENSE](LICENSE).
