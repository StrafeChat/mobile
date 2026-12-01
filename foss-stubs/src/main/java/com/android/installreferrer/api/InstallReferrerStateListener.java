package com.android.installreferrer.api;

/** Compile-time stand-in (foss-stubs/README.md). */
public interface InstallReferrerStateListener {
  void onInstallReferrerSetupFinished(int responseCode);

  void onInstallReferrerServiceDisconnected();
}
