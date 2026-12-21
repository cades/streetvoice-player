# 媒體鍵、控制中心、app 圖示 實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 讓選單列 app 向 macOS 登記「正在播放」，鍵盤媒體鍵、控制中心和 AirPods 都能控制 StreetVoice；StreetVoice.app 換上黑膠唱片圖示。預定跟 3.2.0 一起發布。

**Architecture:** `MenuBarCore` 新增純邏輯：什麼時候宣告／讓出（`nowPlaying`）、按鍵轉 wish（`wish(for:)`）、目前秒數的推算（`PlaybackClock`），全部不 import MediaPlayer，用 Swift Testing 測。`StreetVoiceMenuBar` 新增 `NowPlayingBridge`，只負責把結果寫進 `MPNowPlayingInfoCenter`、在 `MPRemoteCommandCenter` 註冊指令，由 `StatusMenu` 在每個 `LinkEvent` 時呼叫。圖示用 Icon Composer 格式寫原始檔，`actool` 編出來的檔案 commit 進 repo，`package.sh` 複製進 app。

**Tech Stack:** Swift 5 語言模式（toolchain 6.4）、AppKit、MediaPlayer framework、Swift Testing；Xcode 27.3 的 `actool`（只在改圖示時用）；Node 24 測試照舊。

**Spec:** `docs/superpowers/specs/2026-12-21-media-keys-design.md`

## Global Constraints

- 最低 macOS 13，universal（`--arch arm64 --arch x86_64`），不用第三方套件、不用 Xcode 專案。平常 build 和 CI 只需要 Swift；只有 `menubar/make-icon.sh` 需要 Xcode。
- 協定不變：`PROTOCOL` 維持 1，不改 Node 那邊的任何程式（`core/`、`server/`、`cli/`）。
- `seek` 的 JSON：`{"kind":"seek","seconds":<相對秒數>}`。
- 宣告／讓出規則、指令對照表、秒數推算照 spec「設計」一節，數值：播放器每 1 秒回報一次進度；播放器把 300 毫秒內的 `seek` 加總。
- 圖示配色：`#1a1410`（背景）、`#0b0806`、`#2e231b`、`#3a2e24`、`#ff7a45`、`#ffd166`。圖層畫在 1024×1024 畫布上，不畫圓角方框。
- `Info.plist`：`CFBundleIconFile` = `AppIcon`，`CFBundleIconName` = `AppIcon`。
- 測試規則：`cd menubar && swift test`；node 測試用 `LANG=en_US.UTF-8 npm test`。不碰 `~/.local/state/streetvoice-cli/`、使用者的 tmux 和主要 checkout（`~/code/streetvoice-cli`）。
- 使用者裝好的 `~/Applications/StreetVoice.app`（3.1.0）只在手動測試時用 `osascript -e 'quit app id "tw.cades.streetvoice-menubar"'` 暫時關掉，Task 5 結束時重新打開。
- 需要使用者親眼確認的步驟，用 SendUserFile 或編號清單送出後就停下來等回覆，不要自己判定通過。
- 版本號、tag、`npm publish` 不在這份計畫裡，另外照 3.1.0 的做法進行，每一步先問使用者。
- commit 訊息用英文、祈使句（照 repo 既有風格），結尾加：
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_013KMrEsR7tuWov33KKJzNx6
  ```

## Review Focus

1. **按鍵握著時播放器重開**（當掉或升級）：連線斷了要讓出；新的播放器停在暫停，不能自己再宣告。→ Task 1 測試 `aRestartedPlayerIsNotClaimedAgain`。
2. **沒拿著按鍵時收到指令**（沒連上、`too-old`、播放器重開後還沒播放）：什麼都不送。→ Task 3 測試 `nothingIsSentWithoutTheKeys`。
3. **拿著按鍵時換歌**（按下一首、自動播下一首）：控制中心要換成新歌的歌名和長度。→ Task 1 測試 `followsTheNextSong`。
4. **不影響秒數的 news**（按喜歡、切換循環）：不能讓秒數推算重新起算而倒退。→ Task 3 測試 `otherNewsDoesNotRestartTheClock`。
5. **控制中心的「播放」「暫停」按鈕在切換會弄反的狀態**（載入中按播放、暫停中按暫停）：不送 `toggle-pause`。→ Task 3 測試 `commandsBecomeWishes` 裡的對應列。

---

### Task 1: 最小版本：宣告規則、播放／暫停鍵，請使用者驗證

這是 spec 說的第一步。驗證沒過就停下來回報使用者，不做 Task 4，也不要自己換做法（例如放無聲音訊）。Task 2、3 不依賴驗證結果，等使用者回覆的期間可以先做。

**Files:**
- Create: `menubar/Sources/MenuBarCore/NowPlaying.swift`
- Create: `menubar/Sources/StreetVoiceMenuBar/NowPlayingBridge.swift`
- Modify: `menubar/Sources/StreetVoiceMenuBar/StatusMenu.swift`（`handle(_:)` 和屬性宣告）
- Test: `menubar/Tests/MenuBarCoreTests/NowPlayingTests.swift`

**Interfaces:**
- Consumes: `Shared`、`Song`、`Status`（`Protocol.swift`）；測試用 `MenuContentTests.swift` 裡已有的 `song` 和 `make(_:heart:repeat:queue:)`。
- Produces:
  ```swift
  public struct NowPlayingInfo: Equatable {
    public var title: String
    public var artist: String
    public var duration: Double
    public var elapsed: Double
    public var isPlaying: Bool
  }
  public enum NowPlaying: Equatable { case released, claimed(NowPlayingInfo) }
  public func nowPlaying(for shared: Shared?, isTooOld: Bool, wasClaimed: Bool) -> NowPlaying
  // StreetVoiceMenuBar target：
  final class NowPlayingBridge {
    init(send: @escaping (Wish) -> Void)
    func update(shared: Shared?, isTooOld: Bool)
  }
  ```

- [ ] **Step 1: 寫失敗的測試** `NowPlayingTests.swift`

```swift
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
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `cd menubar && swift test --filter NowPlayingTests`
Expected: 編譯失敗，`cannot find 'nowPlaying' in scope`。

