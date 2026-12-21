# macOS 選單列 app 實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 做一個 macOS 選單列 app：背景播放器在跑時顯示圖示，點開就能看歌名、控制和停止音樂。用 `streetvoice-cli menubar` 從 GitHub Release 安裝，跟著 3.1.0 一起發布。

**Architecture:** `menubar/` 是一個 Swift Package。`MenuBarCore` library 放協定、狀態、選單內容和 socket 連線，只用 Foundation，可以測試。`StreetVoiceMenuBar` executable 只放 AppKit 的部分（`NSStatusItem`、`NSMenu`、`SMAppService`）。一個 script 把它包成 ad-hoc 簽章的 universal `.app` 並壓成 zip。CLI 新增 `menubar` 指令，負責下載安裝；GitHub Actions 在推 tag 時建立 Release。

**Tech Stack:** Swift 5 語言模式（toolchain 6.4）、AppKit、ServiceManagement、Swift Testing；Node 24 + TypeScript（`node:test`）；GitHub Actions macOS runner。

**Spec:** `docs/superpowers/specs/2026-12-21-menu-bar-app-design.md`

## Global Constraints

- 最低 macOS 13，`Package.swift` 寫 `platforms: [.macOS(.v13)]`。universal：`--arch arm64 --arch x86_64`。
- 不用第三方套件，也不用 Xcode 專案。
- socket：有 `STREETVOICE_HOME` 就用 `$STREETVOICE_HOME/player.sock`，否則用 `~/.local/state/streetvoice-cli/player.sock`。
- hello 固定送 `{"kind":"hello","protocol":1,"isWindow":false}`。
- app 從不啟動播放器，也不執行 node。
- Release 位址：`https://github.com/cades/streetvoice-player/releases/download/v<版本>/StreetVoice.app.zip`。安裝到 `~/Applications/StreetVoice.app`。
- bundle id：`tw.cades.streetvoice-menubar`（我的決定）。`LSUIElement` 設為 true。
- 文案照 spec：「暫停」／「繼續」、「下一首」、「上一首」、「停止音樂」、「♡ 喜歡」、「循環：關／全部／單首」、「登入時自動執行」、「結束選單列 app」、「載入中…」、「播完了」、「還沒放過歌」、「請更新：執行 streetvoice-cli menubar」。
- 測試不碰 `~/.local/state/streetvoice-cli/`，一律用 `/tmp` 下的短路徑當 `STREETVOICE_HOME`，`PATH` 最前面放 `test/silent-vlc`。
- 發布（Task 7）的每一步都要先問過使用者。

## Review Focus

1. **舊的 socket 檔還在，但播放器已經不在**（被 kill -9）：app 要連不上就繼續等，不能當掉，也不能一直顯示圖示。→ Task 3 測試 `staleSocketIsIgnored`。
2. **播放器在 app 連著時結束**（按「停止音樂」、閒置一分鐘）：圖示要消失，播放器再起來時要自動連回去。→ Task 3 測試 `reconnectsAfterPlayerRestarts`。
3. **news 裡 `heart` 是 `null`**（不是沒有這個欄位）：要清掉喜歡的打勾，而不是保留舊值。→ Task 1 測試 `nullHeartClearsHeart`。
4. **一個 socket 讀取裡有半行或好幾行**：要正確切行。→ Task 1 測試 `lineBufferSplitsAcrossReads`。
5. **`~/Applications` 不存在、或裡面已經有舊版 app**：安裝要建資料夾、整個取代舊版，不留下舊檔。→ Task 5 測試 `replacesAnOlderApp`。

---

### Task 1: Swift Package 和協定

**Files:**
- Create: `menubar/Package.swift`
- Create: `menubar/Sources/MenuBarCore/Protocol.swift`
- Create: `menubar/Tests/MenuBarCoreTests/ProtocolTests.swift`
- Modify: `.gitignore`（加 `menubar/.build/`）

