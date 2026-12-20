# macOS 選單列 app：交接

2026-12-21 使用者的願望，原話：「有點貪心，想許願加個 macOS 的 menu bar app」。還沒討論過，這份是給下一個 session 的起點，不是設計。下一步是 brainstorming：先問清楚為什麼想要、要做到什麼，再定設計。

## 現況：多一個畫面就好

3.0.0（PR #8）起，背景只有一個播放器（`server/main.ts`，邏輯在 `core/playing.ts`），終端機、tmux 和 Claude Code 都只是連上它的畫面。選單列 app 可以當第四種畫面，不用改播放邏輯。架構圖在 `docs/architecture.svg`，設計在 `docs/superpowers/specs/2026-12-20-player-server-design.md`。

要接上它需要知道的事：

- **socket**：`~/.local/state/streetvoice-cli/player.sock`，設了 `STREETVOICE_HOME` 就在那個資料夾裡（`server/place.ts`）。只有同一個使用者連得上。
- **訊息**：一行一則 JSON，全部 ASCII，非 ASCII 字元寫成 `\uXXXX`。格式在 `core/protocol.ts`，`PROTOCOL = 1`：
  - 先送 `{"kind":"hello","protocol":1,"isWindow":true}`。
  - 之後收到 `news`：第一次是完整的 `Shared`（佇列、第幾首、狀態、秒數、循環、喜歡、主題），之後只有變動的欄位。
  - 要做事就送 `{"kind":"wish","id":1,"wish":{"kind":"toggle-pause"}}`，做完會收到 `{"kind":"done","id":1}`。wish 的種類：`play`、`skip`（`step` 是 1 或 -1）、`toggle-pause`、`seek`、`change-repeat`、`change-theme`、`toggle-like`、`stop`。
  - 也可能收到 `toast`（要顯示的一句話）和 `too-old`（播放器比這個畫面新，要更新）。
- **isWindow**：`true` 算畫面，畫面還在時播放器不會自己結束；`false` 一樣收得到 news（`streetvoice-cli pause` 就是這樣）。沒有畫面也沒在放歌，播放器一分鐘後會自己結束。選單列 app 一直開著，如果算畫面，播放器就永遠不會結束（閒置約 100 MB 記憶體、幾乎不用 CPU）。這要決定。
- **啟動播放器**：現在由畫面負責。沒人在跑時，`server/connect.ts` 會用 node 執行 `server/main`。原生 app 沒有 node 可用。另外，從 Finder 或登入時開的 app 拿不到 shell 的 PATH，找不到 nvm 裝的 node 和 `streetvoice-cli`。可能的做法：只在播放器已經在跑時連上；或用登入 shell 執行 `streetvoice-cli`（例如 `zsh -lc`）；或請使用者設定路徑。
- **歌曲資料**：`Song` 只有 `id`、`title`、`artist`、`seconds`，沒有封面。想在選單裡顯示封面，要先從街聲的接口多讀一個欄位（`core/streetvoice.ts`）。

## 幾種做法（還沒跟使用者討論）

1. **原生 Swift app**（SwiftUI 的 `MenuBarExtra`，macOS 13 以上）：直接連 socket，即時更新。還可以接上 `MPNowPlayingInfoCenter` 和 `MPRemoteCommandCenter`，讓控制中心的「正在播放」和鍵盤上的播放鍵也能用，這可能比選單列本身更有用。要決定怎麼發布：
   - 沒簽章的 app 從瀏覽器下載，會被 Gatekeeper 擋。
   - 放進 npm 套件，由 `streetvoice-cli menubar` 之類的指令打開：npm 裝的檔案應該沒有隔離標記，沒簽章也能執行，但要實際驗證。
   - Homebrew cask，最好要公證，需要 Apple Developer 帳號。
2. **SwiftBar／xbar 外掛**：一支 script 顯示正在播的歌，選單項目執行 `streetvoice-cli pause|next|prev`。最便宜，但使用者要先裝 SwiftBar。用 SwiftBar 的 streamable 外掛搭配 `nc -U`，就能做到不輪詢、即時更新。
3. **Electron 或 Tauri**：太重，不建議。

這台 Mac 有 Swift 6.4（Xcode 命令列工具），macOS 27.2。

## 下一個 session 要先問使用者的

- 為什麼想要：瞄一眼正在播什麼？不想切到終端機就能控制？想用鍵盤的播放鍵或控制中心？
- 要做到哪裡：只有正在播的歌加上暫停、換歌，還是也要能挑歌單、搜尋？
- 給誰用：只有自己，還是要讓其他人也裝得到（這會決定簽章和發布方式）？
- 選單列 app 開著時，播放器該不該一直在背景待命？

## 測試這個專案時

- 用 `STREETVOICE_HOME=/tmp/某個短路徑` 另開一個播放器，不要碰 `~/.local/state/streetvoice-cli/`。socket 路徑不能超過大約 104 個字元。
- 把 `test/silent-vlc` 放在 PATH 最前面，就不會出聲。
- 要用 tmux 就自己開：`tmux -L 名字 -f /dev/null`，不要動使用者正在用的 tmux。
- 使用者的 Claude Code mod 是連結到主要 checkout `~/code/streetvoice-cli` 的（`~/.claude/skills/streetvoice`），那裡要 `git pull` 才會是新版。