- [ ] **Step 3: 在 `NowPlaying.swift` 實作 `NowPlayingInfo`、`NowPlaying`、`nowPlaying(for:isTooOld:wasClaimed:)`**

規則照 spec 的宣告／讓出表：`shared == nil`、`isTooOld`、`status == .idle`、`index` 不在佇列範圍內 → `.released`；`playing`、`loading` → 宣告，`isPlaying: true`；`paused`、`ended`、`failed` → `wasClaimed` 才宣告（`isPlaying: false`），否則 `.released`。`duration` 是 `length`，`length` 不大於 0 時用 `song.seconds`。

- [ ] **Step 4: 跑測試確認通過**

Run: `cd menubar && swift test`
Expected: 全部通過（原本 19 個加上新的 7 個）。

- [ ] **Step 5: 在 `NowPlayingBridge.swift` 實作 `NowPlayingBridge`（只接播放／暫停切換）**

- `import MediaPlayer`。自己記 `wasClaimed`，每次 `update` 用 `nowPlaying(...)` 的結果更新它（不是 `.released` 就是 true）。
- `.claimed(info)`：寫 `MPNowPlayingInfoCenter.default().nowPlayingInfo`，key 是 `MPMediaItemPropertyTitle`、`MPMediaItemPropertyArtist`、`MPMediaItemPropertyPlaybackDuration`、`MPNowPlayingInfoPropertyElapsedPlaybackTime`、`MPNowPlayingInfoPropertyPlaybackRate`（`isPlaying` 為 1.0，否則 0.0）、`MPNowPlayingInfoPropertyMediaType`（`MPNowPlayingInfoMediaType.audio.rawValue`）；`playbackState` 設 `.playing` 或 `.paused`。
- `.released`：`nowPlayingInfo = nil`，`playbackState = .stopped`。
- `init` 時在 `MPRemoteCommandCenter.shared().togglePlayPauseCommand` 加 target：`wasClaimed` 時呼叫 `send(.togglePause)` 並回傳 `.success`，否則回傳 `.noActionableNowPlayingItem`。

- [ ] **Step 6: 接到 `StatusMenu`**