**Interfaces:**
- Produces（全部 `public`，在 `MenuBarCore`）：
  - `let protocolVersion = 1`
  - `struct Song: Codable, Equatable { id: Int; title: String; artist: String; seconds: Double }`
  - `enum Status: String, Codable { case idle, loading, playing, paused, ended, failed }`
  - `enum Repeat: String, Codable { case off, all, one }`
  - `struct Heart: Codable, Equatable { songId: Int; isLiked: Bool }`
  - `struct Shared: Equatable { queue: [Song]; index: Int; status: Status; elapsed: Double; length: Double; reason: String; repeat: Repeat; heart: Heart?; static let empty }`（`theme` 不需要）
  - `struct News: Decodable`：每個欄位都是 optional；`heart` 另外用 `hasHeart: Bool` 分辨「沒這個欄位」和「`null`」（用 `container.contains(.heart)`）。未知欄位忽略。
  - `extension Shared { func applying(_ news: News) -> Shared }`
  - `enum FromServer { case news(News), done(Int), toast(String), accountChanged, tooOld, unknown }`，`static func decode(_ line: Data) throws -> FromServer`。`kind` 不認得就回 `.unknown`。
  - `enum Wish { case togglePause, skip(Int), stop, toggleLike, changeRepeat }`
  - `func helloLine() -> Data`、`func wishLine(id: Int, wish: Wish) -> Data`：結尾都有 `\n`。wish 的 JSON 照 `core/protocol.ts`：`toggle-pause`、`skip`+`step`、`stop`、`toggle-like`、`change-repeat`。
  - `struct LineBuffer { mutating func append(_ data: Data) -> [Data] }`

- [ ] **Step 1: 寫 `Package.swift`**

`// swift-tools-version:5.10`，`platforms: [.macOS(.v13)]`，products：executable `StreetVoiceMenuBar`；targets：`MenuBarCore`、`StreetVoiceMenuBar`（依賴 `MenuBarCore`，Task 4 才放程式碼，先放一個空的 `main.swift`）、test target `MenuBarCoreTests`。

- [ ] **Step 2: 寫會失敗的測試**

```swift
import Foundation
import Testing
@testable import MenuBarCore

let first = #"{"kind":"news","news":{"queue":[{"id":1,"title":"\u6d6a\u5b50\u56de\u982d","artist":"\u8304\u5b50\u86cb","seconds":200}],"index":0,"status":"paused","elapsed":70,"length":200,"reason":"","repeat":"all","heart":{"songId":1,"isLiked":true},"theme":"record-shop"}}"#

func shared(from line: String) throws -> Shared {
  guard case .news(let news) = try FromServer.decode(Data(line.utf8)) else { Issue.record("not news"); return .empty }
  return Shared.empty.applying(news)
}

@Test func firstNewsFillsEverything() throws {
  let now = try shared(from: first)
  #expect(now.queue.first?.title == "浪子回頭")
  #expect(now.status == .paused && now.elapsed == 70 && now.repeat == .all)
  #expect(now.heart == Heart(songId: 1, isLiked: true))
}

@Test func laterNewsChangesOnlyItsFields() throws {
  guard case .news(let news) = try FromServer.decode(Data(#"{"kind":"news","news":{"elapsed":71}}"#.utf8)) else { return Issue.record("not news") }
  let now = try shared(from: first).applying(news)
  #expect(now.elapsed == 71 && now.status == .paused && now.heart != nil)
}

@Test func nullHeartClearsHeart() throws {
  guard case .news(let news) = try FromServer.decode(Data(#"{"kind":"news","news":{"heart":null}}"#.utf8)) else { return Issue.record("not news") }
  #expect(try shared(from: first).applying(news).heart == nil)
}

@Test func otherMessages() throws {
  #expect(try FromServer.decode(Data(#"{"kind":"too-old"}"#.utf8)) == .tooOld)
  #expect(try FromServer.decode(Data(#"{"kind":"done","id":3}"#.utf8)) == .done(3))
  #expect(try FromServer.decode(Data(#"{"kind":"something-new"}"#.utf8)) == .unknown)
}

@Test func outgoingLines() throws {
  #expect(String(decoding: helloLine(), as: UTF8.self) == #"{"kind":"hello","protocol":1,"isWindow":false}"# + "\n")
  let wish = try JSONSerialization.jsonObject(with: wishLine(id: 2, wish: .skip(-1))) as! [String: Any]
  #expect(wish["kind"] as? String == "wish" && wish["id"] as? Int == 2)
  #expect((wish["wish"] as? [String: Any])?["step"] as? Int == -1)
}

@Test func lineBufferSplitsAcrossReads() {
  var buffer = LineBuffer()
  #expect(buffer.append(Data("{\"a\":1}\n{\"b\"".utf8)).count == 1)
  #expect(buffer.append(Data(":2}\n{\"c\":3}\n".utf8)).map { String(decoding: $0, as: UTF8.self) } == [#"{"b":2}"#, #"{"c":3}"#])
}

@Test func protocolMatchesTheServer() throws {
  let source = try String(contentsOf: URL(fileURLWithPath: #filePath).appending(path: "../../../../core/protocol.ts").standardized, encoding: .utf8)
  let match = try #require(source.firstMatch(of: /export const PROTOCOL = (\d+)/))
  #expect(Int(match.1) == protocolVersion)
}
```

