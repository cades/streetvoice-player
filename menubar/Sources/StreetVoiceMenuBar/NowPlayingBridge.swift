import MediaPlayer
import MenuBarCore

/// Tells macOS what StreetVoice is playing, so the media keys and Control Center reach the player.
final class NowPlayingBridge {
  private let send: (Wish) -> Void
  private var isClaimed = false

  init(send: @escaping (Wish) -> Void) {
    self.send = send
    MPRemoteCommandCenter.shared().togglePlayPauseCommand.addTarget { [weak self] _ in
      guard let self, self.isClaimed else { return .noActionableNowPlayingItem }
      self.send(.togglePause)
      return .success
    }
  }

  func update(shared: Shared?, isTooOld: Bool) {
    let center = MPNowPlayingInfoCenter.default()
    switch nowPlaying(for: shared, isTooOld: isTooOld, wasClaimed: isClaimed) {
    case .released:
      isClaimed = false
      center.nowPlayingInfo = nil
      center.playbackState = .stopped
    case .claimed(let info):
      isClaimed = true
      center.nowPlayingInfo = [
        MPMediaItemPropertyTitle: info.title,
        MPMediaItemPropertyArtist: info.artist,
        MPMediaItemPropertyPlaybackDuration: info.duration,
        MPNowPlayingInfoPropertyElapsedPlaybackTime: info.elapsed,
        MPNowPlayingInfoPropertyPlaybackRate: info.isPlaying ? 1.0 : 0.0,
        MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
      ]
      center.playbackState = info.isPlaying ? .playing : .paused
    }
  }
}