在 `StatusMenu` 加 `private var nowPlayingBridge: NowPlayingBridge!`，在 `init` 裡 `link` 建好之後建立：`NowPlayingBridge { [weak self] wish in self?.link.send(wish) }`。`handle(_:)` 的 switch 結束後呼叫 `nowPlayingBridge.update(shared: shared, isTooOld: isTooOld)`（三種 event 都要呼叫，`disconnected` 時 `shared` 已經是 nil）。

- [ ] **Step 7: 打包並確認 build 成功**

Run: `menubar/package.sh 0.0.0`
Expected: 沒有錯誤，產生 `menubar/build/StreetVoice.app`。

- [ ] **Step 8: Commit**

```bash
git add menubar/Sources menubar/Tests
git commit -m "Claim Now Playing while the player plays and answer the play/pause key"
```

- [ ] **Step 9: 換成測試版 app，請使用者驗證**

關掉已安裝的 app（`osascript -e 'quit app id "tw.cades.streetvoice-menubar"'`），再 `open menubar/build/StreetVoice.app`。送給使用者這份清單後停下來等回覆：

1. 用平常的方式開始放 StreetVoice（tmux 或 `streetvoice-cli`）。
2. 切到別的 app（例如編輯器），按鍵盤的播放／暫停鍵：StreetVoice 應該暫停。
3. 再按一次：應該繼續。
4. 打開控制中心：「正在播放」應該顯示目前的歌名和歌手。

全部通過才做 Task 4。任何一項沒過：記下現象，回報使用者，停在這裡。

---

### Task 2: 黑膠唱片圖示

**Files:**
- Create: `menubar/AppIcon.icon/icon.json`、`menubar/AppIcon.icon/Assets/*.svg`
- Create: `menubar/make-icon.sh`
- Create: `menubar/Resources/Assets.car`、`menubar/Resources/AppIcon.icns`（`make-icon.sh` 產生，commit 進 repo）
- Modify: `menubar/Info.plist`、`menubar/package.sh`、`.github/workflows/menubar.yml`

**Interfaces:**
- Consumes: 無。
- Produces: `menubar/Resources/` 裡的兩個檔案；`package.sh` 打包出的 app 有 `Contents/Resources/Assets.car` 和 `Contents/Resources/AppIcon.icns`。

- [ ] **Step 1: 寫 `AppIcon.icon`**

從 spec 的草稿 SVG（也在記憶檔 `media-keys-wish.md`）改寫。背景 `#1a1410` 放在 `icon.json` 的 `fill`（格式：`{"solid": "srgb:R,G,B,1.00000"}`，0 到 1 的小數），`"supported-platforms": {"squares": ["macOS"]}`。草稿的圓角方框（`rect`）不要畫。其他元素換算到 1024 畫布：`新座標 = (草稿座標 − 4) × 1024 / 92`，線寬也乘 `1024 / 92`。圖層分成：唱片本體（`#0b0806`）、三圈溝紋（`#2e231b`）、反光弧線（`#3a2e24`）、橘色標籤（`#ff7a45`）、金色細圈（`#ffd166`）、中心孔（`#1a1410`）。玻璃質感、陰影的設定由實作者決定，目標是在 32px 時還認得出是唱片。

- [ ] **Step 2: 寫 `make-icon.sh` 並執行**

script 切到自己的資料夾，執行：
`xcrun actool AppIcon.icon --compile Resources --platform macosx --minimum-deployment-target 13.0 --app-icon AppIcon --output-partial-info-plist "$(mktemp -d)/partial.plist"`

Run: `menubar/make-icon.sh && ls menubar/Resources`
Expected: `AppIcon.icns  Assets.car`

- [ ] **Step 3: 放進 app**

`Info.plist` 加 `CFBundleIconFile` 和 `CFBundleIconName`，值都是 `AppIcon`。`package.sh` 在 `codesign` 之前建立 `$app/Contents/Resources` 並把 `Resources/Assets.car`、`Resources/AppIcon.icns` 複製進去。`menubar.yml` 在 Package 之後加一步 `Check the icon`：兩個檔案在 `menubar/build/StreetVoice.app/Contents/Resources/` 裡都要存在，否則失敗。

Run: `menubar/package.sh 0.0.0 && ls menubar/build/StreetVoice.app/Contents/Resources && codesign --verify --strict menubar/build/StreetVoice.app && echo signed`
Expected: 列出 `AppIcon.icns  Assets.car`，最後印出 `signed`。

