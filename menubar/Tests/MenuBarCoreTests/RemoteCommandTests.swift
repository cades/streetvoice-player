import Foundation
import Testing
@testable import MenuBarCore

@Test func commandsBecomeWishes() {
  func w(_ command: RemoteCommand, _ status: Status) -> Wish? { wish(for: command, shared: make(status), isClaimed: true, position: 65) }
  #expect(w(.togglePlayPause, .playing) == .togglePause)
  #expect(w(.togglePlayPause, .paused) == .togglePause)
  #expect(w(.play, .paused) == .togglePause)
  #expect(w(.play, .ended) == .togglePause)
  #expect(w(.play, .failed) == .togglePause)
  #expect(w(.play, .playing) == nil)
  #expect(w(.play, .loading) == nil)
  #expect(w(.pause, .playing) == .togglePause)
  #expect(w(.pause, .paused) == nil)
  #expect(w(.pause, .loading) == .togglePause)
  #expect(w(.next, .paused) == .skip(1))
  #expect(w(.previous, .playing) == .skip(-1))
  #expect(w(.changePosition(100), .playing) == .seek(35))
  #expect(w(.changePosition(20), .paused) == .seek(-45))
  #expect(w(.changePosition(100), .loading) == nil)
  #expect(w(.changePosition(100), .ended) == nil)
}

@Test func nothingIsSentWithoutTheKeys() {
  #expect(wish(for: .togglePlayPause, shared: make(.paused), isClaimed: false, position: 65) == nil)
  #expect(wish(for: .next, shared: nil, isClaimed: true, position: 0) == nil)
}

let t0 = Date(timeIntervalSinceReferenceDate: 0)

/// The player seeks from the position it last reported, so a drag is measured from there too.
@Test func aDragIsMeasuredFromTheLastReport() {
  var clock = PlaybackClock()
  clock.heard(make(.playing), at: t0)
  let position = clock.position(at: t0 + 0.9)
  #expect(position == 65)
  #expect(wish(for: .changePosition(100), shared: make(.playing), isClaimed: true, position: position) == .seek(35))
}

@Test func aSecondDragStartsFromTheFirstTarget() {
  var clock = PlaybackClock()
  clock.heard(make(.playing), at: t0)
  clock.sought(to: 100, at: t0 + 0.1)
  let position = clock.position(at: t0 + 0.2)
  #expect(position == 100)
  #expect(wish(for: .changePosition(50), shared: make(.playing), isClaimed: true, position: position) == .seek(-50))
}

@Test func theTargetClearsWhenTheSeekLands() {
  var clock = PlaybackClock()
  clock.heard(make(.playing), at: t0)
  clock.sought(to: 100, at: t0 + 0.1)
  var landed = make(.playing)
  landed.elapsed = 100
  clock.heard(landed, at: t0 + 0.5)
  #expect(clock.position(at: t0 + 1) == 100)
}

@Test func theTargetExpires() {
  var clock = PlaybackClock()
  clock.heard(make(.playing), at: t0)
  clock.sought(to: 100, at: t0)
  #expect(clock.position(at: t0 + 2.5) == 65)
}

@Test func forgetsTheTargetWhenThePlayerGoes() {
  var clock = PlaybackClock()
  clock.heard(make(.playing), at: t0)
  clock.sought(to: 100, at: t0)
  clock.heard(nil, at: t0 + 0.5)
  var restarted = make(.paused)
  restarted.elapsed = 30
  clock.heard(restarted, at: t0 + 0.6)
  #expect(clock.position(at: t0 + 0.7) == 30)
}
