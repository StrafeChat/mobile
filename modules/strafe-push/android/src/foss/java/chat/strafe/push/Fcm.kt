package chat.strafe.push

import android.content.Context

/** Which distribution this is: `foss`, built without Firebase or any other Google library. */
internal const val DISTRIBUTION = "foss"

/**
 * The foss distribution has no Firebase Cloud Messaging: pushes come through a UnifiedPush
 * distributor only (UnifiedPushSupport.kt). The play distribution's Fcm (src/play) is the
 * real one; this keeps the same shape so the rest of the module is shared.
 */
internal object Fcm {
  fun isConfigured(context: Context): Boolean = false

  fun isAvailable(context: Context): Boolean = false

  fun ensureApp(context: Context) = Unit

  fun token(context: Context): String? = null

  fun release(context: Context) {
    PushStore.get(context).fcmToken = null
  }
}