- [ ] **Step 4: 給使用者看預覽**

用系統畫圖示的方式產生 PNG：寫一段 Swift（放在 `$CLAUDE_JOB_DIR/tmp`，不進 repo），用 `NSWorkspace.shared.icon(forFile:)` 讀 `menubar/build/StreetVoice.app`，輸出 512px 和 32px 兩張 PNG。再用 `sips` 把 `AppIcon.icns` 轉成 PNG，代表 macOS 13–15 會看到的樣子。用 SendUserFile 送出三張圖，問使用者可不可以，然後停下來等回覆。要改就回到 Step 1。

- [ ] **Step 5: 使用者同意後 commit**

```bash
git add menubar/AppIcon.icon menubar/make-icon.sh menubar/Resources menubar/Info.plist menubar/package.sh .github/workflows/menubar.yml
git commit -m "Give StreetVoice.app a vinyl record icon"
```

---

### Task 3: 按鍵轉 wish、目前秒數、`seek`

**Files:**
- Modify: `menubar/Sources/MenuBarCore/Protocol.swift`（`Wish`）
- Modify: `menubar/Sources/MenuBarCore/NowPlaying.swift`
- Test: `menubar/Tests/MenuBarCoreTests/ProtocolTests.swift`、`menubar/Tests/MenuBarCoreTests/RemoteCommandTests.swift`

**Interfaces:**
- Consumes: `Shared`、`Status`、`Wish`。
- Produces:
  ```swift
  // Wish 新增：
  case seek(Double)  // json: ["kind": "seek", "seconds": seconds]
  public enum RemoteCommand: Equatable { case togglePlayPause, play, pause, next, previous, changePosition(Double) }
  public func wish(for command: RemoteCommand, shared: Shared?, isClaimed: Bool, position: Double) -> Wish?
  public struct PlaybackClock {
    public init()
    public mutating func heard(_ shared: Shared, at time: Date)
    public mutating func sought(to seconds: Double, at time: Date)
    public func position(at time: Date) -> Double
  }
  ```

- [ ] **Step 1: 寫失敗的測試**

`ProtocolTests.swift` 加：

```swift
@Test func seekWish() throws {
  let line = try JSONSerialization.jsonObject(with: wishLine(id: 4, wish: .seek(-12.5))) as! [String: Any]
  let wish = line["wish"] as! [String: Any]
  #expect(wish["kind"] as? String == "seek" && wish["seconds"] as? Double == -12.5)
}
```

`RemoteCommandTests.swift`：

