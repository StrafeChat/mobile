# F-Droid

`chat.strafe.mobile.yml` is the app's F-Droid metadata, to be submitted to
[fdroiddata](https://gitlab.com/fdroid/fdroiddata) as `metadata/chat.strafe.mobile.yml`. F-Droid
builds the app itself, from this repository's source, with free software only, and signs it with
its own key.

## What the recipe does

- **Builds the foss distribution** (`STRAFE_DISTRIBUTION=foss`, app.config.js): no Firebase,
  Google Play services, Google's datatransport or the Play Install Referrer, at compile time
  either. `expo-notifications` and `expo-application` compile against `foss-stubs/` (never
  packaged). Notifications come through UnifiedPush (`deploy/docs/PUSH.md` in StrafeChat/deploy).
  The `sed` lines in `prebuild` delete the dependency lines that name those libraries, which a
  foss build excludes anyway, so the scanner finds nothing to object to.
- **Compiles Expo's modules from source** (`package.json`, `expo.autolinking.android.buildFromSource`)
  rather than using the AARs Expo ships in `node_modules`.
- **Installs dependencies without install scripts** (`npm ci --ignore-scripts`), because those
  would run prebuilt binaries. The scanner then deletes every remaining binary in
  `node_modules` (`scandelete`): iOS frameworks, Expo's precompiled modules, prebuilt tools.
  `scanignore` keeps a few libraries' `build.gradle` files, which it only flags for naming
  directories inside `node_modules` as maven repositories.
- **Builds from source the three binaries the build actually runs**, as srclibs:
  - the end-to-end encryption engine, `@matrix-org/matrix-sdk-crypto-wasm`, from
    [matrix-rust-sdk-crypto-wasm](https://github.com/matrix-org/matrix-rust-sdk-crypto-wasm) at
    the same version. It does what the project's `scripts/build.sh` does, but runs `cargo`,
    `wasm-bindgen` (built from crates.io at the version in its `Cargo.lock`) and `wasm-opt`
    (Debian's binaryen) directly, because wasm-pack would download prebuilt copies of those
    two. Rust is pinned, and `rustup-init` is checked against its published SHA-256. The
    engine's dependencies need Rust 1.96 or newer.
  - [esbuild](https://github.com/evanw/esbuild), for the install scripts skipped above
    (`postinstall`: the crypto host page and the captcha widget), passed in as
    `ESBUILD_BINARY_PATH`.
  - `hermesc`, from [Hermes](https://github.com/facebook/hermes) at the tag React Native pins
    (`node_modules/react-native/sdks/.hermesv1version`), passed in as `STRAFE_HERMESC`
    (`plugins/withHermesCompiler.js`). It emits the same bytecode version (98) as the prebuilt
    one, which is what the Hermes runtime checks.
- **Leaves the APK unsigned** (`STRAFE_ANDROID_UNSIGNED=1`) for F-Droid to sign.

The listing comes from `fastlane/metadata/android/` (title, descriptions, icon, and a
changelog per versionCode: add `changelogs/<versionCode>.txt` with each release).

## When React Native, Expo or the crypto package is upgraded

Update the srclib versions to match `node_modules`:

- `hermes@...`: `node_modules/react-native/sdks/.hermesv1version`;
- `esbuild@v...`: `node_modules/esbuild/package.json`;
- `matrix-sdk-crypto-wasm@v...`: the package's version, and `wasm-bindgen-cli --version` to the
  `wasm-bindgen` version in that tag's `Cargo.lock`; raise the Rust toolchain if its
  dependencies ask for a newer one;
- the `scanignore` list, if a build fails on an "unknown maven repo" in a library's gradle file;
- the `sed` lines, if `fdroid scanner` reports a Google library by name.

## Testing locally

With fdroidserver (`pip install fdroidserver`) in a directory laid out like fdroiddata:
`metadata/chat.strafe.mobile.yml` (with `commit` set to a pushed commit and the version that
commit's `app.json` has), `srclibs/{hermes,esbuild,matrix-sdk-crypto-wasm}.yml` (each just
`RepoType: git` and `Repo: <url>`), fdroiddata's `config/categories.yml`, and a `config.yml`
with `sdk_path` and `ndk_paths: {r27b: ...}`:

```
fdroid lint chat.strafe.mobile
fdroid build -v -l chat.strafe.mobile
```

A local build skips `sudo:` - the machine needs Node, CMake, Ninja, Go and binaryen itself -
and needs a `gradle` command: on F-Droid's server that is `gradlew-fdroid`, which runs the
Gradle version `android/gradle/wrapper/gradle-wrapper.properties` names (fdroidserver deletes the
project's own wrapper).

## Submitting

1. Fork fdroiddata on GitLab and add `metadata/chat.strafe.mobile.yml` from here, with `commit`
   set to the release tag, and `srclibs/` entries for any of the three srclibs fdroiddata does
   not have yet.
2. `fdroid readmeta && fdroid rewritemeta chat.strafe.mobile && fdroid lint chat.strafe.mobile`.
3. Open a merge request with fdroiddata's "App inclusion" template. F-Droid's CI builds it on
   their server; reviewers may ask for changes.

Later, optionally: reproducible builds, so F-Droid ships the APK signed with our key and people
can move between the GitHub and F-Droid versions without reinstalling.

The Play and GitHub builds are unaffected: the play distribution keeps Firebase, and the GitHub
release carries a foss APK of its own signed with our key.
