# The foss distribution leaves every Google library out of the app, but expo-notifications is
# compiled against firebase-messaging (its remote-push paths, which Android never calls here:
# the app draws its own pushes). Don't let a minified build fail on the classes it names.
-dontwarn com.google.firebase.**
-dontwarn com.google.android.gms.**
-dontwarn com.google.android.datatransport.**
-dontwarn com.android.installreferrer.**
