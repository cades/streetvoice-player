# 媒體鍵、控制中心、app 圖示：設計

2026-12-21。預定在 3.2.0 一起發布。前一版的設計是 `2026-12-21-menu-bar-app-design.md`（選單列 app，3.1.0），這份文件不推翻它。

## 為什麼要做

使用者的原話：「寫程式時用媒體鍵快速暫停」。人在編輯器或終端機裡，有人來講話或要專心時，按鍵盤上的播放／暫停鍵就停，不用切到 tmux 或點選單列。控制中心的「正在播放」和 AirPods、耳機的按鈕走的是同一條路，所以會一起做到。

圖示：StreetVoice.app 目前在 Finder 和「登入項目」裡是系統的空白圖示。使用者比較過三版草稿，選了黑膠唱片。

## 目標

- StreetVoice 是「你正在聽的東西」時，鍵盤的播放／暫停、下一首、上一首鍵都能控制它。
- 控制中心的「正在播放」會顯示歌名、歌手和進度條，可以播放／暫停、跳上下首、拖進度條。
- AirPods 和耳機線控也能控制（跟上面同一條路，不另外做）。
- StreetVoice.app 在 Finder、登入項目、活動監視器裡顯示黑膠唱片圖示。

## 不做的

- 封面。使用者說「封面先不用」。所以 `Song` 不加欄位，播放器（Node 那邊）不改。
- 在控制中心按「喜歡」或切換循環模式。
- 選單列 app 沒在跑的時候，媒體鍵也能用。app 是登入項目，平常一直在背景，只有使用者從選單按「結束選單列 app」才會停。
- 攔截鍵盤事件、要求「輔助使用」權限。
- 改協定版本（`PROTOCOL` 維持 1）。
- 改選單列上的音符圖示和選單內容。

## 失敗的情況（就算功能都能動）

- StreetVoice 沒在放的時候，把 Apple Music 或 YouTube 的媒體鍵搶走。例如播放器重開後停在暫停，使用者根本還沒聽，按播放鍵卻叫起了 StreetVoice。
- 暫停後按第二下沒反應，因為已經把按鍵讓出去了。
- 按鍵時好時壞，或要按兩下才有反應。
- 按了「停止音樂」，控制中心卻還顯示上一首歌。
- 在新版 macOS 上，圖示被系統縮小、塞進灰色方框。
- 平常 build app 變得一定要裝 Xcode。

## 限制

- 沿用 3.1.0 的限制：macOS 13 以上、Apple Silicon 和 Intel 都要能跑、Swift Package 加 AppKit、不用 Xcode 專案、不用第三方套件、ad-hoc 簽章。
- 不改協定。3.2.0 的 app 要能配 3.1.0 的播放器，3.1.0 的 app 也要能配 3.2.0 的播放器（只是沒有媒體鍵）。拖進度條用協定裡已經有的 `seek`（相對秒數）。
- 用 macOS 的公開 API：MediaPlayer framework 的 `MPNowPlayingInfoCenter` 和 `MPRemoteCommandCenter`，macOS 10.12.2 起就有，`playbackState` 是 macOS 才有的屬性。
- 測試規則和 3.1.0 一樣：`MenuBarCore` 的邏輯用 Swift Testing 測；跑 node 測試用 `/tmp` 下短路徑的 `STREETVOICE_HOME`、`test/silent-vlc` 放在 PATH 最前面、加 `LANG=en_US.UTF-8`；不碰 `~/.local/state/streetvoice-cli/`、使用者的 tmux 和主要 checkout。

## 考慮過的做法

**媒體鍵和控制中心**

1. **選單列 app 向 macOS 登記「正在播放」**（採用）。app 已經連著播放器、知道目前的歌和狀態，也是登入項目，所以它來設定 `MPNowPlayingInfoCenter`、接 `MPRemoteCommandCenter` 的指令，再轉成 wish 送給播放器。這是我的決定：使用者看過我說明的行為後說「照這樣做」，做法交給我。
2. 讓播放器自己登記：播放器是 Node 加 vlc，要多寫一個原生小程式，經由 npm 發布，做的事跟選單列 app 重複。唯一多得到的是「選單列 app 關掉時也能用」，但使用者平常不會關它。不採用。
3. 用 event tap 攔截鍵盤事件：要「輔助使用」權限，而且會一直攔走所有 app 的媒體鍵，YouTube、Apple Music 都會失靈，控制中心也看不到歌名。不採用。

