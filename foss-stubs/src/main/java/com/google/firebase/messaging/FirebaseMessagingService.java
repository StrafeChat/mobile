package com.google.firebase.messaging;

import android.app.Service;
import android.content.Intent;
import android.os.IBinder;

/** Compile-time stand-in (foss-stubs/README.md). */
public abstract class FirebaseMessagingService extends Service {
  public void onMessageReceived(RemoteMessage message) {}

  public void onNewToken(String token) {}

  public void onDeletedMessages() {}

  public void onMessageSent(String messageId) {}

  public void onSendError(String messageId, Exception exception) {}

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }
}
