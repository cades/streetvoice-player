import Foundation

public struct NowPlayingInfo: Equatable {
  public var title: String
  public var artist: String
  public var duration: Double
  public var elapsed: Double
  public var isPlaying: Bool

  public init(title: String, artist: String, duration: Double, elapsed: Double, isPlaying: Bool) {
    self.title = title
    self.artist = artist
    self.duration = duration
    self.elapsed = elapsed
    self.isPlaying = isPlaying
  }
}

/// macOS hands the media keys to whichever app last said it was playing.
public enum NowPlaying: Equatable {
  case released, claimed(NowPlayingInfo)
}

/// Claims the keys once the music starts, keeps them through a pause so the next press resumes,
/// and never claims a player that came back paused, so Apple Music keeps its keys until StreetVoice plays.
public func nowPlaying(for shared: Shared?, isTooOld: Bool, wasClaimed: Bool) -> NowPlaying {
  guard let shared, !isTooOld, shared.status != .idle, shared.queue.indices.contains(shared.index) else { return .released }
  let isPlaying = shared.status == .playing || shared.status == .loading
  guard isPlaying || wasClaimed else { return .released }
  let song = shared.queue[shared.index]
  return .claimed(NowPlayingInfo(
    title: song.title,
    artist: song.artist,
    duration: shared.length > 0 ? shared.length : song.seconds,
    elapsed: shared.elapsed,
    isPlaying: isPlaying
  ))
}
