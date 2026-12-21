import Foundation
import Testing
@testable import MenuBarCore

let first = #"{"kind":"news","news":{"queue":[{"id":1,"title":"\u6d6a\u5b50\u56de\u982d","artist":"\u8304\u5b50\u86cb","seconds":200}],"index":0,"status":"paused","elapsed":70,"length":200,"reason":"","repeat":"all","heart":{"songId":1,"isLiked":true},"theme":"record-shop"}}"#

func shared(from line: String) throws -> Shared {
  guard case .news(let news) = try FromServer.decode(Data(line.utf8)) else { Issue.record("not news"); return .empty }
  return Shared.empty.applying(news)
}

@Test func firstNewsFillsEverything() throws {
  let now = try shared(from: first)
  #expect(now.queue.first?.title == "浪子回頭")
  #expect(now.status == .paused && now.elapsed == 70 && now.repeat == .all)
  #expect(now.heart == Heart(songId: 1, isLiked: true))
}

@Test func laterNewsChangesOnlyItsFields() throws {
  guard case .news(let news) = try FromServer.decode(Data(#"{"kind":"news","news":{"elapsed":71}}"#.utf8)) else { Issue.record("not news"); return }
  let now = try shared(from: first).applying(news)
  #expect(now.elapsed == 71 && now.status == .paused && now.heart != nil)
}

@Test func nullHeartClearsHeart() throws {
  guard case .news(let news) = try FromServer.decode(Data(#"{"kind":"news","news":{"heart":null}}"#.utf8)) else { Issue.record("not news"); return }
  #expect(try shared(from: first).applying(news).heart == nil)
}

@Test func otherMessages() throws {
  #expect(try FromServer.decode(Data(#"{"kind":"too-old"}"#.utf8)) == .tooOld)
  #expect(try FromServer.decode(Data(#"{"kind":"done","id":3}"#.utf8)) == .done(3))
  #expect(try FromServer.decode(Data(#"{"kind":"something-new"}"#.utf8)) == .unknown)
}

@Test func outgoingLines() throws {
  #expect(String(decoding: helloLine(), as: UTF8.self) == #"{"kind":"hello","protocol":1,"isWindow":false}"# + "\n")
  let wish = try JSONSerialization.jsonObject(with: wishLine(id: 2, wish: .skip(-1))) as! [String: Any]
  #expect(wish["kind"] as? String == "wish" && wish["id"] as? Int == 2)
  #expect((wish["wish"] as? [String: Any])?["step"] as? Int == -1)
}

@Test func lineBufferSplitsAcrossReads() {
  var buffer = LineBuffer()
  #expect(buffer.append(Data("{\"a\":1}\n{\"b\"".utf8)).count == 1)
  #expect(buffer.append(Data(":2}\n{\"c\":3}\n".utf8)).map { String(decoding: $0, as: UTF8.self) } == [#"{"b":2}"#, #"{"c":3}"#])
}

@Test func protocolMatchesTheServer() throws {
  let source = try String(contentsOf: URL(fileURLWithPath: #filePath).appending(path: "../../../../core/protocol.ts").standardized, encoding: .utf8)
  let match = try #require(source.firstMatch(of: /export const PROTOCOL = (\d+)/))
  #expect(Int(match.1) == protocolVersion)
}

@Test func seekWish() throws {
  let line = try JSONSerialization.jsonObject(with: wishLine(id: 4, wish: .seek(-12.5))) as! [String: Any]
  let wish = line["wish"] as! [String: Any]
  #expect(wish["kind"] as? String == "seek" && wish["seconds"] as? Double == -12.5)
}
