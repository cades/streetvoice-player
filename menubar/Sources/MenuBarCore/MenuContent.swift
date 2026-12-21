import Foundation

public struct MenuContent: Equatable {
  public var title: String?
  public var detail: String?
  public var pauseTitle: String
  public var isLiked: Bool
  public var repeatTitle: String
  public var updateNotice: String?
  public var controlsEnabled: Bool
  public var isMakingSound: Bool
}

public func clock(_ seconds: Double) -> String {
  let whole = Int(max(seconds, 0).rounded(.down))
  return "\(whole / 60):\(String(format: "%02d", whole % 60))"
}

private let repeatTitles: [Repeat: String] = [.off: "循環：關", .all: "循環：全部", .one: "循環：單首"]

public func menuContent(for shared: Shared?, isTooOld: Bool) -> MenuContent {
  let song = shared.flatMap { $0.queue.indices.contains($0.index) ? $0.queue[$0.index] : nil }
  let status = shared?.status ?? .idle
  return MenuContent(
    title: shared.map { _ in song.map { "\($0.title) — \($0.artist)" } ?? "還沒放過歌" },
    detail: song == nil ? nil : detail(for: shared!),
    pauseTitle: status == .playing || status == .loading ? "暫停" : "繼續",
    isLiked: song != nil && shared?.heart == Heart(songId: song!.id, isLiked: true),
    repeatTitle: repeatTitles[shared?.repeat ?? .off]!,
    updateNotice: isTooOld ? "請更新：執行 streetvoice-cli menubar" : nil,
    controlsEnabled: shared != nil && !isTooOld,
    isMakingSound: status == .playing || status == .loading
  )
}

private func detail(for shared: Shared) -> String {
  switch shared.status {
  case .loading: return "載入中…"
  case .ended: return "播完了"
  case .failed: return shared.reason
  case .idle, .playing, .paused: return "\(clock(shared.elapsed)) / \(clock(shared.length))"
  }
}