```swift
import Foundation
import Testing
@testable import MenuBarCore

@Test func commandsBecomeWishes() {
  func w(_ command: RemoteCommand, _ status: Status) -> Wish? { wish(for: command, shared: make(status), isClaimed: true, position: 65) }
  #expect(w(.togglePlayPause, .playing) == .togglePause)
  #expect(w(.togglePlayPause, .paused) == .togglePause)
  #expect(w(.play, .paused) == .togglePause)
  #expect(w(.play, .ended) == .togglePause)
  #expect(w(.play, .failed) == .togglePause)
  #expect(w(.play, .playing) == nil)
  #expect(w(.play, .loading) == nil)
  #expect(w(.pause, .playing) == .togglePause)
  #expect(w(.pause, .paused) == nil)
  #expect(w(.pause, .loading) == nil)
  #expect(w(.next, .paused) == .skip(1))
  #expect(w(.previous, .playing) == .skip(-1))
  #expect(w(.changePosition(100), .playing) == .seek(35))
  #expect(w(.changePosition(20), .paused) == .seek(-45))
  #expect(w(.changePosition(100), .loading) == nil)
  #expect(w(.changePosition(100), .ended) == nil)
}

@Test func nothingIsSentWithoutTheKeys() {
  #expect(wish(for: .togglePlayPause, shared: make(.paused), isClaimed: false, position: 65) == nil)
  #expect(wish(for: .next, shared: nil, isClaimed: true, position: 0) == nil)
}

let t0 = Date(timeIntervalSinceReferenceDate: 0)

@Test func extrapolatesWhilePlaying() {
  var clock = PlaybackClock()
  clock.heard(make(.playing), at: t0)
  #expect(clock.position(at: t0 + 0.8) == 65.8)
}

@Test func staysPutWhenNotPlaying() {
  var clock = PlaybackClock()
  clock.heard(make(.paused), at: t0)
  #expect(clock.position(at: t0 + 5) == 65)
}

@Test func neverPassesTheEnd() {
  var nearEnd = make(.playing)
  nearEnd.elapsed = 199.5
  var clock = PlaybackClock()
  clock.heard(nearEnd, at: t0)
  #expect(clock.position(at: t0 + 3) == 200)
}

@Test func otherNewsDoesNotRestartTheClock() {
  var clock = PlaybackClock()
  clock.heard(make(.playing), at: t0)
  clock.heard(make(.playing, heart: Heart(songId: 1, isLiked: true)), at: t0 + 0.5)
  #expect(clock.position(at: t0 + 0.8) == 65.8)
}

@Test func aSecondDragStartsFromTheFirstTarget() {
  var clock = PlaybackClock()
  clock.heard(make(.playing), at: t0)
  clock.sought(to: 100, at: t0 + 0.1)
  let position = clock.position(at: t0 + 0.2)
  #expect(position == 100)
  #expect(wish(for: .changePosition(50), shared: make(.playing), isClaimed: true, position: position) == .seek(-50))
}

@Test func theTargetClearsWhenTheSeekLands() {
  var clock = PlaybackClock()
  clock.heard(make(.playing), at: t0)
  clock.sought(to: 100, at: t0 + 0.1)
  var landed = make(.playing)
  landed.elapsed = 100
  clock.heard(landed, at: t0 + 0.5)
  #expect(clock.position(at: t0 + 1) == 100.5)
}

@Test func theTargetExpires() {
  var clock = PlaybackClock()
  clock.heard(make(.playing), at: t0)
  clock.sought(to: 100, at: t0)
  #expect(clock.position(at: t0 + 2.5) == 67.5)
}
```

浮點數比較如果因為誤差失敗，改用 `abs(a - b) < 0.001`，不要改期望值。

- [ ] **Step 2: 跑測試確認失敗**

Run: `cd menubar && swift test --filter "RemoteCommandTests|seekWish"`
Expected: 編譯失敗，`RemoteCommand`、`PlaybackClock`、`.seek` 不存在。

- [ ] **Step 3: 實作**

- `Protocol.swift`：`Wish` 加 `seek(Double)`，`json` 回傳 `["kind": "seek", "seconds": seconds]`。
- `NowPlaying.swift`：`RemoteCommand` 和 `wish(for:shared:isClaimed:position:)` 照 spec 的指令對照表；`isClaimed` 為 false 或 `shared` 為 nil 時回傳 nil。
- `NowPlaying.swift`：`PlaybackClock` 的規則（測試沒完全決定的部分）：
  - `heard`：只有 `elapsed` 或 `status` 跟上次不同時，才記下新的起點（`elapsed`、`status`、`length`、`time`）。如果有待確認的目標，而且新的 `elapsed` 跟目標相差不超過 1 秒，就清掉目標。
  - `sought`：記下目標秒數和時間。
  - `position`：有目標而且距離 `sought` 不到 2 秒 → 回傳目標；否則 `playing` 時回傳 `min(起點 elapsed + 經過秒數, length)`，其他狀態回傳起點 `elapsed`。

- [ ] **Step 4: 跑測試確認通過**

Run: `cd menubar && swift test`
Expected: 全部通過。

- [ ] **Step 5: Commit**

```bash
git add menubar/Sources/MenuBarCore menubar/Tests
git commit -m "Turn remote commands into wishes and work out where playback is"
```

---

### Task 4: 完整的按鍵和控制中心

前提：Task 1 的驗證通過。

**Files:**
- Modify: `menubar/Sources/StreetVoiceMenuBar/NowPlayingBridge.swift`

**Interfaces:**
- Consumes: `nowPlaying(for:isTooOld:wasClaimed:)`（Task 1）、`RemoteCommand`、`wish(for:shared:isClaimed:position:)`、`PlaybackClock`（Task 3）。
- Produces: `NowPlayingBridge` 對外介面不變。

- [ ] **Step 1: 擴充 `NowPlayingBridge`**

