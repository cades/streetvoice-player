import Foundation

public func socketPath(
  environment: [String: String] = ProcessInfo.processInfo.environment,
  home: String = NSHomeDirectory()
) -> String {
  if let folder = environment["STREETVOICE_HOME"], !folder.isEmpty { return folder + "/player.sock" }
  return home + "/.local/state/streetvoice-cli/player.sock"
}

public enum LinkEvent: Equatable {
  case changed(Shared), tooOld, disconnected
}

/// Keeps a connection to the player server, connecting again whenever the server comes back.
/// Everything happens on `queue`, including `onEvent`.
public final class PlayerLink {
  private let path: String
  private let retryEvery: TimeInterval
  private let queue: DispatchQueue
  private let onEvent: (LinkEvent) -> Void

  private var isRunning = false
  private var isRetryPending = false
  private var socket: Int32 = -1
  private var reader: DispatchSourceRead?
  private var buffer = LineBuffer()
  private var shared: Shared?
  private var nextId = 1

  public init(socketPath: String, retryEvery: TimeInterval = 2, queue: DispatchQueue = .main, onEvent: @escaping (LinkEvent) -> Void) {
    path = socketPath
    self.retryEvery = retryEvery
    self.queue = queue
    self.onEvent = onEvent
  }

  public func start() {
    queue.async {
      guard !self.isRunning else { return }
      self.isRunning = true
      self.connectOrWait()
    }
  }

  public func stop() {
    queue.async {
      self.isRunning = false
      self.disconnect()
    }
  }

  public func send(_ wish: Wish) {
    queue.async {
      guard self.socket >= 0 else { return }
      self.write(wishLine(id: self.nextId, wish: wish))
      self.nextId += 1
    }
  }

  private func connectOrWait() {
    guard isRunning, socket < 0 else { return }
    if let connected = connectedSocket() {
      attach(connected)
    } else {
      retryLater()
    }
  }

  private func retryLater() {
    guard !isRetryPending else { return }
    isRetryPending = true
    queue.asyncAfter(deadline: .now() + retryEvery) { [weak self] in
      guard let self else { return }
      self.isRetryPending = false
      self.connectOrWait()
    }
  }

  private func connectedSocket() -> Int32? {
    var address = sockaddr_un()
    let bytes = Array(path.utf8)
    guard bytes.count < MemoryLayout.size(ofValue: address.sun_path) else { return nil }
    address.sun_family = sa_family_t(AF_UNIX)
    address.sun_len = UInt8(MemoryLayout<sockaddr_un>.size)
    withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: bytes) }

    let connected = Darwin.socket(AF_UNIX, SOCK_STREAM, 0)
    guard connected >= 0 else { return nil }
    var on: Int32 = 1
    setsockopt(connected, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
    let result = withUnsafePointer(to: &address) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
        Darwin.connect(connected, $0, socklen_t(MemoryLayout<sockaddr_un>.size))
      }
    }
    guard result == 0 else {
      close(connected)
      return nil
    }
    return connected
  }

  private func attach(_ connected: Int32) {
    socket = connected
    buffer = LineBuffer()
    shared = nil
    let reader = DispatchSource.makeReadSource(fileDescriptor: connected, queue: queue)
    reader.setEventHandler { [weak self] in self?.readAvailable() }
    reader.setCancelHandler { close(connected) }
    self.reader = reader
    reader.resume()
    write(helloLine())
  }

  private func readAvailable() {
    guard socket >= 0 else { return }
    var bytes = [UInt8](repeating: 0, count: 65536)
    let count = read(socket, &bytes, bytes.count)
    if count < 0 && (errno == EINTR || errno == EAGAIN) { return }
    guard count > 0 else {
      disconnect()
      emit(.disconnected)
      retryLater()
      return
    }
    for line in buffer.append(Data(bytes[0..<count])) {
      guard let message = try? FromServer.decode(line) else { continue }
      switch message {
      case .news(let news):
        let next = (shared ?? .empty).applying(news)
        shared = next
        emit(.changed(next))
      case .tooOld:
        emit(.tooOld)
      case .done, .toast, .accountChanged, .unknown:
        break
      }
    }
  }

  private func write(_ data: Data) {
    data.withUnsafeBytes { raw in
      var offset = 0
      while offset < raw.count {
        let written = Darwin.write(socket, raw.baseAddress! + offset, raw.count - offset)
        if written < 0 && errno == EINTR { continue }
        guard written > 0 else { return }
        offset += written
      }
    }
  }

  private func disconnect() {
    reader?.cancel()
    reader = nil
    socket = -1
    shared = nil
  }

  private func emit(_ event: LinkEvent) {
    guard isRunning else { return }
    onEvent(event)
  }
}
