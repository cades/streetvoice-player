# 一個播放器 server，給所有畫面用

日期：2026-12-20
狀態：使用者已在 2026-12-21 核准，可以開始實作。

這份文件也是交接檔，沒看過先前討論的人可以直接從這裡開始。

## 為什麼要做

現在每個終端機播放器各放各的歌。Claude Code 的各個 session 雖然會同步，但做法是每個開過 `/sv` 的 session 每 300 毫秒讀一次 `$.store`，而且跟終端機、tmux 完全不同步。

使用者想學 Emacs 的 server 和 client：背景只有一個播放器，終端機、tmux、Claude Code 都只是它的畫面，開幾個都行，不管用哪個都同步。

## 目標

- 同一個使用者在一台電腦上只有一個播放器在放歌。終端機（可以多開）、tmux 的右側 pane、Claude Code 的 `/sv` 看到的歌曲、進度、暫停、循環、喜歡和主題都一樣，在哪裡按都算數。
- **所有畫面都關掉之後，音樂繼續放**（使用者決定）。關畫面的方式不影響音樂：`q`、Ctrl+C、關掉終端機視窗、結束 Claude Code 都一樣。
- 拿掉 `$.store` 的 300 毫秒輪詢，完成 issue #6 要的效果，不用再等 Claude Code 支援 store 變更事件。

## 不做

- 不同電腦之間的同步、從網路連進來控制。
- 同步每個畫面正在看的分頁、搜尋字和游標。音樂共用，瀏覽各自獨立。
- 開機自動啟動、用 launchd 之類的服務管理。
- 保留 `$.store` 的舊同步方式當備案。兩套並存會讓「誰在放歌」又變複雜。

## 做了也算失敗的情況

- 同時出現兩個 server，兩首歌一起放。
- 畫面全關後，使用者找不到方法讓音樂停下來。
- server 異常結束後，VLC 還在放，而且沒有畫面控制得了它。
- 沒在用的時候，背景程式一直留著。

## 考慮過的做法

1. **server 只管播放，每個畫面自己管瀏覽（採用）。** server 負責 VLC、播放清單、循環、喜歡、主題和「換歌時查喜歡了沒」。每個畫面照舊自己向街聲抓榜單、歌單和歌詞。`core/player.ts` 幾乎不用改，只有 `core/shared-player.ts` 這一層換掉。
2. **server 連頁面內容也管，畫面只負責畫。** 各畫面更輕，但分頁、搜尋字、載入狀態都要按畫面分開存在 server，通訊協定大很多，使用者也感覺不到差別。
3. **沿用現在的「其中一個 session 負責放歌」，只把 `$.store` 換成別的儲存。** 選誰放歌、換手、判斷對方當掉都要留著，而且全部畫面關掉後沒有人能繼續放，做不到這次的目標。

## 設計

### server

- 一支 Node 程式，用 `createPlayer`（`core/player.ts`）和 `nodeAbilities`（`cli/node-host.ts`）放歌。不畫任何東西。
- 從 npm 安裝時跑 `dist/` 裡編譯好的版本。從 Claude Code 外掛資料夾跑時直接執行 `.ts`，Node.js 22.18 以上不用編譯。
- **socket 的位置**：`~/.local/state/streetvoice-cli/player.sock`，資料夾權限 0700。不要用 `$TMPDIR`，不同方式啟動的程式可能拿到不同的值。macOS 的 socket 路徑上限約 104 bytes。
- **啟動**：任何畫面打開時，連不上就啟動一個脫離自己的 server 再連。
- **只能有一個**：檢查、清掉當機留下的 socket 檔、開始監聽，這三步要在同一個鎖裡做。少了鎖，兩個畫面同時啟動時，後到的會刪掉先到的剛建好的 socket。
- **結束**：沒有畫面連著，而且沒在放歌，持續一分鐘就自己結束。暫停也算沒在放歌。放完清單後也一樣。
- **記住上次聽到哪裡**：播放清單、第幾首、進度、循環、主題存在同一個資料夾的 `state.json`，換歌、暫停和結束時寫入。server 當掉的話，會回到這首歌上次寫入的位置。下次啟動是暫停狀態，按 `k` 從原處繼續。終端機版原本存在 `~/.config/streetvoice-cli/settings.json` 的主題，第一次啟動時讀進來。

### 通訊

- Unix socket，一行一個 JSON。讀的那端要自己把收到的片段接成整行，一段不一定剛好是一行。
- 畫面送出：打招呼（協定版本）、現有的四種 `Order`（播放、上下一首、暫停、快轉）、循環、主題、喜歡、「帳號變了」、停止。
- server 送出：連上時給完整狀態，之後只送變動。播放清單只在換清單時送，每秒的進度更新不帶清單。「跳過某首歌」之類的通知送給所有畫面。
- **版本不同**：協定版本是一個整數。畫面比 server 新時，請 server 存好狀態後結束，再啟動新的，從原處繼續放。畫面比 server 舊時，不連線，顯示要更新哪個程式。

