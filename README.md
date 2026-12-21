<h1 align="center">
  <img src="https://raw.githubusercontent.com/cades/streetvoice-player/master/docs/hero.svg" alt="StreetVoice Player" width="100%">
</h1>

<p align="center">
  <b>在終端機、tmux 和 Claude Code 裡聽 <a href="https://streetvoice.com">StreetVoice 街聲</a></b><br>
  非官方的播放器，背景只有一個，開幾個畫面都同步
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/streetvoice-cli"><img src="https://img.shields.io/npm/v/streetvoice-cli?style=for-the-badge&color=c2386b&labelColor=12142b" alt="npm 版本"></a>
  <img src="https://img.shields.io/badge/Node.js-22%2B-2ec4b6?style=for-the-badge&labelColor=12142b" alt="Node.js 22 以上">
  <img src="https://img.shields.io/badge/tmux-plugin-1bb91f?style=for-the-badge&labelColor=12142b" alt="tmux plugin">
  <img src="https://img.shields.io/badge/Claude%20Code-mod-ff7a45?style=for-the-badge&labelColor=12142b" alt="Claude Code mod">
  <img src="https://img.shields.io/npm/l/streetvoice-cli?style=for-the-badge&color=7a2e7e&labelColor=12142b" alt="授權">
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/cades/streetvoice-player/master/docs/demo.svg" alt="示範：播放器開在 tmux 右側的 pane，先是合成器浪潮主題，再換成黑膠唱片行" width="100%">
</p>

## 可以做什麼

| 分頁 | 內容 |
| --- | --- |
| **我的** | 收藏的歌單、自己建立的歌單、喜歡的歌 |
| **榜單** | 即時排行，可以選搖滾、民謠、嘻哈、都會、電子、探索 |
| **搜尋** | 找歌名或歌手 |
| **歌單** | 街聲精選的歌單 |
| **歌詞** | 換歌時跟著換 |

播完自動接下一首，播不了的歌會跳過。按 `h` 就能喜歡正在播的歌。

畫面有兩個主題，按 `t` 換：**合成器浪潮**有夕陽和頻譜，**黑膠唱片行**有會轉的唱片。

不登入也能聽，只有「我的」和喜歡需要登入。

## 一個播放器，很多畫面

<p align="center">
  <img src="https://raw.githubusercontent.com/cades/streetvoice-player/master/docs/architecture.svg" alt="架構圖：終端機、tmux 側邊 pane 和 Claude Code 面板都連到同一個背景播放器，由它控制 VLC 出聲" width="100%">
</p>

終端機、tmux 和 Claude Code 都只是畫面，背景是同一個播放器。想開幾個都行，歌曲、進度、循環、喜歡和主題會同步，在哪個畫面按都算數。每個畫面看的分頁和搜尋各自獨立。

**關掉畫面，音樂會繼續放**，全部關掉也一樣。要停有三種方法：

