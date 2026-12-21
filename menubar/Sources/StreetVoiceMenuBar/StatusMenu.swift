import AppKit
import MenuBarCore
import ServiceManagement

final class StatusMenu: NSObject, NSMenuDelegate {
  private var link: PlayerLink!
  private var nowPlayingBridge: NowPlayingBridge!
  private var statusItem: NSStatusItem?
  private var shared: Shared?
  private var isTooOld = false

  private let menu = NSMenu()
  private let updateItem = NSMenuItem()
  private let updateSeparator = NSMenuItem.separator()
  private let titleItem = NSMenuItem()
  private let detailItem = NSMenuItem()
  private let infoSeparator = NSMenuItem.separator()
  private let pauseItem = NSMenuItem()
  private let nextItem = NSMenuItem()
  private let previousItem = NSMenuItem()
  private let stopItem = NSMenuItem()
  private let likeItem = NSMenuItem()
  private let repeatItem = NSMenuItem()
  private let loginItem = NSMenuItem()

  override init() {
    super.init()
    link = PlayerLink(socketPath: socketPath()) { [weak self] event in self?.handle(event) }
    nowPlayingBridge = NowPlayingBridge { [weak self] wish in self?.link.send(wish) }
    buildMenu()
  }

  func start() {
    registerLoginItemOnFirstLaunch()
    link.start()
  }

  private func buildMenu() {
    menu.autoenablesItems = false
    menu.delegate = self
    for item in [updateItem, titleItem, detailItem] { item.isEnabled = false }

    let controls: [(NSMenuItem, String, Selector)] = [
      (pauseItem, "繼續", #selector(togglePause)),
      (nextItem, "下一首", #selector(skipForward)),
      (previousItem, "上一首", #selector(skipBack)),
      (stopItem, "停止音樂", #selector(stopMusic)),
      (likeItem, "♡ 喜歡", #selector(toggleLike)),
      (repeatItem, "循環：關", #selector(changeRepeat)),
      (loginItem, "登入時自動執行", #selector(toggleLoginItem)),
    ]
    for (item, title, action) in controls {
      item.title = title
      item.action = action
      item.target = self
    }
    let quitItem = NSMenuItem(title: "結束選單列 app", action: #selector(quit), keyEquivalent: "")
    quitItem.target = self

    for item in [
      updateItem, updateSeparator,
      titleItem, detailItem, infoSeparator,
      pauseItem, nextItem, previousItem, stopItem, .separator(),
      likeItem, repeatItem, .separator(),
      loginItem, quitItem,
    ] {
      menu.addItem(item)
    }
  }

  private func handle(_ event: LinkEvent) {
    switch event {
    case .changed(let next):
      shared = next
      showIcon()
    case .tooOld:
      isTooOld = true
      showIcon()
    case .disconnected:
      shared = nil
      isTooOld = false
      hideIcon()
    }
    nowPlayingBridge.update(shared: shared, isTooOld: isTooOld)
  }

  private func showIcon() {
    if statusItem == nil {
      let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
      let image = NSImage(systemSymbolName: "music.note", accessibilityDescription: "StreetVoice")
      image?.isTemplate = true
      item.button?.image = image
      item.menu = menu
      statusItem = item
    }
    refresh()
  }

  private func hideIcon() {
    guard let item = statusItem else { return }
    NSStatusBar.system.removeStatusItem(item)
    statusItem = nil
  }

  private func refresh() {
    let content = menuContent(for: shared, isTooOld: isTooOld)

    updateItem.title = content.updateNotice ?? ""
    updateItem.isHidden = content.updateNotice == nil
    updateSeparator.isHidden = content.updateNotice == nil

    titleItem.title = content.title ?? ""
    titleItem.isHidden = content.title == nil
    detailItem.title = content.detail ?? ""
    detailItem.isHidden = content.detail == nil
    infoSeparator.isHidden = content.title == nil && content.detail == nil

    pauseItem.title = content.pauseTitle
    likeItem.state = content.isLiked ? .on : .off
    repeatItem.title = content.repeatTitle
    for item in [pauseItem, nextItem, previousItem, stopItem, likeItem, repeatItem] {
      item.isEnabled = content.controlsEnabled
    }

    statusItem?.button?.appearsDisabled = !content.isMakingSound
  }

  func menuWillOpen(_ menu: NSMenu) {
    loginItem.state = SMAppService.mainApp.status == .enabled ? .on : .off
  }

  private func registerLoginItemOnFirstLaunch() {
    let key = "didRegisterLoginItem"
    guard !UserDefaults.standard.bool(forKey: key) else { return }
    try? SMAppService.mainApp.register()
    UserDefaults.standard.set(true, forKey: key)
  }

  @objc private func togglePause() { link.send(.togglePause) }
  @objc private func skipForward() { link.send(.skip(1)) }
  @objc private func skipBack() { link.send(.skip(-1)) }
  @objc private func stopMusic() { link.send(.stop) }
  @objc private func toggleLike() { link.send(.toggleLike) }
  @objc private func changeRepeat() { link.send(.changeRepeat) }

  @objc private func toggleLoginItem() {
    if SMAppService.mainApp.status == .enabled {
      try? SMAppService.mainApp.unregister()
    } else {
      try? SMAppService.mainApp.register()
    }
    loginItem.state = SMAppService.mainApp.status == .enabled ? .on : .off
  }

  @objc private func quit() { NSApp.terminate(nil) }
}