`FromServer` 為了 `==` 需要 `Equatable`（`News` 也要 `Equatable`）。`helloLine()` 的欄位順序要固定：用手寫字串，或 `JSONEncoder` 加 `.sortedKeys` 後改用 `JSONSerialization` 比對。選哪一種都可以，但要讓測試成立。

- [ ] **Step 3: 跑測試，確認失敗**

Run: `cd menubar && swift test`
Expected: 編譯失敗，找不到 `FromServer` 等型別。

- [ ] **Step 4: 實作 `Protocol.swift`**

- [ ] **Step 5: 跑測試，確認通過**

Run: `cd menubar && swift test`
Expected: 7 個測試全部通過。

- [ ] **Step 6: Commit**

```bash
git add .gitignore menubar
git commit -m "Read and write the player's messages in Swift"
```

### Task 2: 選單內容

**Files:**
- Create: `menubar/Sources/MenuBarCore/MenuContent.swift`
- Create: `menubar/Tests/MenuBarCoreTests/MenuContentTests.swift`

**Interfaces:**
- Consumes: Task 1 的 `Shared`、`Status`、`Repeat`、`Heart`。
- Produces:
  - `public struct MenuContent: Equatable { title: String?; detail: String?; pauseTitle: String; isLiked: Bool; repeatTitle: String; updateNotice: String?; controlsEnabled: Bool; isMakingSound: Bool }`
  - `public func menuContent(for shared: Shared?, isTooOld: Bool) -> MenuContent`
  - `public func clock(_ seconds: Double) -> String`（跟 `core/labels.ts` 的 `clock` 一樣：分鐘不補零，秒數補成兩位，無條件捨去）

- [ ] **Step 1: 寫會失敗的測試**

```swift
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
```

- [ ] **Step 2: 跑測試，確認失敗**

Run: `cd menubar && swift test`
Expected: 編譯失敗，找不到 `menuContent`。

- [ ] **Step 3: 實作 `MenuContent.swift`**

- [ ] **Step 4: 跑測試，確認通過**

Run: `cd menubar && swift test`
Expected: 全部通過。

- [ ] **Step 5: Commit**

```bash
git add menubar
git commit -m "Work out what the menu bar menu shows from the shared state"
```

### Task 3: 連上播放器

**Files:**
- Create: `menubar/Sources/MenuBarCore/PlayerLink.swift`
- Create: `menubar/Tests/MenuBarCoreTests/PlayerLinkTests.swift`

**Interfaces:**
- Consumes: Task 1 的 `helloLine`、`wishLine`、`LineBuffer`、`FromServer`、`Shared.applying`。
- Produces:
  - `public func socketPath(environment: [String: String] = ProcessInfo.processInfo.environment, home: String = NSHomeDirectory()) -> String`
  - `public enum LinkEvent: Equatable { case changed(Shared), tooOld, disconnected }`：第一則 news 之後每則 news 都送 `.changed`（帶合併後的完整狀態）；連線斷掉送 `.disconnected`。
  - `public final class PlayerLink { init(socketPath: String, retryEvery: TimeInterval = 2, queue: DispatchQueue = .main, onEvent: @escaping (LinkEvent) -> Void); func start(); func send(_ wish: Wish); func stop() }`