- 按 `k` 暫停。
- 在終端機執行 `streetvoice-cli stop`。
- 在 Claude Code 輸入 `/sv stop`。
- 在 macOS 選單列的音符選「停止音樂」（要先裝[選單列 app](#選單列-appmacos)）。

沒有畫面也沒在放歌時，背景的播放器一分鐘後會自己結束。下次打開會停在上次聽到的地方。

## 安裝

都要先裝 [VLC](https://www.videolan.org/)，macOS 可以用 `brew install --cask vlc`。

下面三種可以只裝一種，也可以都裝。macOS 另外可以加裝選單列 app。

### 終端機

需要 Node.js 22 以上。

```sh
npm install -g streetvoice-cli
streetvoice-cli
```

### tmux

播放器會開在右側的 pane。先照上面裝好 `streetvoice-cli`，再用 [TPM](https://github.com/tmux-plugins/tpm) 裝 plugin：在 `~/.tmux.conf` 加這行，然後按 `prefix` + `I`。

```tmux
set -g @plugin 'cades/streetvoice-player'
```

| 按鍵 | 做什麼 |
| --- | --- |
| `prefix` + `S` | 打開播放器，再按一次關掉；在別的 window 按，會搬到那個 window |
| `prefix` + `P` | 暫停或繼續 |
| `prefix` + `N` | 下一首 |

關掉後音樂照放，`P` 和 `N` 不用打開播放器也能用。

想改按鍵，或在狀態列顯示正在播的歌：

```tmux
set -g @streetvoice-key 'S'
set -g @streetvoice-pause-key 'P'
set -g @streetvoice-next-key 'none'   # none 是不要這個按鍵
set -g status-right '#{@streetvoice-song}'
```

### Claude Code

需要 Node.js 22.18 以上。在 Claude Code 裡輸入：

```
/plugin install streetvoice --marketplace cades/streetvoice-player
```

裝好後輸入 `/sv`，播放器會開在側邊面板。

### 選單列 app（macOS）

背景的播放器在跑時，選單列會出現一個音符，點開可以看正在播的歌、暫停、換歌和停止音樂。StreetVoice 在放的時候，鍵盤的播放／暫停、上一首、下一首鍵，和控制中心的「正在播放」也能控制它。播放器沒在跑時圖示會消失。需要 macOS 13 以上。

```sh
streetvoice-cli menubar
```

這個指令會從 GitHub Release 下載跟 `streetvoice-cli` 同版本的 app，裝到 `~/Applications/StreetVoice.app` 並打開它。第一次打開會加進登入項目，不想要的話從選單取消「登入時自動執行」。

只裝了 Claude Code mod 的話，可以請 Claude 在終端機跑 `npx streetvoice-cli menubar`。

也可以從 [Releases](https://github.com/cades/streetvoice-player/releases) 用瀏覽器下載 `StreetVoice.app.zip`，但這個 app 沒經過 Apple 公證，第一次打開會被擋，要到「系統設定 › 隱私權與安全性」按「強制打開」。用上面的指令裝就不會被擋。

### 更新

| 裝的是 | 怎麼更新 |
| --- | --- |
| 終端機 | `npm install -g streetvoice-cli` |
| tmux | 先照上一列更新 `streetvoice-cli`，plugin 本身按 `prefix` + `U` 更新 |
| 選單列 app | 更新 `streetvoice-cli` 後再執行一次 `streetvoice-cli menubar` |
| Claude Code | 在終端機執行 `claude plugin marketplace update streetvoice-player`，再執行 `claude plugin update streetvoice@streetvoice-player` |

更新完執行一次 `streetvoice-cli stop` 或 `/sv stop`。背景的播放器停掉之後，下次打開才會是新版。

## 登入

在「我的」選「登入街聲」，會跳出一個全新的 Chrome 視窗，照平常的方式登入，登入好它會自己關掉。

密碼不會經過這個程式。只有街聲的登入憑證會存進 macOS 鑰匙圈（項目名稱 `streetvoice-mod`），每個畫面共用，登入一次就好。

登入目前只支援 macOS，需要 Google Chrome。

## 按鍵

終端機、tmux 和 Claude Code 都一樣，不同的只有最後幾列。

| 按鍵 | 做什麼 |
| --- | --- |
| `1` 到 `5` | 我的、榜單、搜尋、歌單、歌詞 |
| 上下鍵、Enter | 選歌、播放 |
| `j` `k` `l` | 上一首、暫停或繼續、下一首 |
| 空白鍵 | 暫停或繼續 |
| 左右鍵 | 倒退、快轉 15 秒 |
| `h` | 喜歡或取消喜歡 |
| `r` | 循環：關、全部、單首 |
| `t` | 換主題 |
| `/` | 搜尋 |
| `b`、Backspace | 從歌單返回 |
| PageUp、PageDown、Home、End | 快速捲動 |
| Tab、Shift+Tab | 在榜單換曲風；Claude Code 的其他頁是換按鈕 |
| Esc | 從歌單返回，或取消搜尋；Claude Code 是回到輸入框 |
| `q` | 關掉畫面，音樂照放 |
| Ctrl+C | 終端機和 tmux 跟 `q` 一樣 |

## 指令

| 終端機 | Claude Code | 做什麼 |
| --- | --- | --- |
| `streetvoice-cli` | `/sv` | 打開播放器 |
| `streetvoice-cli 茄子蛋` | `/sv 茄子蛋` | 直接搜尋 |
| `streetvoice-cli logout` | `/sv logout` | 登出，刪掉鑰匙圈裡的登入憑證 |
| `streetvoice-cli pause` | `/sv pause` | 暫停，或從剛才的地方繼續 |
| `streetvoice-cli next`、`prev` | `/sv next`、`/sv prev` | 下一首、上一首 |
| `streetvoice-cli stop` | `/sv stop` | 停掉音樂 |
| `streetvoice-cli menubar` | | 裝上或更新 macOS 選單列 app |
| | `/sv like`、`/sv repeat` | 喜歡或取消喜歡、切換循環 |
| | `/sv theme` | 換到下一個主題 |

## 限制

- 用的是街聲網站自己的接口，不是公開 API，街聲改版就可能失效。
- 只在 macOS 上測過。Linux 應該可以用，但還沒實際試過；Windows 不能用，因為背景的播放器靠 Unix socket 溝通。
- 一個清單最多列 500 首。
- 只能聽，不能下載。

## 開發

需要 Node.js 22.18 以上。

```sh
npm install
npm start              # 編譯並執行終端機播放器
npm test               # 會連街聲的網站
npm run test:mod       # 測試 Claude Code 面板，需要裝 Claude Code
npm run typecheck
```

| 資料夾 | 內容 |
| --- | --- |
| `core/` | 共用的部分：街聲接口、VLC、播放佇列、帳號、主題（`core/themes/`）和動畫圖案（`core/art/`） |
| `server/` | 背景的播放器：socket、上次聽到哪裡、tmux 狀態列的歌名。放歌的邏輯在 `core/playing.ts` |
| `cli/` | 終端機畫面和指令，用 [Ink](https://github.com/vadimdemedes/ink) 畫 |
| `streetvoice.tmux`、`tmux/` | tmux plugin |
| `hooks/`、`types/`、`.claude-plugin/` | Claude Code 面板 |
| `login/` | 登入視窗 |

畫面和背景的播放器透過 Unix socket 溝通，一行一則 JSON（`core/protocol.ts`），畫面這一端在 `core/follow.ts`。Claude Code 的 mod 不能自己開 socket，所以先執行 `server/start.ts`：沒有播放器就啟動一個，再印出轉接的指令，macOS 用 `nc -U`，其他系統用 `server/relay.ts`。

`core/` 不直接用 Claude Code 或 Node.js 的功能，需要的能力由 `core/host.ts` 的 `Host` 傳入。主題也一樣，`Box`、`Text`、`Button` 由兩邊各自傳入，所以改一次主題兩邊都會變。

背景的播放器把資料放在 `~/.local/state/streetvoice-cli/`，出錯的原因在裡面的 `server.log`。開發時可以另外開一個，不影響正在聽的，也不會出聲：

```sh
export STREETVOICE_HOME=/tmp/streetvoice-dev PATH="$PWD/test/silent-vlc:$PATH"
npm start
```

改了 `server/` 或 `core/` 之後，先 `stop` 再打開才會生效。畫面和背景播放器之間的訊息（`core/protocol.ts`）如果改到新舊版看不懂彼此，要把 `PROTOCOL` 加一。

改 tmux plugin 時，可以讓它開還沒發布的版本：`set -g @streetvoice-command 'node /路徑/dist/cli/index.js'`。

`claude plugin test` 會執行所有 `*.test.ts`，所以終端機這邊的測試要取名 `*.test.js`。

### 發布

`streetvoice-cli menubar` 會下載跟 CLI 同版本的 GitHub Release，所以要先有 Release 再 `npm publish`：

1. 改版本號：`npm version <版本> --no-git-tag-version`，走 PR merge 進 `master`。
2. 在 merge 後的 commit 推 tag：`git tag v<版本> && git push origin v<版本>`。GitHub Actions 會編譯選單列 app，建立 Release 並附上 `StreetVoice.app.zip`。tag 跟 `package.json` 的版本不一樣時 job 會失敗。
3. 等 Release 出現 `StreetVoice.app.zip`（`gh release view v<版本>`）。
4. `npm publish`。

## 授權

MIT
