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
  #expect(w(.pause, .loading) == nil)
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

@Test func extrapolatesWhilePlaying() {
  var clock = PlaybackClock()
  clock.heard(make(.playing), at: t0)
  #expect(abs(clock.position(at: t0 + 0.8) - 65.8) < 0.001)
}

@Test func staysPutWhenNotPlaying() {
  var clock = PlaybackClock()
  clock.heard(make(.paused), at: t0)
  #expect(clock.position(at: t0 + 5) == 65)
}

@Test func neverPassesTheEnd() {
  var nearEnd = make(.playing)
  nearEnd.elapsed = 199.5
  var clock = PlaybackClock()
  clock.heard(nearEnd, at: t0)
  #expect(clock.position(at: t0 + 3) == 200)
}

@Test func otherNewsDoesNotRestartTheClock() {
  var clock = PlaybackClock()
  clock.heard(make(.playing), at: t0)
  clock.heard(make(.playing, heart: Heart(songId: 1, isLiked: true)), at: t0 + 0.5)
  #expect(abs(clock.position(at: t0 + 0.8) - 65.8) < 0.001)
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
  #expect(abs(clock.position(at: t0 + 1) - 100.5) < 0.001)
}

@Test func theTargetExpires() {
  var clock = PlaybackClock()
  clock.heard(make(.playing), at: t0)
  clock.sought(to: 100, at: t0)
  #expect(abs(clock.position(at: t0 + 2.5) - 67.5) < 0.001)
}