沒連上時，每隔 `retryEvery` 秒試一次 `connect`（`AF_UNIX`、`SOCK_STREAM`），失敗就等下一次（spec 允許用定時檢查取代監看資料夾）。連上就送 `helloLine()`，用 `DispatchSource.makeReadSource` 讀取。讀到 0 位元組或錯誤就關掉 fd，送 `.disconnected`，回到定時重試。`send` 在沒連上時什麼都不做，`id` 從 1 開始遞增。寫入前要設 `SO_NOSIGPIPE`，避免對方剛好關掉時 app 被 SIGPIPE 結束。

- [ ] **Step 1: 寫會失敗的測試**

測試會用 node 啟動一個真的播放器。寫一個 helper `TestPlayer`，放在測試檔裡：

- `init()`：用 `mkdtemp("/tmp/sv-XXXXXX")` 建資料夾，在裡面寫 `state.json`：`{"player":{"queue":[{"id":1,"title":"浪子回頭","artist":"茄子蛋","seconds":200}],"index":0,"status":"paused","elapsed":70,"length":200,"reason":""},"repeat":"all","theme":"record-shop","isPlaying":false}`。
- `start()`：用 `Process` 跑 `/usr/bin/env node <repo>/server/main.ts`，環境變數是目前環境加上 `STREETVOICE_HOME=<資料夾>`、`HOME=<資料夾>`、`TMUX=`、`PATH=<repo>/test/silent-vlc:$PATH`。等到 `player.sock` 出現（最多 5 秒）。`<repo>` 從 `#filePath` 往上四層取得。
- `kill()`：`SIGKILL`，不刪 socket 檔。
- `deinit`／清理：殺掉還活著的程序，刪掉資料夾。
- `link(retryEvery: TimeInterval = 0.5) -> PlayerLink`：建立並 `start()` 一個連到這個資料夾的 `PlayerLink`（`queue` 用自己的序列 queue，不用 main），把收到的事件放進內部的 `AsyncStream`。
- `next(_ matches: (LinkEvent) -> Bool) async throws -> LinkEvent`：等下一個符合條件的事件，最多 5 秒，逾時就失敗。測試裡寫 `changed { ... }` 這種小 helper 包一層，取出 `Shared`。

```swift
@Test func socketPathFollowsStreetvoiceHome() {
  #expect(socketPath(environment: ["STREETVOICE_HOME": "/tmp/x"], home: "/Users/a") == "/tmp/x/player.sock")
  #expect(socketPath(environment: [:], home: "/Users/a") == "/Users/a/.local/state/streetvoice-cli/player.sock")
}

@Test func controlsARealPlayer() async throws {
  let player = try TestPlayer(); try player.start()
  let link = player.link()
  // 連上後收到完整狀態
  let first = try await player.changed { $0.queue.first?.title == "浪子回頭" && $0.status == .paused }
  #expect(first.repeat == .all)
  link.send(.changeRepeat)
  _ = try await player.changed { $0.repeat == .one }
  // 沒有其他畫面時，停止音樂會讓播放器結束
  link.send(.stop)
  _ = try await player.next { $0 == .disconnected }
}

@Test func reconnectsAfterPlayerRestarts() async throws {
  // start → 等到 .changed → kill → 等到 .disconnected → 刪掉舊 socket、再 start → 再等到 .changed
}

@Test func staleSocketIsIgnored() async throws {
  // start → 等到 .changed → kill（留下 socket 檔）→ 等到 .disconnected
  // 之後 3 秒內（retryEvery 設 0.5）不能再收到 .changed，而且程式不能當掉
}

@Test func connectingDoesNotKeepThePlayerAround() async throws {
  // 播放器在暫停、沒有畫面：只連著 PlayerLink，播放器仍會自己結束。
  // 因為要等 60 秒，標成 .disabled("slow") 或 .timeLimit 之外的慢測試，CI 不跑；本機手動跑一次。
}
```


