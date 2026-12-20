# 播放器 server 實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 背景只有一個播放器 server，終端機、tmux 和 Claude Code 都是它的畫面，互相同步；畫面全關後音樂繼續。

**Architecture:** `core/playing.ts` 管放歌和所有畫面共用的狀態，不碰網路，只收送一行一行的文字。`server/` 是它的 Node 外殼：socket、上次聽到哪裡、tmux 狀態列。`core/follow.ts` 是畫面那一端，取代 `core/shared-player.ts`。

**Tech Stack:** Node.js 內建模組（`net`、`fs`、`child_process`）、現有的 Ink 和 Claude Code mod。不加新套件。

**Spec:** `docs/superpowers/specs/2026-12-20-player-server-design.md`

## Global Constraints

- Node.js 22.18 以上。`server/` 和 `core/` 要能不編譯就執行，也要能編譯進 `dist/`，所以啟動別的檔案時，副檔名跟著自己走（`.ts` 或 `.js`）。
- `core/` 不直接用 Node.js 或 Claude Code 的功能。
- 資料夾 `~/.local/state/streetvoice-cli/`，權限 0700，裡面有 `player.sock`、`state.json`、`server.log`。測試用環境變數 `STREETVOICE_HOME` 換位置。
- 連線上每行一個 JSON，只用 ASCII。Claude Code 把切到一半的中文字當成非文字資料，會整段漏掉。
- 沒有畫面、也沒在放歌，滿 60 秒就結束。
- 自動和手動測試都不能出聲，也不能碰使用者正在用的 tmux 和 `~/.local/state/streetvoice-cli/`。

## Review Focus

規格沒寫、但最可能遇到的狀況，測試放在負責的那一步：

1. 兩個畫面同一瞬間各按一次「下一首」：要跳兩首（第 1 步）。
2. server 當掉後，開著的畫面都要自己連回來，不能只有按鍵的那個恢復（第 3 步）。
3. 有畫面開著時執行 `streetvoice-cli stop`：音樂停，畫面照常能用，再按 `k` 從原處繼續（第 1 步）。
4. 幾百首的播放清單，訊息會被切成很多段，切在字的中間也要讀得對（第 1 步）。
5. `state.json` 壞掉或是空的：當作第一次使用，不能打不開（第 2 步）。

---

### Task 1: 放歌和共用狀態（`core/playing.ts`）

**Files:** Create `core/protocol.ts`、`core/playing.ts`、`core/requests.ts`；Modify `core/player.ts`、`core/account.ts`、`core/host.ts`；Test `test/playing.test.js`、`test/simulate.js`

**Interfaces（後面都照這個用）:**

```ts
// core/protocol.ts
export const PROTOCOL = 1
export type Shared = Player & { repeat: Repeat; heart: Heart | null; theme: ThemeId }
export type Wish =
  | { kind: 'play'; queue: Song[]; index: number } | { kind: 'skip'; step: 1 | -1 }
  | { kind: 'toggle-pause' } | { kind: 'seek'; seconds: number }
  | { kind: 'change-repeat' } | { kind: 'change-theme' } | { kind: 'toggle-like' }
  | { kind: 'account-changed' } | { kind: 'stop' }
export type ToServer = { kind: 'hello'; protocol: number; isWindow: boolean; tmux?: string } | { kind: 'wish'; id: number; wish: Wish }
export type FromServer =
  | { kind: 'news'; news: Partial<Shared> }            // 第一則有全部欄位，之後只有變動的
  | { kind: 'done'; id: number; error?: string }       // 在它造成的 news 之後才送
  | { kind: 'toast'; text: string } | { kind: 'account-changed' } | { kind: 'too-old' }
export const lineOf: (message: ToServer | FromServer) => string
export const createLineReader: <T>() => (text: string) => T[]

// core/playing.ts
export type Remembered = { player: Player; repeat: Repeat; theme: ThemeId; isPlaying: boolean }
export const createPlaying: (host: PlayingHost, remembered: Remembered) => {
  admit: (caller: { say: (text: string) => void; hangUp: () => void }) => { hear: (text: string) => void; gone: () => void }
  quit: () => Promise<void>   // 停 VLC、記住位置、呼叫 host.onQuit
}
```

