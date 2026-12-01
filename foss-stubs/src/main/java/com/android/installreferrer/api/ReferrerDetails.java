package com.android.installreferrer.api;

/** Compile-time stand-in (foss-stubs/README.md). */
public class ReferrerDetails {
  private ReferrerDetails() {}

  public String getInstallReferrer() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public long getReferrerClickTimestampSeconds() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public long getInstallBeginTimestampSeconds() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public boolean getGooglePlayInstantParam() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }
}
