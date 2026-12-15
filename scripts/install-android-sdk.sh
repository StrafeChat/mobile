#!/usr/bin/env bash
# Install the exact SDK/NDK the generated Expo project requests before Gradle starts.
# A partial or failed SDK download must fail the build, never select another NDK.
set -euo pipefail
sdk_root=${ANDROID_HOME:-${ANDROID_SDK_ROOT:?Android SDK root is required}}
manager=$(command -v sdkmanager || true)
if [ -z "$manager" ]; then manager="$sdk_root/cmdline-tools/latest/bin/sdkmanager"; fi
ndk=27.1.12297006
for attempt in 1 2 3; do
  if "$manager" --install "platforms;android-36" "build-tools;36.0.0" "ndk;$ndk"; then
    grep -Eq "^Pkg.Revision[[:space:]]*=[[:space:]]*${ndk//./\.}$" "$sdk_root/ndk/$ndk/source.properties"
    test -x "$sdk_root/ndk/$ndk/toolchains/llvm/prebuilt/linux-x86_64/bin/clang"
    exit 0
  fi
  if [ "$attempt" != 3 ]; then
    echo "Android SDK installation failed; retrying attempt $((attempt + 1))/3" >&2
    sleep 10
  fi
done
echo 'Android SDK installation failed after three attempts.' >&2
exit 1