- [ ] 測試：兩個畫面看到同樣的歌、進度、循環、主題；晚開的也一樣；一個 VLC；兩個同時按下一首跳兩首；`stop` 後再按 `k` 從原處繼續；喜歡和登入狀態傳到每個畫面，「喜歡了」的通知只給按的那個；畫面全關後會換到下一首；放歌時不結束，暫停或放完後 60 秒結束，期間有畫面進來就不結束；協定較新的畫面讓 server 存好 `isPlaying: true` 後結束，較舊的收到 `too-old`；五百首中文歌名逐字元送達也讀得對。
- [ ] 實作，`npm test` 通過，commit。

`player.ts` 改讀同步的 `now()`，否則同一瞬間的兩次「下一首」會都從同一首算起。暫停要先改狀態再通知 VLC，理由相同。

### Task 2: Node 外殼（`server/`）

**Files:** Create `server/place.ts`（路徑）、`server/claim.ts`（搶 socket）、`server/memory-file.ts`、`server/status-lines.ts`、`server/main.ts`、`server/connect.ts`、`server/start.ts`、`server/relay.ts`；Modify `cli/tsconfig.json`、`cli/index.ts`；Test `test/server.test.js`

**Interfaces:**

```ts
// server/connect.ts
export const openLine: (options?: { canStart?: boolean }) => Promise<RunningProgram>  // 連不上又不能啟動時丟出 NobodyPlaying
export const ask: (wish: Wish, options?: { canStart?: boolean }) => Promise<string[]>  // 給不開畫面的指令用，回傳 toast
```

- `server/start.ts`：確保 server 在跑，印出連線要用的 argv（JSON）。macOS 是 `["nc","-U",socket]`，其他系統是 `[node, relay, socket]`。
- `streetvoice-cli pause`、`next`、`prev` 沒有 server 時會啟動一個，從上次的地方繼續。`stop` 不會啟動。
- [ ] 測試（真的程序、`test/silent-vlc`）：十個畫面同時啟動只有一個 server；當機留下的 socket；`state.json` 壞掉；重開後是暫停、同一首、同一秒；socket 檔被刪掉時 server 自己結束；資料夾權限。
- [ ] 實作，`npm test` 通過，commit。

### Task 3: 終端機接上 server

**Files:** Create `core/follow.ts`；Modify `core/app.ts`、`core/host.ts`、`cli/ui.tsx`、`cli/keys.ts`、`cli/state.ts`、`cli/screen.tsx`、`cli/tmux.ts`；Delete `cli/settings.ts`、`test/settings.test.js`；Test `test/follow.test.js`

**Interfaces:** `followPlayer(host, { onSongChange, onAccountChange }) → { join, redraw, tell(wish) }`；`Host` 拿掉 `open` 和 `shared`，多 `openLine: () => Promise<RunningProgram>`。

- [ ] 測試：`tell` 在畫面更新之後才完成；連線斷掉後自己連回來，連續太快斷掉就停下來說明；`too-old` 顯示要更新；`q` 和 Ctrl+C 後音樂繼續。
- [ ] 實作，`npm test` 通過，commit。

### Task 4: tmux plugin

**Files:** Modify `tmux/pane.sh`、`test/tmux.test.js`

- `prefix + S` 在同一個視窗是關掉，在別的視窗是搬過來。播放器是 session 唯一的 pane 時，先留一個 shell 再關，免得整個 tmux 跟著關掉。
- `P`、`N` 執行 `@streetvoice-command` 加上 `pause`、`next`，有訊息就用 `display-message` 顯示。
- [ ] 改測試、實作、`npm test` 通過，commit。

### Task 5: Claude Code

**Files:** Modify `hooks/host.ts`、`hooks/register.tsx`、`hooks/register.test.tsx`；Delete `core/shared-player.ts`、`test/shared-player.test.js`

- `/sv stop`。沒有 Node.js 或版本太舊時說明要裝什麼。`/clear` 之後補回畫面。
- [ ] 改測試、實作、`npm run test:mod` 通過，commit。

### Task 6: 文件和整體驗證

- [ ] README：怎麼停音樂、新指令、按鍵、Node.js 需求、可以一起裝。規格裡跟實作不同的地方一起改。
- [ ] 手動：兩個終端機、一個 tmux pane、兩個真的 Claude Code，互相控制，逐一關掉，量閒置的 CPU。
- [ ] 最多兩輪 code review，PR #8 改成完整說明。
