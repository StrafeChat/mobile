import Foundation

/// Shared selection rules for the app's silent-push path and the alert extension.
/// Unknown notification IDs stay visible: they cannot be proven read.
enum PushReadCleanup {
  struct Entry {
    let identifier: String
    let thread: String
    let messageID: String?
  }

  struct Selection {
    let identifiers: [String]
    let remainingRooms: Int
  }

  /// Decimal snowflakes are compared as strings, without floating-point rounding.
  static func validID(_ value: String) -> Bool {
    !value.isEmpty && value.utf8.count <= 20 && value.utf8.first != 48 &&
      value.utf8.allSatisfy { $0 >= 48 && $0 <= 57 }
  }

  static func atOrBefore(_ messageID: String?, _ cursor: String) -> Bool {
    guard let messageID, validID(messageID), validID(cursor) else { return false }
    if messageID.utf8.count != cursor.utf8.count {
      return messageID.utf8.count < cursor.utf8.count
    }
    return messageID <= cursor
  }

  /// The extension stores routing here after stripping the encrypted push body.
  static func messageID(in userInfo: [AnyHashable: Any]) -> String? {
    guard let body = userInfo["body"] as? [String: Any],
      let routing = body["strafe"] as? [String: Any], routing["t"] as? String == "msg",
      let id = routing["mid"] as? String, validID(id) else { return nil }
    return id
  }

  static func select(
    _ entries: [Entry], matching shouldRemove: (String) -> Bool, readThrough: String?
  ) -> Selection {
    var identifiers: [String] = []
    var remainingRooms = Set<String>()
    for entry in entries {
      let withinRead = readThrough.map { atOrBefore(entry.messageID, $0) } ?? true
      if shouldRemove(entry.thread) && withinRead {
        identifiers.append(entry.identifier)
      } else if PushThread.isRoom(entry.thread) {
        remainingRooms.insert(entry.thread)
      }
    }
    return Selection(identifiers: identifiers, remainingRooms: remainingRooms.count)
  }
}
