# foss-stubs

The foss distribution of the Android app (`STRAFE_DISTRIBUTION=foss`) contains no non-free
Google library, and builds from source without one. Two Expo modules are written against such
libraries for features this app never uses on Android:

- `expo-notifications` against `firebase-messaging` (Expo's own remote push - the app draws its
  own pushes, `modules/strafe-push`);
- `expo-application` against Google Play's `installreferrer` (the app only reads its version).

This library declares just the classes and members those modules name, so they compile. Every
method throws: nothing in the app calls them, and the classes are `compileOnly` - they are never
packaged, so the APK has no `com.google.firebase`, `com.google.android.gms` or
`com.android.installreferrer` class at all. The real libraries are excluded from every
configuration of a foss build.

The play distribution does not use this; it has the real libraries.

If an Expo update makes the foss build fail to compile with an unresolved Google symbol, add
that member here, throwing like the others.