- [ ] **Step 2: 跑測試，確認失敗**

Run: `cd menubar && swift test --filter PlayerLinkTests`
Expected: 編譯失敗，找不到 `PlayerLink`。

- [ ] **Step 3: 實作 `PlayerLink.swift`**

- [ ] **Step 4: 跑測試，確認通過**

先在 repo 根目錄 `npm ci`（播放器要用到套件）。
Run: `cd menubar && swift test`
Expected: 全部通過（慢測試略過）。跑完 `ls /tmp | grep sv-` 應該沒有殘留的資料夾，`pgrep -f server/main.ts` 不能出現測試留下的程序。

- [ ] **Step 5: 手動跑一次慢測試**

把 `connectingDoesNotKeepThePlayerAround` 暫時打開跑一次，確認大約 60 秒後收到 `.disconnected`，然後恢復成略過。

- [ ] **Step 6: Commit**

```bash
git add menubar
git commit -m "Connect the menu bar app to a running player and follow it"
```

### Task 4: 選單列 app 和 `.app` 包裝

**Files:**
- Create: `menubar/Sources/StreetVoiceMenuBar/main.swift`
- Create: `menubar/Sources/StreetVoiceMenuBar/StatusMenu.swift`
- Create: `menubar/Info.plist`
- Create: `menubar/package.sh`

**Interfaces:**
- Consumes: Task 2 的 `menuContent(for:isTooOld:)`、`MenuContent`；Task 3 的 `PlayerLink`、`LinkEvent`、`socketPath()`。
- Produces: `menubar/package.sh <版本>` 產生 `menubar/build/StreetVoice.app` 和 `menubar/build/StreetVoice.app.zip`（`menubar/build/` 加進 `.gitignore`）。Task 5、6、7 都用這兩個路徑。

AppKit 的部分沒有自動測試，靠 Step 4 的手動檢查。

- [ ] **Step 1: 實作 app**

- `main.swift`：`NSApplication.shared`，`setActivationPolicy(.accessory)`，交給 `StatusMenu`，`run()`。
- `StatusMenu`：持有 `PlayerLink(socketPath: socketPath())`。收到 `.changed` 或 `.tooOld` 時，如果還沒有 `NSStatusItem` 就建立一個，然後依照 `menuContent` 重畫選單；收到 `.disconnected` 時用 `NSStatusBar.system.removeStatusItem` 移除，清掉狀態和 `isTooOld`。
- 選單的順序和文字照 spec 的「選單」一節。前兩行用 `isEnabled = false`，`title`／`detail` 是 `nil` 的那行就不放。喜歡那行用 `state = .on`／`.off` 打勾。`controlsEnabled` 是 false 時停用六個控制項目。
- 選單打開時也要更新：保留 `NSMenuItem` 的參照，收到新狀態就改它們的 `title`，不要每秒重建整個選單（重建會讓打開中的選單閃一下或關掉）。
- 圖示：`NSImage(systemSymbolName: "music.note", accessibilityDescription: "StreetVoice")`，`isTemplate = true`。`isMakingSound` 是 false 時，`button.appearsDisabled = true`（讓圖示變淡）。
- 登入項目：啟動時如果 `UserDefaults` 沒有 `didRegisterLoginItem`，就呼叫 `SMAppService.mainApp.register()`，然後記成 true（失敗也記，避免每次啟動都試）。「登入時自動執行」的打勾看 `SMAppService.mainApp.status == .enabled`，點擊就 register 或 unregister。
- 「結束選單列 app」呼叫 `NSApp.terminate(nil)`。

- [ ] **Step 2: 寫 `Info.plist` 和 `package.sh`**

