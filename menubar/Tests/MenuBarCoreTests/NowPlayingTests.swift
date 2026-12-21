import Testing
@testable import MenuBarCore

let playingInfo = NowPlayingInfo(title: "浪子回頭", artist: "茄子蛋", duration: 200, elapsed: 65, isPlaying: true)

@Test func claimsWhenPlayingStarts() {
  #expect(nowPlaying(for: make(.playing), isTooOld: false, wasClaimed: false) == .claimed(playingInfo))
  #expect(nowPlaying(for: make(.loading), isTooOld: false, wasClaimed: false) == .claimed(playingInfo))
}

@Test func keepsTheKeysWhenPaused() {
  var paused = playingInfo
  paused.isPlaying = false
  for status in [Status.paused, .ended, .failed] {
    #expect(nowPlaying(for: make(status), isTooOld: false, wasClaimed: true) == .claimed(paused))
  }
}

@Test func doesNotClaimAPlayerThatHasNotPlayed() {
  for status in [Status.paused, .ended, .failed] {
    #expect(nowPlaying(for: make(status), isTooOld: false, wasClaimed: false) == .released)
  }
}

@Test func releases() {
  #expect(nowPlaying(for: nil, isTooOld: false, wasClaimed: true) == .released)
  #expect(nowPlaying(for: make(.playing), isTooOld: true, wasClaimed: true) == .released)
  #expect(nowPlaying(for: make(.idle, queue: []), isTooOld: false, wasClaimed: true) == .released)
  var outOfRange = make(.playing)
  outOfRange.index = 1
  #expect(nowPlaying(for: outOfRange, isTooOld: false, wasClaimed: true) == .released)
}

@Test func fallsBackToTheSongLength() {
  var loading = make(.loading)
  loading.length = 0
  guard case .claimed(let info) = nowPlaying(for: loading, isTooOld: false, wasClaimed: false) else { Issue.record("released"); return }
  #expect(info.duration == 200)
}

@Test func followsTheNextSong() {
  let next = Song(id: 2, title: "日落大道", artist: "梁博", seconds: 240)
  var skipped = make(.loading, queue: [song, next])
  skipped.index = 1
  skipped.elapsed = 0
  skipped.length = 240
  #expect(nowPlaying(for: skipped, isTooOld: false, wasClaimed: true)
    == .claimed(NowPlayingInfo(title: "日落大道", artist: "梁博", duration: 240, elapsed: 0, isPlaying: true)))
}

@Test func aRestartedPlayerIsNotClaimedAgain() {
  var claimed = false
  for shared in [make(.playing), nil, make(.paused)] {
    claimed = nowPlaying(for: shared, isTooOld: false, wasClaimed: claimed) != .released
  }
  #expect(claimed == false)
}