另外確認過：播放器用的 vlc 3.0.24 以 `-I rc` 介面執行，不會自己向控制中心登記，所以不會多冒出一個「VLC」來搶。

**圖示格式**

1. **Icon Composer 格式（`.icon`）用 `actool` 編譯**（採用）。會同時產生新格式的 `Assets.car` 和給 macOS 13–15 用的 `AppIcon.icns`。2026-12-21 在這台 Mac（Xcode 27.3）實測過，可以用指令編譯，不用開 Xcode 的圖形介面。
2. 只做 `.icns`：macOS 26 起，形狀不符合系統圓角方形的舊格式圖示，可能被縮小放進灰色方框。使用者的 Mac 是 macOS 27.2。不採用。

## 使用者決定的（2026-12-21）

- 用途：寫程式時用媒體鍵快速暫停。
- 封面先不做。
- 行為照下面「什麼時候宣告、什麼時候讓出」那一節，包括：開始播放才宣告、暫停時繼續拿著按鍵、停止音樂或播放器結束才讓出、播放器重開但還沒播放時不宣告。
- 控制中心顯示歌名、歌手、進度條；可以播放／暫停、跳上下首、拖進度條。
- 圖示用黑膠唱片草稿，設計不變，只調比例和細節。做好後先轉成 PNG 給使用者看，同意了才放進 app。

## 設計

### 什麼時候宣告、什麼時候讓出

macOS 把媒體鍵交給「最後一個說自己正在播放的 app」。app 自己記一個「已宣告」的狀態：

| 發生的事 | 做什麼 |
| --- | --- |
| 播放器狀態變成 `playing` 或 `loading` | 宣告：設定正在播放的資訊，`playbackState = .playing` |
| 已宣告，狀態變成 `paused`、`ended`、`failed` | 繼續拿著：資訊照樣更新，`playbackState = .paused` |
| 沒宣告，狀態是 `paused`（例如播放器剛重開，還停在上次的位置） | 不宣告，什麼都不做 |
| 已宣告，播放器結束、連線斷了（包括「停止音樂」）、收到 `too-old`，或沒有目前這首歌 | 讓出：清掉正在播放的資訊，`playbackState = .stopped`，回到沒宣告 |

「沒有目前這首歌」的判斷跟選單一樣：佇列是空的，或 `index` 超出佇列範圍。狀態是 `idle` 也算（播放器的 `idle` 一定是空佇列）。這是我的決定。

`ended`、`failed` 時繼續拿著，是因為選單上的「繼續」在這兩種狀態會重放目前這首，按鍵應該跟它一樣。

已宣告、暫停中的時候，使用者去放 YouTube，按鍵就照 macOS 的規則交給瀏覽器，app 不用處理。之後使用者從 tmux 或選單按繼續，狀態變回 `playing`，app 再宣告一次，就會拿回按鍵。

播放器重開（當掉或升級）時，連線會斷、app 會讓出；新的播放器停在暫停，app 不會宣告，要等使用者從 tmux 或選單按繼續。這段時間按播放鍵會交給別的 app，這是使用者同意的「重開後還沒播放就不宣告」的結果。

### 控制中心顯示的資訊

- 歌名、歌手：目前這首的 `title`、`artist`。
- 長度：`Shared.length`；還是 0 的話（剛開始載入）用 `Song.seconds`。
- 目前秒數：`Shared.elapsed`。
- 播放速度：`playing`、`loading` 時是 1，其他是 0。macOS 會依速度自己推算進度條，所以不用每秒更新；但換歌、暫停／繼續、跳轉之後要馬上更新，進度條才不會跑錯位置。
- 媒體類型：音訊。

### 按鍵和控制中心的指令

只有在已宣告、而且連著播放器時才處理；否則回報「沒有可播放的東西」或「失敗」，讓 macOS 知道這次按鍵沒被接手。

| 指令 | 送出的 wish |
| --- | --- |
| 播放／暫停切換（鍵盤上的播放鍵） | `toggle-pause` |
| 播放 | 狀態是 `paused`、`ended`、`failed` 時送 `toggle-pause`，其他時候不送 |
| 暫停 | 狀態是 `playing`、`loading` 時送 `toggle-pause`，其他時候不送 |
| 下一首 | `skip`，`step: 1` |
| 上一首 | `skip`，`step: -1` |
| 拖進度條到第 t 秒 | `seek`，`seconds: t - 目前秒數`，只在 `playing`、`paused` 時送 |