`Info.plist`：`CFBundleIdentifier` = `tw.cades.streetvoice-menubar`，`CFBundleName`／`CFBundleDisplayName` = `StreetVoice`，`CFBundleExecutable` = `StreetVoiceMenuBar`，`CFBundlePackageType` = `APPL`，`LSUIElement` = true，`LSMinimumSystemVersion` = `13.0`，`CFBundleShortVersionString` 和 `CFBundleVersion` 放 `__VERSION__`，由 script 替換。

`package.sh <版本>`（`set -euo pipefail`，可以從任何目錄執行）：
1. `swift build -c release --arch arm64 --arch x86_64`
2. 組出 `build/StreetVoice.app/Contents/{MacOS,Info.plist}`，executable 從 `.build/apple/Products/Release/StreetVoiceMenuBar` 複製。
3. 替換版本，`codesign --force --sign - build/StreetVoice.app`
4. `ditto -c -k --keepParent build/StreetVoice.app build/StreetVoice.app.zip`

- [ ] **Step 3: 包裝並檢查**

Run: `menubar/package.sh 3.1.0 && lipo -archs menubar/build/StreetVoice.app/Contents/MacOS/StreetVoiceMenuBar && codesign -dv menubar/build/StreetVoice.app 2>&1 | grep Signature`
Expected: `x86_64 arm64`，以及 `Signature=adhoc`。

- [ ] **Step 4: 手動檢查（用測試用的播放器）**

1. `export STREETVOICE_HOME=/tmp/sv-manual`，`PATH=$PWD/test/silent-vlc:$PATH`，參考 Task 3 寫好 `state.json`，然後 `node server/main.ts &`。
2. 在同一個 shell 直接執行 `menubar/build/StreetVoice.app/Contents/MacOS/StreetVoiceMenuBar`（這樣才會帶到 `STREETVOICE_HOME`）。
3. 確認：選單列出現淡掉的音符；點開看得到「浪子回頭 — 茄子蛋」「1:10 / 3:20」。按「繼續」後圖示變亮，秒數在打開的選單裡會跳動。循環、喜歡的文字和打勾會跟著變（喜歡要登入才會成功，沒登入時不變是正常的）。按「停止音樂」後播放器結束，圖示消失。再起一次播放器，圖示會回來。
4. 用 `open menubar/build/StreetVoice.app` 打開一次，確認 Dock 沒有出現圖示，「系統設定 › 一般 › 登入項目」裡有 StreetVoice。檢查完後從選單取消「登入時自動執行」，再結束 app。
5. 清理：結束播放器、刪掉 `/tmp/sv-manual`。

- [ ] **Step 5: Commit**

```bash
git add .gitignore menubar
git commit -m "Show the player in the menu bar while it runs"
```

### Task 5: `streetvoice-cli menubar`

**Files:**
- Create: `cli/menubar.ts`
- Create: `test/menubar.test.js`
- Modify: `cli/index.ts`（`USAGE` 加一行、`main` 加分支）
- Modify: `README.md`（安裝方式、從瀏覽器下載要按「強制打開」、用 mod 的人跑 `npx streetvoice-cli menubar`）

**Interfaces:**
- Consumes: Task 4 的 zip 格式（解壓後是 `StreetVoice.app`）。
- Produces:
  - `export const releaseUrl = (version: string) => \`https://github.com/cades/streetvoice-player/releases/download/v${version}/StreetVoice.app.zip\``
  - `export const installMenuBar = async (options?: { version?: string; platform?: NodeJS.Platform; url?: string; applications?: string; open?: boolean }) => Promise<string>`：回傳要印的訊息，失敗時 throw `Error`，訊息照下面的文案。預設值：`version` 是自己的 `package.json` 版本，`platform` 是 `process.platform`，`url` 是 `releaseUrl(version)`，`applications` 是 `~/Applications`，`open` 是 true。
  - `export const ownVersion = () => string`：從 `import.meta.url` 往上找第一個 `name` 是 `streetvoice-cli` 的 `package.json`（在 repo 是 `../package.json`，在 npm 套件裡是 `../../package.json`）。

