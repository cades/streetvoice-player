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

public enum RemoteCommand: Equatable {
  case togglePlayPause, play, pause, next, previous, changePosition(Double)
}

public func wish(for command: RemoteCommand, shared: Shared?, isClaimed: Bool, position: Double) -> Wish? {
  guard isClaimed, let shared else { return nil }
  switch command {
  case .togglePlayPause: return .togglePause
  case .play: return [.paused, .ended, .failed].contains(shared.status) ? .togglePause : nil
  case .pause: return shared.status == .playing ? .togglePause : nil
  case .next: return .skip(1)
  case .previous: return .skip(-1)
  case .changePosition(let seconds): return [.playing, .paused].contains(shared.status) ? .seek(seconds - position) : nil
  }
}

/// The player reports where it is once a second and adds up seeks that arrive within 300 ms,
/// so the app works out the position itself instead of trusting the last report.
public struct PlaybackClock {
  private var elapsed: Double = 0
  private var length: Double = 0
  private var status: Status = .idle
  private var heardAt = Date.distantPast
  private var target: (seconds: Double, at: Date)?

  private static let targetLasts: TimeInterval = 2
  private static let landedWithin: Double = 1

  public init() {}

  public mutating func heard(_ shared: Shared, at time: Date) {
    if let target, abs(shared.elapsed - target.seconds) <= Self.landedWithin { self.target = nil }
    length = shared.length
    guard shared.elapsed != elapsed || shared.status != status else { return }
    elapsed = shared.elapsed
    status = shared.status
    heardAt = time
  }

  public mutating func sought(to seconds: Double, at time: Date) {
    target = (seconds, time)
  }

  public func position(at time: Date) -> Double {
    if let target, time.timeIntervalSince(target.at) < Self.targetLasts { return target.seconds }
    guard status == .playing else { return elapsed }
    return min(elapsed + time.timeIntervalSince(heardAt), length)
  }
}