其他指令（喜歡、評分、快轉 15 秒、變速等）不開放，控制中心就不會顯示那些按鈕。

**目前秒數怎麼算**：播放器的 `seek` 是從它最後一次回報的 `elapsed` 往前或往後跳，所以拖進度條的位移也用 app 最後收到的 `elapsed` 來算，不加上收到之後經過的時間（加了會讓播放器跳到比拖的位置早最多 1 秒）。連線斷了就把記住的東西全部清掉。

**連續拖兩次進度條**：播放器會把 300 毫秒內收到的多次 `seek` 加總，而且要等合併完、送出新的 `elapsed` 後，app 才知道新位置。所以第二次拖的位移不能用舊的 `elapsed` 算，要從上一次拖到的位置算起。怎麼記這個位置，交給實作者決定。

### 程式放在哪裡

- `MenuBarCore`（可以測試，不 import MediaPlayer）：
  - `Wish` 加 `seek(Double)`，JSON 是 `{"kind":"seek","seconds":…}`。
  - 一個純函式，輸入「目前狀態、之前有沒有宣告」，輸出「現在有沒有宣告、要顯示的資訊」。這就是上面那張宣告／讓出表。
  - 一個純函式，輸入「指令、目前狀態」，輸出要送的 wish（或不送）。
- `StreetVoiceMenuBar`（app 本身）：新增一個小類別，負責把上面算出來的結果寫進 `MPNowPlayingInfoCenter`，並在 `MPRemoteCommandCenter` 註冊指令。`StatusMenu` 收到 `LinkEvent` 時順便交給它。

### 圖示

- 原始檔：`menubar/AppIcon.icon/`（`icon.json` 加 `Assets/` 裡的 SVG 圖層）。背景色 `#1a1410` 放在 `icon.json` 的 fill；唱片本體、溝紋、反光、橘色標籤、金色細圈、中心孔各自是 SVG 圖層，畫在 1024×1024 的畫布上（實測發現用 100 的 viewBox 會被縮得很小）。配色沿用草稿：`#1a1410`、`#0b0806`、`#2e231b`、`#3a2e24`、`#ff7a45`、`#ffd166`。
- 圓角方形的外框、邊距、陰影由系統套用，SVG 裡不要再畫圓角方框。
- 產生：新增 `menubar/make-icon.sh`，用 `xcrun actool` 把 `AppIcon.icon` 編成 `menubar/Resources/Assets.car` 和 `menubar/Resources/AppIcon.icns`。
- 編出來的檔案一起 commit。這樣平常 build（包括 CI）只需要 Swift，只有改圖示時才需要 Xcode，符合「不用 Xcode」的限制。實測 `Assets.car` 約 1.6 MB。
- `menubar/Info.plist` 加 `CFBundleIconFile`（`AppIcon`）和 `CFBundleIconName`（`AppIcon`），這兩個是 `actool` 輸出的 partial plist 指定的。
- `menubar/package.sh` 在簽章前把 `Resources/` 裡的兩個檔案複製到 `Contents/Resources/`。
- 給使用者看的預覽：用系統實際畫圖示的方式（例如 `NSWorkspace.shared.icon(forFile:)` 讀一個包好的 app）轉成 PNG，用 SendUserFile 傳給使用者。他同意後才 commit 進 app。

### 實作順序

這是我的決定：

1. 先做最小版本（只宣告、只接播放／暫停鍵），包成 app 裝到使用者的 Mac，請他按鍵確認。
2. 等使用者確認的期間，同時做不依賴驗證結果的部分：圖示（先給 PNG 預覽）、`MenuBarCore` 的純函式和測試。萬一驗證失敗、要改做法，這兩塊也大多用得上。
3. 驗證通過後，做完控制中心資訊、上下首、拖進度條。

目前不知道 `LSUIElement` 的 app 用 `MPRemoteCommandCenter` 需要在 `Info.plist` 多加什麼；第 1 步就會知道。

### 這個 PR 包含什麼

程式、圖示、測試、README（在選單列 app 那一節補一句媒體鍵和控制中心）。版本號改成 3.2.0、推 tag、`npm publish` 照 3.1.0 的做法另外進行，每個對外的步驟都先問使用者。這是我的決定。

### 相容性