### 終端機

- `q` 和 Ctrl+C 都是關掉這個畫面，音樂繼續。這跟現在不同：目前按了會停。
- 如果關掉時還在放歌，離開後在終端機印一行，說明音樂還在放，以及怎麼停。
- 新指令：`streetvoice-cli stop`、`pause`、`next`、`prev`，不打開畫面。`stop` 會停掉音樂；沒有畫面開著時 server 也馬上結束，有的話畫面照常能用。`pause`、`next`、`prev` 在 server 已經結束時會重新啟動它，從上次的地方繼續。這幾個字因此不能再當作啟動時的搜尋字，跟 `/sv` 的子指令一致。
- 不加停止鍵。按暫停再關掉畫面，一分鐘後 server 就會自己結束，效果相同。

### tmux plugin

- `prefix + S` 變成打開或關掉 pane，在別的視窗按會搬過去。背景的 `streetvoice` session 可以刪掉。播放器是整個 session 唯一的 pane 時，關掉前仍然要先留一個 shell，否則 tmux 會跟著關掉。
- `prefix + P` 和 `prefix + N` 改成執行 `streetvoice-cli pause` 和 `next`，沒有 pane 也能用。
- `#{@streetvoice-song}` 要在 pane 關掉後仍然更新，所以改由 server 設定。畫面打招呼時附上自己的 tmux socket 路徑，server 換歌時更新這些 tmux，結束時清掉。

### Claude Code

- 打開 `/sv` 時，先用 `$.process.run` 跑一支啟動程式，確保 server 在執行，再用 `$.process.open` 開 `nc -U <socket>` 當連線。沒開過 `/sv` 的 session 什麼都不啟動。
- session 結束時只關掉連線。
- `/sv stop` 停掉音樂。
- 開過 `/sv` 的 session 會一直連著，所以它還開著時，server 不會自己結束。閒置的 server 幾乎不用 CPU。
- **會多一個需求**：現在只有登入要用 Node.js，之後放歌也要，而且要 22.18 以上。沒有時要顯示清楚的說明，不能只是沒反應。
- `nc -U` 在 macOS 內建。Linux 的 `nc` 有些版本沒有 `-U`，這時改用一支小的 Node 程式轉接。

## 已經驗證過的事

2026-12-20 在 macOS 27.2.1、Claude Code 2.1.353、tmux 3.5a、Node.js 24 上，用丟棄式的小 server 和小 mod 試的，不是真的播放器：

- mod 用 `$.process.open` 開 `nc -U`，可以雙向即時溝通。兩個真的 Claude Code session 同時連著，單程 0 到 6 毫秒。
- mod 啟動的 server（先跑一支程式，由它用 `detached` 啟動 server）在 Claude Code 正常 `/exit` 之後繼續執行。
- 強制砍掉 Claude Code 後，`nc` 會跟著結束，server 看得到連線斷開。server 停掉時，mod 馬上讀到連線結束。
- server 閒置 20 秒量不到 CPU，記憶體約 88 MB。每條 `nc` 連線約 1.6 MB。
- `core/` 不用編譯、不用裝套件，Node.js 就能直接執行。

2026-12-21 補驗：啟動 VLC 的程式被 `kill -9` 時，真的 VLC 在 1 秒內自己結束，不會留下控制不到的音樂。

還沒驗證：電腦睡眠再喚醒後，連線和 VLC 是否正常。

## 實作順序

每一步做完都能用，測試也都要通過。

1. server、通訊協定，以及 `streetvoice-cli stop`、`pause`、`next`、`prev`。
2. 終端機改成連 server。
3. tmux plugin 簡化。
4. Claude Code 改成連 server，刪掉 `$.store` 同步和 `core/shared-player.ts` 裡選誰放歌的部分。
5. README：新的按鍵行為、怎麼停音樂、Node.js 需求，以及 tmux plugin 和 Claude Code 可以一起裝。

## 要測的事

- 自動測試：兩個畫面看到同樣的狀態、兩個畫面同時啟動只會有一個 server、當機留下的 socket、版本不同、畫面全關後繼續換下一首、閒置後結束、重開後從原處繼續。
- 手動測試：終端機兩個、tmux 一個、真的 Claude Code 兩個同時開著，互相控制，再一個一個關掉。
- 手動測試時不要放出聲音：`PATH="$PWD/test/silent-vlc:$PATH"`，裡面的 `vlc` 會回報播放進度，但不出聲。
- tmux 測試一律用自己的 server（`tmux -L 名稱 -f /dev/null`），不要碰使用者正在用的。

## 目前的狀況

- PR #7 已在 2026-12-20 合併。npm 上還是 2.0.0，沒有新畫面。
- 使用者的 tmux 用的是 `~/.tmux/plugins/streetvoice-player` 裡從 PR #7 分支編譯的版本，所以遠端的 `worktree-tmux-side-pane` 分支先不要刪。
