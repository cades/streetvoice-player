# macOS 選單列 app：設計

2026-12-21。起點是同一個資料夾裡的 `2026-12-21-menu-bar-app-handoff.md`。

## 為什麼要做

所有畫面都關掉後，音樂會繼續放。README、終端機和 Claude Code 面板都有提醒，但難免有人沒看到。使用者的原話是「主要是想有個地方可以關掉音樂」。這個 app 讓沒注意到的人在選單列看得到圖示，點開就能停。

使用者用 Docker Desktop 來比喻：背景有一個引擎，選單列看得到它在跑。差別在於這個 app「只是另一個畫面」：它不啟動背景播放器，也不掌管它，只連上已經在跑的那一個。

## 目標

- 背景播放器在跑時，選單列出現圖示，點開就能停音樂。
- 選單裡有歌名和基本控制，用系統原生的選單樣式。
- 打一行指令就能裝好，第一次打開不會被 macOS 擋下來。
- 開機後自己在背景待命，不用記得去開它。

## 不做的

- 挑歌單、搜尋、歌詞、佇列。要做這些請打開終端機的播放器。
- 封面、動畫、主題。使用者原話：「不用炫砲畫面」。
- 啟動播放器。沒有播放器時 app 什麼都不做，也不需要 node。
- 控制中心的「正在播放」和鍵盤上的播放鍵。使用者沒提，之後要做再另外討論。
- 上 App Store、加入 Apple Developer Program、Homebrew。

## 失敗的情況（就算功能都能動）

- 圖示一直常駐。久了大家會習慣它在那裡，就失去提醒的作用。
- 播放器明明可以自己結束，卻因為這個 app 一直待命。
- 一般使用者要到「系統設定 › 隱私權與安全性」按「強制打開」才能用。這正好會卡住沒注意到提醒的人。

## 限制

- macOS 13 以上（`SMAppService` 需要 13）。Apple Silicon 和 Intel 都要能跑。
- 不用 Xcode 專案、不用第三方套件。使用者不熟 macOS 開發工具，要「越輕量越好」。
- 不經過 Apple 公證，所以不能靠使用者從瀏覽器下載。
- 不改播放邏輯和協定。app 只是播放器的另一個連線。

## 考慮過的做法

1. **Swift Package + AppKit 的 `NSStatusItem` / `NSMenu`**（採用）。用 `swift build` 編譯，再用 script 包成 `.app`。圖示的出現和消失、選單裡每秒更新的秒數都能直接控制。做法由使用者交給我決定，這是我選的。
2. SwiftUI 的 `MenuBarExtra`：一樣要 macOS 13，程式碼較短。但要讓圖示出現又消失、讓打開中的選單即時更新，在選單樣式下比較難掌控，出問題也比較難查。
3. Xcode 專案：要裝完整的 Xcode，跟「越輕量越好」相反。

交接檔已排除 SwiftBar／xbar 外掛（每個人都要先裝 SwiftBar）和 Electron／Tauri（太重）。

**怎麼讓 macOS 不擋**，使用者選了「由我們的程式幫忙裝」（2026-12-21）。另外兩個選項是：每年付 99 美元做簽章和公證，或不處理、在 README 寫怎麼繞過。理由是：播放器只會從 npm 的 `streetvoice-cli` 或 Claude Code mod 跑起來，所以需要這個 app 的人，電腦上一定已經有我們的 node 程式。2026-12-21 在這台 Mac（macOS 27.2）驗過：用 node 的 `https` 和 curl 下載的檔案只有 `com.apple.provenance`，沒有 `com.apple.quarantine`。

## 使用者決定的（2026-12-21）

- 原生 app，放在 GitHub Release，不上 App Store。
- 由 `streetvoice-cli menubar` 下載安裝。
- 圖示只在播放器在跑時出現，沒有播放器就看不到。
- 選單內容照下面「選單」那一節，包含喜歡和循環。

## 設計

### 放在哪裡

這個 repo 裡新開 `menubar/` 資料夾，放 Swift Package（`Package.swift`、`Sources/`、`Tests/`）、`Info.plist`，以及包成 `.app` 的 script。一個 executable target 就夠了，可以把協定和狀態的部分拆成一個 library target 方便測試。

### 安裝：`streetvoice-cli menubar`