- 協定不變：新 app 配舊播放器、舊 app 配新播放器都能用。`seek` 在 `PROTOCOL = 1` 就有，3.1.0 的播放器已經認得。
- 3.1.0 的 app 不會自動更新。使用者升級 npm 套件後要再跑一次 `streetvoice-cli menubar`，它會結束舊的 app、換成同版號的新 app 再打開。README 的「更新」表格已經寫了這一列。

### 測試

- Swift Testing（`MenuBarCoreTests`）：
  - 宣告／讓出表的每一列。
  - 指令轉 wish 的每一列，包括「播放」「暫停」在不對的狀態不送。
  - 拖進度條的位移，包括連續拖兩次。
  - `Wish.seek` 的 JSON。
- node 測試不受影響，跑過確認都通過。
- CI（`.github/workflows/menubar.yml`）照舊跑 `swift test` 和打包；確認打包出來的 app 裡有 `Assets.car` 和 `AppIcon.icns`。CI 不重新編譯圖示，用的是 commit 進來的檔案。

### 請使用者親眼確認的項目

實作完、開 PR 前，整理成編號清單給使用者，至少包括：

1. 在編輯器裡打字時按播放鍵，StreetVoice 暫停；再按一次，繼續。
2. 下一首、上一首鍵會跳歌。
3. 打開控制中心，看到歌名、歌手和走動的進度條；拖進度條會跳到那個位置。
4. StreetVoice 暫停時去放 YouTube，按播放鍵控制的是 YouTube；從 tmux 繼續 StreetVoice 後，按鍵回到 StreetVoice。
5. 按「停止音樂」後，控制中心不再顯示 StreetVoice。
6. 播放器重開、還沒按播放時，按播放鍵不會叫起 StreetVoice（如果 Apple Music 之前在放，會是 Apple Music 接手）。
7. AirPods 或耳機的按鈕能暫停、繼續。
8. Finder 和「系統設定 › 一般 › 登入項目」裡，StreetVoice.app 顯示黑膠唱片圖示。

macOS 13–15 上的舊格式圖示，手邊沒有機器可以測，接受這個風險。

## 風險和第一步

**最大的風險**：聲音是 vlc 這個另外的程式放出來的，選單列 app 自己沒有出聲。macOS 會不會把媒體鍵交給一個沒出聲的 app，還沒實測過。Chrome 也是一個 process 登記、另一個 process 出聲，所以我認為可以，但不確定 macOS 是用「同一個 app」還是「同一個 process」來判斷。

所以實作的第一步先做最小版本：只宣告、只接播放／暫停鍵，裝到使用者的 Mac 上，請他按鍵確認。如果不行，先停下來討論，不要自己換做法。可能的退路（例如讓 app 自己放一段無聲的音訊，好讓系統認它在出聲）各有代價，要使用者決定。

## 留給實作者的

- 正在播放資訊多久更新一次（只要換歌、狀態改變、跳轉後馬上更新就好）。
- 連續拖進度條時怎麼記上一次的目標位置。
- 讓出時要移除指令的 target，還是保留 target 但回報失敗。
- `icon.json` 裡玻璃質感、陰影的細部設定，以及 SVG 細修的細節。
- 預覽 PNG 怎麼產生。
- Finder 換了 app 後如果還顯示舊圖示（快取），要不要在安裝時多做一步（例如 `touch` app 或請 LaunchServices 重新登記）。

## 實作後的修改（2026-12-21）

- 秒數：原本的做法是「最後收到的 `elapsed` 加上收到後經過的時間」，實作後發現播放器的 `seek` 是以自己最後回報的秒數為準，所以改成跟它一樣（見「目前秒數怎麼算」）。
- 載入中按暫停：原本播放器在 `loading` 時會忽略 `toggle-pause`。使用者要求一起修，所以改了 `core/player.ts`：載入中收到 `toggle-pause` 會取消這次載入、叫 vlc `stop`、狀態變成 `paused`；下次再按，從原本的位置重新載入。終端機和 tmux 也受惠。3.1.0 的播放器還是會忽略，不會出錯。
- `npm test` 會把正在用的選單列 app 關掉：`installMenuBar` 改成可以傳入 `quit`，測試傳一個什麼都不做的版本。
- 沒改的：`StatusMenu` 收到更新時不清掉 `isTooOld`。播放器發現 app 的協定比較舊時，送出 `too-old` 後就不再送更新給這個連線（`core/playing.ts` 的 `greet`），所以 `isTooOld` 只會在斷線時清掉，現在的寫法是對的。