流程照 spec 的「安裝」一節：非 macOS 就 throw `選單列 app 只有 macOS 版`；用 `fetch` 下載（會跟著 GitHub 的轉址），404 就 throw `這個版本（v<版本>）還沒有選單列 app`，其他非 2xx 就 throw `下載失敗：HTTP <狀態碼>`。zip 先寫進 `mkdtemp` 的暫存資料夾，再用 `ditto -x -k` 解壓到同一個暫存資料夾。接著用 `osascript -e 'quit app id "tw.cades.streetvoice-menubar"'` 讓正在跑的 app 結束（沒在跑也不算錯）。然後 `mkdir -p` applications 資料夾，`rm -rf` 舊的 `StreetVoice.app`，把新的搬進去。`open` 是 true 時執行 `open <路徑>`。成功時回傳 `選單列 app 裝好了，播放器在跑時選單列會出現圖示`。

- [ ] **Step 1: 寫會失敗的測試**

```js
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { test } from 'node:test'
import { installMenuBar, ownVersion, releaseUrl } from '../cli/menubar.ts'

const isMac = process.platform === 'darwin'

/** A zip holding a fake StreetVoice.app whose marker file says which one it is. */
const fakeZip = marker => { /* mkdtemp 裡建 StreetVoice.app/Contents/marker，寫入 marker，用 ditto -c -k --keepParent 壓縮，回傳 zip 的 Buffer */ }
const serve = async (t, handler) => { /* createServer(handler).listen(0)，t.after 關掉，回傳 http://127.0.0.1:<port>/StreetVoice.app.zip */ }

test('the release address follows the version', () => {
  assert.equal(releaseUrl('3.1.0'), 'https://github.com/cades/streetvoice-player/releases/download/v3.1.0/StreetVoice.app.zip')
  assert.equal(ownVersion(), JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version)
})

test('only macOS has it', async () => {
  await assert.rejects(installMenuBar({ platform: 'linux' }), { message: '選單列 app 只有 macOS 版' })
})

test('a version without the app says so', { skip: !isMac }, async t => {
  const url = await serve(t, (_, response) => response.writeHead(404).end())
  await assert.rejects(installMenuBar({ version: '9.9.9', url, applications: mkdtempSync('/tmp/sv-apps-'), open: false }), { message: '這個版本（v9.9.9）還沒有選單列 app' })
})

test('replacesAnOlderApp', { skip: !isMac }, async t => {
  const applications = join(mkdtempSync('/tmp/sv-apps-'), 'Applications') // 還不存在
  const zip = fakeZip('new')
  const url = await serve(t, (_, response) => response.writeHead(200).end(zip))
  mkdirSync(join(applications, 'StreetVoice.app', 'Contents'), { recursive: true })
  writeFileSync(join(applications, 'StreetVoice.app', 'Contents', 'leftover'), 'old')
  assert.equal(await installMenuBar({ url, applications, open: false }), '選單列 app 裝好了，播放器在跑時選單列會出現圖示')
  assert.equal(readFileSync(join(applications, 'StreetVoice.app', 'Contents', 'marker'), 'utf8'), 'new')
  assert.equal(existsSync(join(applications, 'StreetVoice.app', 'Contents', 'leftover')), false)
})
```

`replacesAnOlderApp` 的情境改成「資料夾裡已經有舊版」。另外加一個 `installs into a folder that does not exist yet`：applications 不存在時也能裝好。測試結束要刪掉 `/tmp/sv-apps-*`。

- [ ] **Step 2: 跑測試，確認失敗**

Run: `npm run build && node --test test/menubar.test.js`
Expected: FAIL，找不到 `../cli/menubar.ts`。

- [ ] **Step 3: 實作 `cli/menubar.ts`，接進 `cli/index.ts`**

`USAGE` 在 `logout` 那行之前加：`  streetvoice-cli menubar      裝上（或更新）macOS 選單列 app`。`main` 收到 `menubar` 時印出 `await installMenuBar()` 的回傳值。

- [ ] **Step 4: 跑全部測試和型別檢查**

Run: `npm run typecheck && npm test`
Expected: 全部通過。