1. 只在 macOS 上執行，其他系統印一句「選單列 app 只有 macOS 版」後結束。
2. 從 `https://github.com/cades/streetvoice-player/releases/download/v<版本>/StreetVoice.app.zip` 下載，`<版本>` 是這個 CLI 自己 `package.json` 的版本。找不到（404）就說「這個版本還沒有選單列 app」。
3. 如果 app 正在跑，先讓它結束。
4. 用 `ditto -x -k` 解壓，取代 `~/Applications/StreetVoice.app`（資料夾不存在就建立）。
5. 用 `open` 打開，印出「選單列 app 裝好了，播放器在跑時選單列會出現圖示」。

同一個指令也負責更新：重跑就會裝成跟 CLI 同一版。CLI 的說明文字（`USAGE`）加上這一行。README 寫上安裝方式；用 Claude Code mod 的人可以請 Claude 跑 `npx streetvoice-cli menubar`。Release 上的 zip 也可以自己用瀏覽器下載，README 說明這樣要到「隱私權與安全性」按「強制打開」。

### app 的生命週期

- `Info.plist` 設 `LSUIElement`，Dock 和 ⌘Tab 都看不到它。
- 第一次打開時，用 `SMAppService.mainApp.register()` 加入登入項目，並在 `UserDefaults` 記下「已經自動加入過」。之後使用者如果關掉，就不再自己打開。
- 一直在背景跑，沒有播放器時沒有圖示。

### 連線

- socket 路徑：有 `STREETVOICE_HOME` 就用 `$STREETVOICE_HOME/player.sock`，否則用 `~/.local/state/streetvoice-cli/player.sock`，跟 `server/place.ts` 一樣。從 Finder 或登入項目打開時不會有這個變數；測試時可以直接執行 binary 並帶上它。
- 沒連上時，監看那個資料夾（資料夾還不存在就監看它的上一層，或退而每幾秒檢查一次）。socket 一出現就連。連不上（例如舊的 socket 檔還在，但播放器已經不在了）就等下一次變動或下一次檢查。
- 連上後送 `{"kind":"hello","protocol":1,"isWindow":false}`。不算畫面，所以播放器照樣會在沒有畫面、沒在放歌的一分鐘後自己結束（`core/playing.ts` 的 `restWhenUnused`）。
- 收到第一則 `news` 才顯示圖示；之後的 `news` 只有變動的欄位，合併進手上的 `Shared`。
- 連線斷了就藏起圖示、清掉狀態，回去等 socket。
- 訊息是一行一則 JSON，非 ASCII 字元寫成 `\uXXXX`，標準的 JSON 解碼就看得懂。app 送出去的訊息本來就只有 ASCII。
- 收到 `toast`：不顯示。收到 `account-changed`：不處理。
- 協定版本在 Swift 裡寫死，並加一個測試讀 `core/protocol.ts` 的 `PROTOCOL` 來比對，兩邊不一致測試就失敗（我的決定）。要注意：播放器在 `greet` 收到比自己新的版本時會自己結束，好讓新版畫面啟動新版播放器。但選單列 app 不會啟動播放器，所以新版 app 連上舊版播放器時，音樂會直接停掉。目前 `PROTOCOL` 是 1，不會發生；將來調高版本時，要讓 `greet` 對 `isWindow:false` 的連線改回 `too-old` 之類的回應，不要自己結束。

### 選單

```
  夜空中最亮的星 — 逃跑計劃
  1:05 / 3:20
  ─────────────────
  暫停                 ← 暫停時變成「繼續」
  下一首
  上一首
  停止音樂
  ─────────────────
  ♡ 喜歡               ← 已喜歡時打勾
  循環：全部            ← 點一下換下一種
  ─────────────────
  ✓ 登入時自動執行
  結束選單列 app
```

- 前兩行是灰色、不能按的資訊列。歌名和歌手取自 `queue[index]`；時間格式跟 `core/labels.ts` 的 `clock` 一樣，用 `elapsed` / `length`。選單打開時，秒數也要跟著 `news` 更新。
- 狀態是 `loading` 時第二行顯示「載入中…」，`ended` 顯示「播完了」，`failed` 顯示 `reason`。佇列是空的時第一行顯示「還沒放過歌」。
- 按鈕送的 wish：暫停／繼續 → `toggle-pause`，下一首 → `skip` `step:1`，上一首 → `skip` `step:-1`，停止音樂 → `stop`，喜歡 → `toggle-like`，循環 → `change-repeat`。每次送都帶遞增的 `id`，收到的 `done` 可以忽略，畫面以 `news` 為準。
- 「喜歡」在 `heart` 的 `songId` 是目前這首、而且 `isLiked` 時打勾。
- 循環的文字：`off` → 「循環：關」，`all` → 「循環：全部」，`one` → 「循環：單首」，跟終端機的 `REPEAT_LABEL` 一致。
- 「登入時自動執行」反映 `SMAppService.mainApp.status`，點一下切換 register／unregister。
- 「結束選單列 app」只結束這個 app，不碰音樂。
- 收到 `too-old` 時，選單最上面加一行「請更新：執行 streetvoice-cli menubar」，控制按鈕停用。這時播放器不會再送 `news`（`greet` 回傳 `null`），但連線還在，所以圖示要照樣顯示，才看得到這行提示。