- 自己存最新的 `shared` 和一個 `PlaybackClock`；`update` 時有 `shared` 就呼叫 `clock.heard(shared, at: Date())`。
- 在 `MPRemoteCommandCenter.shared()` 的 `togglePlayPauseCommand`、`playCommand`、`pauseCommand`、`nextTrackCommand`、`previousTrackCommand`、`changePlaybackPositionCommand` 加 target。每個 handler 把 event 轉成 `RemoteCommand`（拖進度條用 `MPChangePlaybackPositionCommandEvent.positionTime`），呼叫 `wish(for:shared:isClaimed:position: clock.position(at: Date()))`：有 wish 就 `send` 並回傳 `.success`；沒有 wish 時，沒拿著按鍵回傳 `.noActionableNowPlayingItem`，有拿著回傳 `.commandFailed`。
- 送出 `.seek` 後呼叫 `clock.sought(to: positionTime, at: Date())`。
- 把這些指令設成 `isEnabled = false`：`skipForwardCommand`、`skipBackwardCommand`、`seekForwardCommand`、`seekBackwardCommand`、`changePlaybackRateCommand`、`changeRepeatModeCommand`、`changeShuffleModeCommand`、`likeCommand`、`dislikeCommand`、`bookmarkCommand`、`ratingCommand`。

- [ ] **Step 2: 跑測試、打包**

Run: `cd menubar && swift test && cd .. && menubar/package.sh 0.0.0`
Expected: 測試全部通過，打包沒有錯誤。

- [ ] **Step 3: Commit**

```bash
git add menubar/Sources/StreetVoiceMenuBar/NowPlayingBridge.swift
git commit -m "Control playback from Control Center and the next/previous keys"
```

---

### Task 5: README 和使用者的最後確認

**Files:**
- Modify: `README.md`（「選單列 app（macOS）」一節的第一段）

- [ ] **Step 1: 改 README**

在「點開可以看正在播的歌、暫停、換歌和停止音樂。」之後加一句：「StreetVoice 在放的時候，鍵盤的播放／暫停、上一首、下一首鍵，和控制中心的『正在播放』也能控制它。」不改「更新」表格（已經有選單列 app 那一列）。

- [ ] **Step 2: 跑全部測試**

Run: `cd menubar && swift test && cd .. && LANG=en_US.UTF-8 npm test`
Expected: Swift 測試全部通過；node 測試 84 個通過、0 失敗。

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "Mention media keys and Control Center in the README"
```

- [ ] **Step 4: 請使用者做最後確認**

`menubar/package.sh 0.0.0`，關掉正在跑的 app，`open menubar/build/StreetVoice.app`。把 spec「請使用者親眼確認的項目」那 8 項照原文整理成編號清單送出，停下來等回覆。

- [ ] **Step 5: 恢復使用者原本的 app**

使用者確認完（不管結果），`osascript -e 'quit app id "tw.cades.streetvoice-menubar"'`，再 `open ~/Applications/StreetVoice.app`。有沒過的項目就回到對應的 Task 修，修完再從 Step 4 重來。

---

### Task 6: Code review 和開 PR

- [ ] **Step 1: 跑 `superpowers:requesting-code-review`**

照使用者全域 CLAUDE.md 的規則：最多兩輪；第 1 輪只修通過三個閘門（今天 master 上觸發得了、影響使用者看得到的結果或資料、不是為了上一輪 review 才長出來的程式碼）的 finding；第 2 輪只看第 1 輪的修改有沒有弄壞東西。low、文件措辭、測試覆蓋不夠周全的 finding 記在交接檔的延後清單，不修。review 類 subagent 用 `model: "sonnet"`。

- [ ] **Step 2: 推分支、開 PR**

`git push`，用 `gh pr create` 開 PR 到 `master`。標題和內容照 PR #11 的風格；內容寫做了什麼、使用者確認過哪些項目、還沒測的部分（macOS 13–15 的舊格式圖示）、以及「發布 3.2.0 另外進行」。不要用討論中的選項代號。結尾加：

```
🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_013KMrEsR7tuWov33KKJzNx6
```

- [ ] **Step 3: 確認 CI**

用 ccd_pr 工具（get_status）看 PR 的 CI，不要自己用 `gh` 輪詢。`Menu bar app` workflow（含新的 `Check the icon` 步驟）要是綠的。
