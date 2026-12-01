# F-Droid

`chat.strafe.mobile.yml` is a **draft** of the app's F-Droid metadata, to be submitted to
[fdroiddata](https://gitlab.com/fdroid/fdroiddata) as `metadata/chat.strafe.mobile.yml`. F-Droid
builds the app itself, from this repository's source, with free software only, and signs it
with its own key.

## Settled

- **No non-free code.** `STRAFE_DISTRIBUTION=foss` (app.config.js) builds without Firebase,
  Google Play services, Google's datatransport or the Play Install Referrer - at compile time
  as well: the two Expo modules written against them compile against `foss-stubs/` instead,
  and those classes are never packaged. Notifications come through UnifiedPush
  (`deploy/docs/PUSH.md` in StrafeChat/deploy). CI fails the foss build if any of those
  libraries resolves into it.
- **No prebuilt Expo modules.** `package.json` (`expo.autolinking.android.buildFromSource`)
  compiles every Expo module from source rather than from the AARs Expo ships in
  `node_modules`.
- **Unsigned output.** `STRAFE_ANDROID_UNSIGNED=1` makes `assembleRelease` write
  `app-release-unsigned.apk` for F-Droid to sign.
- **Listing.** `fastlane/metadata/android/` (title, descriptions, icon, a changelog per
  versionCode), which F-Droid reads from this repository. Add `changelogs/<versionCode>.txt`
  with each release.
- **License.** GPL-3.0-only (`LICENSE`).

## Not yet settled

These are what F-Droid's scanner flags in `node_modules` after `npm ci`, and they have to be
rebuilt from source or shown to be unused before the recipe builds:

1. **`hermesc`** (`node_modules/hermes-compiler`, MIT). It compiles the JavaScript bundle to
   Hermes bytecode during the release build, so it must be built from the Hermes source at the
   matching tag and passed to the build (`react { hermesCommand = ... }`).
2. **The crypto engine** (`@matrix-org/matrix-sdk-crypto-wasm`, Apache-2.0): its
   `matrix_sdk_crypto_wasm_bg.wasm` is compiled from Rust. Rebuild it from
   [matrix-rust-sdk-crypto-wasm](https://github.com/matrix-org/matrix-rust-sdk-crypto-wasm) at
   the same version with wasm-pack and replace the package's `pkg/` with the result (its
   JavaScript glue and the wasm must come from the same build). `postinstall`
   (`crypto-host/build.mjs`) then copies it into the app and pins its hash.
3. **Tooling binaries** that the release build probably never loads: `lightningcss` and
   `@unrs/resolver-binding` native modules, gradle wrappers inside library packages. To confirm
   with `scandelete: node_modules` and a build.
4. **Node.js** on F-Droid's build server (Debian): Expo SDK 57 / React Native 0.86 need a
   recent Node 20 or newer.

None of this has been through `fdroidserver` yet. The next step is running `fdroid build` on
the recipe locally, which settles the items above.

## Submitting

1. Fork fdroiddata on GitLab, add `metadata/chat.strafe.mobile.yml` from here, filling in
   `commit` with the release tag's commit and the TODOs above.
2. `fdroid readmeta && fdroid rewritemeta chat.strafe.mobile && fdroid lint chat.strafe.mobile`,
   then `fdroid build -v -l chat.strafe.mobile`.
3. Open a merge request with fdroiddata's "App inclusion" template.

Later, optionally: reproducible builds, so F-Droid ships the APK signed with our key and people
can move between the GitHub and F-Droid versions without reinstalling.

The Play and GitHub builds are unaffected: they are the play distribution, with Firebase.
