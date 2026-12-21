import Foundation

public let protocolVersion = 1

public struct Song: Codable, Equatable {
  public var id: Int
  public var title: String
  public var artist: String
  public var seconds: Double

  public init(id: Int, title: String, artist: String, seconds: Double) {
    self.id = id
    self.title = title
    self.artist = artist
    self.seconds = seconds
  }
}

public enum Status: String, Codable {
  case idle, loading, playing, paused, ended, failed
}

public enum Repeat: String, Codable {
  case off, all, one
}

public struct Heart: Codable, Equatable {
  public var songId: Int
  public var isLiked: Bool

  public init(songId: Int, isLiked: Bool) {
    self.songId = songId
    self.isLiked = isLiked
  }
}

public struct Shared: Equatable {
  public var queue: [Song]
  public var index: Int
  public var status: Status
  public var elapsed: Double
  public var length: Double
  public var reason: String
  public var `repeat`: Repeat
  public var heart: Heart?

  public init(queue: [Song], index: Int, status: Status, elapsed: Double, length: Double, reason: String, repeat: Repeat, heart: Heart?) {
    self.queue = queue
    self.index = index
    self.status = status
    self.elapsed = elapsed
    self.length = length
    self.reason = reason
    self.repeat = `repeat`
    self.heart = heart
  }

  public static let empty = Shared(queue: [], index: 0, status: .idle, elapsed: 0, length: 0, reason: "", repeat: .off, heart: nil)
}

public struct News: Decodable, Equatable {
  public var queue: [Song]?
  public var index: Int?
  public var status: Status?
  public var elapsed: Double?
  public var length: Double?
  public var reason: String?
  public var `repeat`: Repeat?
  public var heart: Heart?
  public var hasHeart: Bool

  private enum CodingKeys: String, CodingKey {
    case queue, index, status, elapsed, length, reason, `repeat`, heart
  }

  public init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    queue = try container.decodeIfPresent([Song].self, forKey: .queue)
    index = try container.decodeIfPresent(Int.self, forKey: .index)
    status = try container.decodeIfPresent(Status.self, forKey: .status)
    elapsed = try container.decodeIfPresent(Double.self, forKey: .elapsed)
    length = try container.decodeIfPresent(Double.self, forKey: .length)
    reason = try container.decodeIfPresent(String.self, forKey: .reason)
    `repeat` = try container.decodeIfPresent(Repeat.self, forKey: .repeat)
    heart = try container.decodeIfPresent(Heart.self, forKey: .heart)
    hasHeart = container.contains(.heart)
  }
}

extension Shared {
  public func applying(_ news: News) -> Shared {
    var next = self
    if let queue = news.queue { next.queue = queue }
    if let index = news.index { next.index = index }
    if let status = news.status { next.status = status }
    if let elapsed = news.elapsed { next.elapsed = elapsed }
    if let length = news.length { next.length = length }
    if let reason = news.reason { next.reason = reason }
    if let `repeat` = news.repeat { next.repeat = `repeat` }
    if news.hasHeart { next.heart = news.heart }
    return next
  }
}

public enum FromServer: Equatable {
  case news(News), done(Int), toast(String), accountChanged, tooOld, unknown

  private struct Kind: Decodable { var kind: String }
  private struct NewsMessage: Decodable { var news: News }
  private struct DoneMessage: Decodable { var id: Int }
  private struct ToastMessage: Decodable { var text: String }

  public static func decode(_ line: Data) throws -> FromServer {
    let decoder = JSONDecoder()
    switch try decoder.decode(Kind.self, from: line).kind {
    case "news": return .news(try decoder.decode(NewsMessage.self, from: line).news)
    case "done": return .done(try decoder.decode(DoneMessage.self, from: line).id)
    case "toast": return .toast(try decoder.decode(ToastMessage.self, from: line).text)
    case "account-changed": return .accountChanged
    case "too-old": return .tooOld
    default: return .unknown
    }
  }
}

public enum Wish: Equatable {
  case togglePause, skip(Int), stop, toggleLike, changeRepeat, seek(Double)

  var json: [String: Any] {
    switch self {
    case .togglePause: return ["kind": "toggle-pause"]
    case .skip(let step): return ["kind": "skip", "step": step]
    case .stop: return ["kind": "stop"]
    case .toggleLike: return ["kind": "toggle-like"]
    case .changeRepeat: return ["kind": "change-repeat"]
    case .seek(let seconds): return ["kind": "seek", "seconds": seconds]
    }
  }
}

public func helloLine() -> Data {
  Data((#"{"kind":"hello","protocol":\#(protocolVersion),"isWindow":false}"# + "\n").utf8)
}

public func wishLine(id: Int, wish: Wish) -> Data {
  let message: [String: Any] = ["kind": "wish", "id": id, "wish": wish.json]
  var line = try! JSONSerialization.data(withJSONObject: message, options: [.sortedKeys])
  line.append(UInt8(ascii: "\n"))
  return line
}

public struct LineBuffer {
  private var pending = Data()

  public init() {}

  public mutating func append(_ data: Data) -> [Data] {
    pending.append(data)
    var lines: [Data] = []
    while let newline = pending.firstIndex(of: UInt8(ascii: "\n")) {
      lines.append(Data(pending[pending.startIndex..<newline]))
      pending = Data(pending[pending.index(after: newline)...])
    }
    return lines
  }
}
