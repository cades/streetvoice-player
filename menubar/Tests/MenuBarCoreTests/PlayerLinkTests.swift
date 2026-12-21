import Foundation
import Testing
@testable import MenuBarCore

struct Timeout: Error {}

final class Events: @unchecked Sendable {
  private let lock = NSLock()
  private var items: [LinkEvent] = []

  func push(_ event: LinkEvent) {
    lock.lock(); defer { lock.unlock() }
    items.append(event)
  }

  func take(_ matches: (LinkEvent) -> Bool) -> LinkEvent? {
    lock.lock(); defer { lock.unlock() }
    guard let index = items.firstIndex(where: matches) else { return nil }
    let event = items[index]
    items.removeFirst(index + 1)
    return event
  }
}

final class TestPlayer {
  static let repo = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().path

  let folder: String
  private var process: Process?
  private var links: [PlayerLink] = []
  private let events = Events()

  init() throws {
    var template = Array("/tmp/sv-XXXXXX".utf8CString)
    guard let made = mkdtemp(&template) else { throw CocoaError(.fileWriteUnknown) }
    folder = String(cString: made)
    let memory = #"{"player":{"queue":[{"id":1,"title":"浪子回頭","artist":"茄子蛋","seconds":200}],"index":0,"status":"paused","elapsed":70,"length":200,"reason":""},"repeat":"all","theme":"record-shop","isPlaying":false}"#
    try memory.write(toFile: folder + "/state.json", atomically: true, encoding: .utf8)
  }

  var socket: String { folder + "/player.sock" }

  func start() throws {
    let process = Process()
    process.executableURL = URL(fileURLWithPath: "/usr/bin/env")
    process.arguments = ["node", TestPlayer.repo + "/server/main.ts"]
    var environment = ProcessInfo.processInfo.environment
    environment["STREETVOICE_HOME"] = folder
    environment["HOME"] = folder
    environment["TMUX"] = ""
    environment["PATH"] = TestPlayer.repo + "/test/silent-vlc:" + (environment["PATH"] ?? "/usr/bin:/bin")
    process.environment = environment
    process.standardOutput = FileHandle.nullDevice
    process.standardError = FileHandle.nullDevice
    try process.run()
    self.process = process
    let deadline = Date().addingTimeInterval(5)
    while !FileManager.default.fileExists(atPath: socket) {
      guard Date() < deadline else { throw Timeout() }
      Thread.sleep(forTimeInterval: 0.02)
    }
  }

  func kill() {
    guard let process, process.isRunning else { return }
    Darwin.kill(process.processIdentifier, SIGKILL)
    process.waitUntilExit()
  }

  func removeSocket() throws {
    try FileManager.default.removeItem(atPath: socket)
  }

  @discardableResult
  func link(retryEvery: TimeInterval = 0.5) -> PlayerLink {
    let events = self.events
    let link = PlayerLink(
      socketPath: socketPath(environment: ["STREETVOICE_HOME": folder]),
      retryEvery: retryEvery,
      queue: DispatchQueue(label: "player-link-test"),
      onEvent: { events.push($0) }
    )
    links.append(link)
    link.start()
    return link
  }

  func next(within seconds: TimeInterval = 5, _ matches: (LinkEvent) -> Bool) async throws -> LinkEvent {
    let deadline = Date().addingTimeInterval(seconds)
    while true {
      if let event = events.take(matches) { return event }
      guard Date() < deadline else { throw Timeout() }
      try await Task.sleep(nanoseconds: 20_000_000)
    }
  }

  func changed(_ matches: (Shared) -> Bool) async throws -> Shared {
    let event = try await next {
      guard case .changed(let shared) = $0 else { return false }
      return matches(shared)
    }
    guard case .changed(let shared) = event else { throw Timeout() }
    return shared
  }

  func hasSeen(_ matches: (LinkEvent) -> Bool) -> Bool {
    events.take(matches) != nil
  }

  deinit {
    for link in links { link.stop() }
    kill()
    try? FileManager.default.removeItem(atPath: folder)
  }
}

@Test func socketPathFollowsStreetvoiceHome() {
  #expect(socketPath(environment: ["STREETVOICE_HOME": "/tmp/x"], home: "/Users/a") == "/tmp/x/player.sock")
  #expect(socketPath(environment: [:], home: "/Users/a") == "/Users/a/.local/state/streetvoice-cli/player.sock")
}

@Test func controlsARealPlayer() async throws {
  let player = try TestPlayer(); try player.start()
  let link = player.link()
  let first = try await player.changed { $0.queue.first?.title == "浪子回頭" && $0.status == .paused }
  #expect(first.repeat == .all)
  link.send(.changeRepeat)
  _ = try await player.changed { $0.repeat == .one }
  link.send(.stop)
  _ = try await player.next { $0 == .disconnected }
}

@Test func reconnectsAfterPlayerRestarts() async throws {
  let player = try TestPlayer(); try player.start()
  player.link()
  _ = try await player.changed { $0.status == .paused }
  player.kill()
  _ = try await player.next { $0 == .disconnected }
  try player.removeSocket()
  try player.start()
  _ = try await player.changed { $0.queue.first?.title == "浪子回頭" }
}

@Test func staleSocketIsIgnored() async throws {
  let player = try TestPlayer(); try player.start()
  player.link()
  _ = try await player.changed { $0.status == .paused }
  player.kill()
  _ = try await player.next { $0 == .disconnected }
  #expect(FileManager.default.fileExists(atPath: player.socket))
  try await Task.sleep(nanoseconds: 3_000_000_000)
  #expect(!player.hasSeen { if case .changed = $0 { true } else { false } })
}

@Test(.disabled("slow: waits a minute for the paused player to rest"))
func connectingDoesNotKeepThePlayerAround() async throws {
  let player = try TestPlayer(); try player.start()
  player.link()
  _ = try await player.changed { $0.status == .paused }
  _ = try await player.next(within: 90) { $0 == .disconnected }
}
