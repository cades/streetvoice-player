import MediaPlayer
import MenuBarCore

/// Tells macOS what StreetVoice is playing, so the media keys and Control Center reach the player.
final class NowPlayingBridge {
  private let send: (Wish) -> Void
  private var shared: Shared?
  private var isClaimed = false
  private var clock = PlaybackClock()

  init(send: @escaping (Wish) -> Void) {
    self.send = send
    let center = MPRemoteCommandCenter.shared()
    let commands: [(MPRemoteCommand, RemoteCommand)] = [
      (center.togglePlayPauseCommand, .togglePlayPause),
      (center.playCommand, .play),
      (center.pauseCommand, .pause),
      (center.nextTrackCommand, .next),
      (center.previousTrackCommand, .previous),
    ]
    for (command, remote) in commands {
      command.addTarget { [weak self] _ in self?.handle(remote) ?? .commandFailed }
    }
    center.changePlaybackPositionCommand.addTarget { [weak self] event in
      guard let event = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
      return self?.handle(.changePosition(event.positionTime)) ?? .commandFailed
    }
    for command in [
      center.skipForwardCommand, center.skipBackwardCommand, center.seekForwardCommand, center.seekBackwardCommand,
      center.changePlaybackRateCommand, center.changeRepeatModeCommand, center.changeShuffleModeCommand,
      center.likeCommand, center.dislikeCommand, center.bookmarkCommand, center.ratingCommand,
    ] {
      command.isEnabled = false
    }
  }

  func update(shared: Shared?, isTooOld: Bool) {
    self.shared = shared
    if let shared { clock.heard(shared, at: Date()) }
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

  private func handle(_ command: RemoteCommand) -> MPRemoteCommandHandlerStatus {
    let now = Date()
    guard let request = wish(for: command, shared: shared, isClaimed: isClaimed, position: clock.position(at: now)) else {
      return isClaimed ? .commandFailed : .noActionableNowPlayingItem
    }
    send(request)
    if case .changePosition(let seconds) = command { clock.sought(to: seconds, at: now) }
    return .success
  }
}
