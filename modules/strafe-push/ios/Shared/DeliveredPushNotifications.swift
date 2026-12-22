import Foundation
import UserNotifications

/// The Strafe notifications sitting in Notification Center, found by their thread identifiers.
enum DeliveredPushNotifications {
  /**
   Removes matching delivered notifications, bounded by readThrough when present, then reports how many were removed
   and how many room conversations are left (what the badge approximates).
   */
  static func remove(
    matching shouldRemove: @escaping (_ threadIdentifier: String) -> Bool,
    readThrough: String? = nil,
    center: UNUserNotificationCenter = .current(),
    completion: @escaping (_ removed: Int, _ remainingRooms: Int) -> Void
  ) {
    center.getDeliveredNotifications { notifications in
      let selection = PushReadCleanup.select(
        notifications.map { notification in
          PushReadCleanup.Entry(
            identifier: notification.request.identifier,
            thread: notification.request.content.threadIdentifier,
            messageID: PushReadCleanup.messageID(in: notification.request.content.userInfo)
          )
        },
        matching: shouldRemove,
        readThrough: readThrough
      )
      let identifiers = selection.identifiers
      if !identifiers.isEmpty {
        center.removeDeliveredNotifications(withIdentifiers: identifiers)
      }
      completion(identifiers.count, selection.remainingRooms)
    }
  }

  /**
   The badge for a new message: the room conversations with a notification showing, this one
   included. An approximation of unread rooms (the server keeps no badge count); the running app
   replaces it with the exact number whenever it is in the foreground.
   */
  static func badge(
    including threadIdentifier: String,
    center: UNUserNotificationCenter = .current(),
    completion: @escaping (Int) -> Void
  ) {
    center.getDeliveredNotifications { notifications in
      var rooms = Set(notifications.map(\.request.content.threadIdentifier).filter(PushThread.isRoom))
      rooms.insert(threadIdentifier)
      completion(rooms.count)
    }
  }
}