按「停止音樂」時，如果沒有其他畫面，播放器會馬上結束（`core/playing.ts` 的 `admit`），圖示也就跟著消失。有其他畫面時，播放器只會暫停。

### 圖示

用 SF Symbols 的 template 圖片，深色和淺色選單列都會自動配合。在放歌（`playing`、`loading`）時用一個音符；其他狀態（暫停、播完、失敗）用同一個圖示調淡，或換成帶暫停記號的版本，讓人看得出「沒在出聲，但播放器還在」。

### 編譯與發布

- `menubar/` 裡一個 script：`swift build -c release --arch arm64 --arch x86_64` 編成 universal binary，組成 `StreetVoice.app`（`Contents/MacOS/`、`Contents/Info.plist`），用 `codesign --force --sign -` 做 ad-hoc 簽章（Apple Silicon 上沒簽章的程式不能執行），再用 `ditto -c -k --keepParent` 壓成 `StreetVoice.app.zip`。
- `Info.plist` 的版本跟 `package.json` 一樣，由 script 填入。
- 新增 GitHub Actions workflow：推 `v*` tag 時在 macOS runner 上跑上面的 script，建立對應的 GitHub Release 並附上 zip。PR 上也跑 Swift 的編譯和測試。
- 發布順序：先推 tag、等 Release 出來，再 `npm publish`。否則剛發布的 CLI 跑 `menubar` 會下載不到。這個順序寫進 README 或發布說明。目前 repo 沒有任何 tag 和 workflow，這是第一個。

### 測試

- Swift：協定的編碼和解碼（含 `\uXXXX`）、`news` 合併、從 `Shared` 算出選單內容（各種狀態、空佇列、喜歡、循環、`too-old`）。
- 連一個真的播放器：用 `STREETVOICE_HOME=/tmp/短路徑` 另開一個播放器，`PATH` 最前面放 `test/silent-vlc`，讓 app 連上，確認收得到 `news`、送得出 wish、播放器結束後會回去等待。不要碰 `~/.local/state/streetvoice-cli/`。
- CLI 的 `menubar`：至少測非 macOS 的訊息和 404 的訊息，下載的位址要能替換成本機的測試伺服器。
- 實機驗證：PR 階段先把 zip 放在本機 HTTP 伺服器上，用 `menubar` 下載安裝後打開，確認沒被擋。從真的 Release 驗證是下面「發布」的第 3 步。

### 發布（使用者決定由實作的人負責，2026-12-21）

這個功能跟著 3.1.0 一起發。3.0.0 已經發布，它的 Release 沒有 app。PR merge 後由實作的人照下面的順序做。每一步都是對外公開、撤不回來的，所以做之前都要先問使用者：

1. 版本號改成 3.1.0（`package.json`、`package-lock.json`，以及其他寫著版本的地方，例如 `.claude-plugin/marketplace.json`），走一個 PR。
2. 推 `v3.1.0` tag，確認 workflow 建好 Release，並附上 `StreetVoice.app.zip`。
3. 在這台 Mac 上用 `node dist/cli/index.js menubar`（先 build）從真的 Release 安裝，確認 app 直接打開、沒被 Gatekeeper 擋，選單也能控制播放器。
4. `npm publish`。

如果第 3 步被擋，就不要 `npm publish`，回頭找使用者討論。

## 留給實作的人決定

- Swift 程式的檔案切分、型別命名。
- 圖示選哪個 SF Symbol、暫停時用調淡還是另一個圖示。
- 監看資料夾要用 `DispatchSource`、FSEvents，還是單純定時檢查（每 2 秒左右就夠）。
- 「讓正在跑的 app 結束」的做法（例如 `pkill -x` 或 AppleScript 的 `quit`）。
- Swift 測試用 XCTest 還是 Swift Testing，以 CI 的 macOS runner 跑得動為準。
