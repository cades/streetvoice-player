# macOS 選單列 app：交接

2026-12-21 使用者的願望，原話：「有點貪心，想許願加個 macOS 的 menu bar app」。這份是給下一個 session 的起點，還不是設計。下一步是 brainstorming：先問完下面「還沒決定的」，再寫設計給使用者核准。

## 使用者已經決定的（2026-12-21）

- **為什麼**：「主要是想有個地方可以關掉音樂。雖然我們到處都有放提醒了，但難免有人會沒看到」。關掉所有畫面後音樂會繼續放，這個 app 是給沒注意到的人一個看得到、按得到的地方。
- **原生 app**。
- **讓大家裝**：放在 GitHub Release，不上 App Store。
- **技術**：使用者不熟 macOS 的開發工具，沒有指定，「越輕量越好」。
- **定位**：使用者的比喻是「有點像 Docker Desktop 的定位」：背景有一個引擎，選單列看得到它在跑，點開就能停。跟 Docker Desktop 不同的是，它「只是另一個畫面」（使用者原話）：不啟動也不掌管背景的播放器，只連已經在跑的那一個。
- **能控制，不要炫砲畫面**：使用者原話「我覺得也可以支援控制，但就不用炫砲畫面了」。選單裡有歌名和控制按鈕，用系統原生的選單樣式，不做動畫、主題、封面。

## 由此推出的建議（還沒給使用者核准）

- **圖示就是提醒**：背景播放器在跑時，選單列看得到圖示（在放歌和暫停最好看得出差別）。點開有歌名、歌手、進度（例如 1:05 / 3:20），還有暫停／繼續、上一首、下一首、停止。喜歡和循環要不要放，設計時問使用者。挑歌單、搜尋不做。
- **不讓播放器一直待命**：雖然概念上是另一個畫面，但在訊息裡用 `isWindow: false` 連上，所以 app 一直開著，播放器也照樣會在沒有其他畫面、沒在放歌的一分鐘後自己結束。沒有播放器時，看 socket 檔出現了再連。這樣完全不需要 node。
- **最輕量的寫法**：一個 Swift Package，用系統內建的 `NSStatusItem`（AppKit）或 SwiftUI 的 `MenuBarExtra`，不用 Xcode 專案、不用第三方套件。用 script 包成 `.app`，在 GitHub Actions 的 macOS runner 上編譯（Apple Silicon 和 Intel 都要），zip 起來附在 Release 上。
- **開機自動執行**：用 `SMAppService` 加入登入項目，選單裡放一個開關。

## 現況：多一個畫面就好

3.0.0（PR #8）起，背景只有一個播放器（`server/main.ts`，邏輯在 `core/playing.ts`），終端機、tmux 和 Claude Code 都只是連上它的畫面。選單列 app 可以當第四種畫面，不用改播放邏輯。架構圖在 `docs/architecture.svg`，設計在 `docs/superpowers/specs/2026-12-20-player-server-design.md`。

要接上它需要知道的事：

- **socket**：`~/.local/state/streetvoice-cli/player.sock`，設了 `STREETVOICE_HOME` 就在那個資料夾裡（`server/place.ts`）。只有同一個使用者連得上。
- **訊息**：一行一則 JSON，全部 ASCII，非 ASCII 字元寫成 `\uXXXX`。格式在 `core/protocol.ts`，`PROTOCOL = 1`：
  - 先送 `{"kind":"hello","protocol":1,"isWindow":true}`。
  - 之後收到 `news`：第一次是完整的 `Shared`（佇列、第幾首、狀態、秒數、循環、喜歡、主題），之後只有變動的欄位。
  - 要做事就送 `{"kind":"wish","id":1,"wish":{"kind":"toggle-pause"}}`，做完會收到 `{"kind":"done","id":1}`。wish 的種類：`play`、`skip`（`step` 是 1 或 -1）、`toggle-pause`、`seek`、`change-repeat`、`change-theme`、`toggle-like`、`stop`。
  - 也可能收到 `toast`（要顯示的一句話）和 `too-old`（播放器比這個畫面新，要更新）。
- **isWindow**：`true` 算畫面，畫面還在時播放器不會自己結束；`false` 一樣收得到 news（`streetvoice-cli pause` 就是這樣）。沒有畫面也沒在放歌，播放器一分鐘後會自己結束（閒置時約 100 MB 記憶體、幾乎不用 CPU）。
- **啟動播放器**：現在由畫面負責。沒人在跑時，`server/connect.ts` 會用 node 執行 `server/main`。從 Finder 或登入時開的 app 拿不到 shell 的 PATH，找不到 nvm 裝的 node。照上面的建議，選單列 app 只連已經在跑的播放器，就不會碰到這個問題。
- **歌曲資料**：`Song` 只有 `id`、`title`、`artist`、`seconds`，沒有封面。想在選單裡顯示封面，要先從街聲的接口多讀一個欄位（`core/streetvoice.ts`）。

## 還沒決定的，要先問使用者

1. **macOS 擋下載的 app 怎麼處理**：從瀏覽器下載、沒經過 Apple 公證的 app，打開時會被 Gatekeeper 擋。新版 macOS 已經不能按右鍵「打開」繞過，要到「系統設定 › 隱私權與安全性」按「強制打開」。只做 ad-hoc 簽章擋不了。選項：
   - 照樣發布沒公證的 app，README 寫清楚怎麼打開。免費，但每個人都要多一步。
   - 加入 Apple Developer Program（每年 99 美元），在 GitHub Actions 簽章並公證。下載就能直接開。
   - 讓 `streetvoice-cli` 幫忙安裝（例如 `streetvoice-cli menubar`，從 GitHub Release 下載或隨 npm 套件附上，放進 `~/Applications`）。不是透過瀏覽器下載的檔案應該沒有隔離標記，可以直接開，但要實際驗證。只適用於有裝 `streetvoice-cli` 的人。
   - Homebrew 官方的 cask 現在要求公證，自己開的 tap 能不能裝沒公證的 app，要查清楚再說。
2. **支援到哪個 macOS 版本**：`MenuBarExtra` 要 macOS 13 以上，`NSStatusItem` 更舊的版本也能用。
3. **圖示什麼時候出現**：Docker 的鯨魚一直都在，引擎停了也在。這裡建議只在播放器在跑時出現，圖示出現就代表有聲音在放，比較像提醒；缺點是沒在放時找不到 app 的設定（例如登入時自動執行的開關）。
4. 選單裡要不要放喜歡和循環。

順帶可以問：要不要也接上控制中心的「正在播放」和鍵盤上的播放鍵（`MPNowPlayingInfoCenter`、`MPRemoteCommandCenter`）。這是另一件事，使用者沒提，不要預設要做。

不建議的做法：SwiftBar／xbar 外掛（每個人都要先裝 SwiftBar，不算原生 app）、Electron 或 Tauri（太重，跟「越輕量越好」相反）。

這台 Mac 有 Swift 6.4（Xcode 命令列工具），macOS 27.2。

## 測試這個專案時

- 用 `STREETVOICE_HOME=/tmp/某個短路徑` 另開一個播放器，不要碰 `~/.local/state/streetvoice-cli/`。socket 路徑不能超過大約 104 個字元。
- 把 `test/silent-vlc` 放在 PATH 最前面，就不會出聲。
- 要用 tmux 就自己開：`tmux -L 名字 -f /dev/null`，不要動使用者正在用的 tmux。
- 使用者的 Claude Code mod 是連結到主要 checkout `~/code/streetvoice-cli` 的（`~/.claude/skills/streetvoice`），那裡要 `git pull` 才會是新版。
