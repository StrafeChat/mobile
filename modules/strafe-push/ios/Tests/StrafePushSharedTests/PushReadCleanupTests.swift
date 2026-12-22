import XCTest
@testable import StrafePushShared

final class PushReadCleanupTests: XCTestCase {
  private let room = "strafe:acct1:room:5"

  func testDelayedReadKeepsNewerNotificationsAndOtherAccounts() {
    let other = "strafe:acct2:room:5"
    let entries: [PushReadCleanup.Entry] = [
      .init(identifier: "old", thread: room, messageID: "8"),
      .init(identifier: "read", thread: room, messageID: "9"),
      .init(identifier: "new", thread: room, messageID: "10"),
      .init(identifier: "other-account", thread: other, messageID: "8"),
      .init(identifier: "unknown", thread: room, messageID: nil),
      .init(identifier: "malformed", thread: room, messageID: "invalid"),
      .init(identifier: "call", thread: "strafe:acct1:call:5", messageID: nil),
    ]
    let result = PushReadCleanup.select(entries, matching: { $0 == self.room }, readThrough: "9")
    XCTAssertEqual(result.identifiers, ["old", "read"])
    XCTAssertEqual(result.remainingRooms, 2)
    let retry = PushReadCleanup.select(
      entries.filter { !result.identifiers.contains($0.identifier) },
      matching: { $0 == self.room }, readThrough: "9"
    )
    XCTAssertEqual(retry.identifiers, [])
    XCTAssertEqual(retry.remainingRooms, 2)
  }

  func testReadCursorAdvancesWithoutRoundingLargeIDs() {
    let entries: [PushReadCleanup.Entry] = [
      .init(identifier: "read", thread: room, messageID: "2133927402211270656"),
      .init(identifier: "new", thread: room, messageID: "2133927402211270657"),
    ]
    let first = PushReadCleanup.select(entries, matching: { $0 == self.room }, readThrough: "2133927402211270656")
    XCTAssertEqual(first.identifiers, ["read"])
    XCTAssertEqual(first.remainingRooms, 1)
    let next = PushReadCleanup.select(entries, matching: { $0 == self.room }, readThrough: "2133927402211270657")
    XCTAssertEqual(next.identifiers, ["read", "new"])
    XCTAssertEqual(next.remainingRooms, 0)
  }

  func testUnknownOrInvalidCursorCannotDeleteNotifications() {
    for cursor in ["", "0", "09", "-1", "1.5", "９", "999999999999999999999"] {
      XCTAssertFalse(PushReadCleanup.validID(cursor))
      XCTAssertFalse(PushReadCleanup.atOrBefore("9", cursor))
    }
    for message in [nil, "", "0", "09", "bad"] as [String?] {
      XCTAssertFalse(PushReadCleanup.atOrBefore(message, "10"))
    }
    XCTAssertTrue(PushReadCleanup.atOrBefore("9", "10"))
    XCTAssertFalse(PushReadCleanup.atOrBefore("10", "9"))
  }

  func testReadsRequireAValidCursorInTheEncryptedPayload() {
    for json in [
      #"{"v":1,"t":"read","uid":"100","rid":"5"}"#,
      #"{"v":1,"t":"read","uid":"100","rid":"5","mid":"bad"}"#,
      #"{"v":1,"t":"read","uid":"100","rid":"5","mid":9}"#,
    ] {
      guard case .malformed = PushPayload.parse(Data(json.utf8)) else {
        return XCTFail("read without an exact cursor was accepted")
      }
    }
  }

  func testRoutingUsesOnlyRenderedMessageMetadata() {
    XCTAssertEqual(PushReadCleanup.messageID(in: ["body": ["strafe": ["t": "msg", "mid": "9"]]]), "9")
    XCTAssertNil(PushReadCleanup.messageID(in: ["body": ["strafe": ["t": "msg", "mid": 9]]]))
    XCTAssertNil(PushReadCleanup.messageID(in: ["body": ["strafe": ["t": "call", "mid": "9"]]]))
    XCTAssertNil(PushReadCleanup.messageID(in: ["body": "unknown"]))
    XCTAssertNil(PushReadCleanup.messageID(in: [:]))
  }

  func testCallEndAndExplicitRoomClearingRemainUnbounded() {
    let call = "strafe:acct1:call:5"
    let entries: [PushReadCleanup.Entry] = [
      .init(identifier: "call", thread: call, messageID: nil),
      .init(identifier: "msg", thread: room, messageID: "10"),
    ]
    let result = PushReadCleanup.select(entries, matching: { $0 == call }, readThrough: nil)
    XCTAssertEqual(result.identifiers, ["call"])
    XCTAssertEqual(result.remainingRooms, 1)
    let clear = PushReadCleanup.select(entries, matching: { $0 == self.room }, readThrough: nil)
    XCTAssertEqual(clear.identifiers, ["msg"])
    XCTAssertEqual(clear.remainingRooms, 0)
  }
}
