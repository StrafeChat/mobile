package com.google.firebase.messaging;

import com.google.android.gms.tasks.Task;

/** Compile-time stand-in (foss-stubs/README.md). */
public class FirebaseMessaging {
  private FirebaseMessaging() {}

  public static FirebaseMessaging getInstance() {
    throw new IllegalStateException("Not in the foss build of Strafe");
  }

  public Task<String> getToken() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public Task<Void> deleteToken() {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public Task<Void> subscribeToTopic(String topic) {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public Task<Void> unsubscribeFromTopic(String topic) {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }

  public boolean isAutoInitEnabled() {
    return false;
  }

  public void setAutoInitEnabled(boolean enabled) {
    throw new UnsupportedOperationException("Not in the foss build of Strafe");
  }
}