- [ ] **Step 5: 用真的 zip 驗證 Gatekeeper（spec「測試」最後一點的 PR 階段版本）**

1. `menubar/package.sh 3.1.0`
2. 用 `node -e` 寫幾行 `http.createServer`，在本機送出 `menubar/build/StreetVoice.app.zip`（不要裝第三方的 HTTP 伺服器套件）。
3. `node -e "import('./cli/menubar.ts').then(m => m.installMenuBar({ url: 'http://127.0.0.1:<port>/StreetVoice.app.zip', applications: '/tmp/sv-gk' })).then(console.log)"`
4. 確認 `xattr -l /tmp/sv-gk/StreetVoice.app` 沒有 `com.apple.quarantine`，app 直接打開，沒有跳出「無法打開」或「Apple 無法驗證」的視窗。
5. 結束 app、從登入項目取消，刪掉 `/tmp/sv-gk`。

被擋的話停下來回報使用者，不要繼續後面的 task。

- [ ] **Step 6: Commit**

```bash
git add cli/menubar.ts cli/index.ts test/menubar.test.js README.md
git commit -m "Install the menu bar app with streetvoice-cli menubar"
```

### Task 6: GitHub Actions

**Files:**
- Create: `.github/workflows/menubar.yml`
- Modify: `README.md`（「發布」一段：改版本號 → 推 `v<版本>` tag → 等 Release 出現 zip → `npm publish`）

**Interfaces:**
- Consumes: Task 4 的 `menubar/package.sh` 和產出路徑。

一個 workflow，`runs-on: macos-latest`，`permissions: contents: write`：
- `pull_request` 和推到 `master`：`actions/setup-node`（24）、`npm ci`、`cd menubar && swift test`、`menubar/package.sh 0.0.0`（確認包得起來）。
- `push` 的 tag `v*`：用 tag 去掉 `v` 當版本，跑 `swift test` 和 `package.sh`，再跑 `gh release create "$GITHUB_REF_NAME" menubar/build/StreetVoice.app.zip --title "$GITHUB_REF_NAME" --notes "安裝選單列 app：執行 streetvoice-cli menubar"`（`GH_TOKEN: ${{ github.token }}`）。tag 的版本跟 `package.json` 不一樣時要讓 job 失敗。

- [ ] **Step 1: 寫 workflow 和 README 的發布步驟**

- [ ] **Step 2: 本機檢查語法**

Run: `ruby -ryaml -e 'YAML.load_file(".github/workflows/menubar.yml")' && echo ok`（有 `actionlint` 就改用它）
Expected: `ok`

- [ ] **Step 3: Commit、push、開 PR，確認 PR 上的 job 是綠的**

```bash
git add .github README.md
git commit -m "Build and test the menu bar app on GitHub Actions, and release it from tags"
git push -u origin menu-bar-app
```

開 PR 前照使用者的規則跑 `/superpowers:requesting-code-review`（最多兩輪）。PR 開好後，CI 紅了就修到綠。

### Task 7: 發布 3.1.0（PR merge 之後，每一步都先問使用者）

照 spec 的「發布」一節做，這裡只列檢查點：

- [ ] **Step 1:** 問過使用者後，開一個 PR 把版本改成 3.1.0（`npm version 3.1.0 --no-git-tag-version`，並檢查 `.claude-plugin/` 裡有沒有寫版本）。merge。
- [ ] **Step 2:** 問過使用者後，`git tag v3.1.0 <merge commit> && git push origin v3.1.0`。確認 Actions 跑完，`gh release view v3.1.0` 列出 `StreetVoice.app.zip`。
- [ ] **Step 3:** `npm run build && node dist/cli/index.js menubar`。確認 app 直接打開、沒被擋，跟真的播放器連得上（可以用 `STREETVOICE_HOME` 測試播放器，或使用者同意後用平常的播放器），也出現在登入項目裡。被擋就停下來，不要 `npm publish`。
- [ ] **Step 4:** 問過使用者後執行 `npm publish`。確認 `npm view streetvoice-cli version` 是 `3.1.0`。
