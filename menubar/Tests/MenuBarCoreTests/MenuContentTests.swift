import Testing
@testable import MenuBarCore

let song = Song(id: 1, title: "浪子回頭", artist: "茄子蛋", seconds: 200)
func make(_ status: Status, heart: Heart? = nil, repeat: Repeat = .all, queue: [Song] = [song]) -> Shared {
  Shared(queue: queue, index: 0, status: status, elapsed: 65, length: 200, reason: "連不上街聲", repeat: `repeat`, heart: heart)
}

@Test func playing() {
  let menu = menuContent(for: make(.playing), isTooOld: false)
  #expect(menu.title == "浪子回頭 — 茄子蛋")
  #expect(menu.detail == "1:05 / 3:20")
  #expect(menu.pauseTitle == "暫停" && menu.isMakingSound && menu.controlsEnabled)
  #expect(menu.repeatTitle == "循環：全部" && menu.updateNotice == nil)
}

@Test func otherStatuses() {
  #expect(menuContent(for: make(.paused), isTooOld: false).pauseTitle == "繼續")
  #expect(menuContent(for: make(.paused), isTooOld: false).isMakingSound == false)
  #expect(menuContent(for: make(.loading), isTooOld: false).detail == "載入中…")
  #expect(menuContent(for: make(.loading), isTooOld: false).isMakingSound)
  #expect(menuContent(for: make(.ended), isTooOld: false).detail == "播完了")
  #expect(menuContent(for: make(.failed), isTooOld: false).detail == "連不上街聲")
}

@Test func emptyQueue() {
  #expect(menuContent(for: make(.idle, queue: []), isTooOld: false).title == "還沒放過歌")
}

@Test func likeOnlyForTheCurrentSong() {
  #expect(menuContent(for: make(.playing, heart: Heart(songId: 1, isLiked: true)), isTooOld: false).isLiked)
  #expect(menuContent(for: make(.playing, heart: Heart(songId: 2, isLiked: true)), isTooOld: false).isLiked == false)
}

@Test func repeatTitles() {
  #expect(menuContent(for: make(.playing, repeat: .off), isTooOld: false).repeatTitle == "循環：關")
  #expect(menuContent(for: make(.playing, repeat: .one), isTooOld: false).repeatTitle == "循環：單首")
}

@Test func tooOld() {
  let menu = menuContent(for: nil, isTooOld: true)
  #expect(menu.updateNotice == "請更新：執行 streetvoice-cli menubar")
  #expect(menu.controlsEnabled == false && menu.title == nil)
}

@Test func clockFormat() {
  #expect(clock(65.9) == "1:05" && clock(0) == "0:00" && clock(600) == "10:00")
}
