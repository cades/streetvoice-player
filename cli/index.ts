#!/usr/bin/env node
import { createAccount } from '../core/account.ts'
import { nowPlayingText } from '../core/labels.ts'
import { currentSong, isRunning, messageOf } from '../core/player.ts'
import type { Shared, Wish } from '../core/protocol.ts'
import { ask, NobodyPlaying } from '../server/connect.ts'
import { installMenuBar } from './menubar.ts'
import { nodeAbilities } from './node-host.ts'

const USAGE = `在終端機聽 StreetVoice 街聲

  streetvoice-cli              打開播放器
  streetvoice-cli 茄子蛋       打開播放器，直接搜尋
  streetvoice-cli pause        暫停，或從剛才的地方繼續
  streetvoice-cli next         下一首
  streetvoice-cli prev         上一首
  streetvoice-cli stop         停掉音樂
  streetvoice-cli menubar      裝上（或更新）macOS 選單列 app
  streetvoice-cli logout       登出，刪掉鑰匙圈裡的登入憑證

關掉播放器的畫面，音樂會繼續放。`

const WISHES = new Map<string, Wish>([
  ['pause', { kind: 'toggle-pause' }],
  ['next', { kind: 'skip', step: 1 }],
  ['prev', { kind: 'skip', step: -1 }],
  ['stop', { kind: 'stop' }],
])

const signOut = async () => {
  const account = createAccount(nodeAbilities)
  await account.signOut()
  if ((await account.cookie()) !== null) throw new Error('登入憑證刪不掉，請到「鑰匙圈存取」刪除 streetvoice-mod')
  await ask({ kind: 'account-changed' }, { canStart: false }).catch(error => {
    if (!(error instanceof NobodyPlaying)) throw error
  })
}

const summary = (shared: Shared) => {
  const song = currentSong(shared)
  if (song === undefined) return '還沒放過歌，先打開播放器挑一首'
  if (shared.status === 'failed') return shared.reason
  if (shared.status === 'ended') return '播完了'
  return `${isRunning(shared) ? '播放' : '暫停'}：${nowPlayingText(song)}`
}

const carryOut = async (wish: Wish) => {
  const isStop = wish.kind === 'stop'
  const { shared, toasts } = await ask(wish, { canStart: !isStop })
  return [...toasts, isStop ? '音樂停了' : summary(shared)].join('\n')
}

const main = async (wanted: string) => {
  const wish = WISHES.get(wanted)
  if (wish !== undefined) console.log(await carryOut(wish))
  else if (wanted === '--help' || wanted === '-h') console.log(USAGE)
  else if (wanted === 'menubar') console.log(await installMenuBar())
  else if (wanted === 'logout') {
    await signOut()
    console.log('已登出街聲')
  } else {
    // React picks its slow, warning development build unless this is set before it loads.
    process.env.NODE_ENV = 'production'
    const { startUi } = await import('./ui.tsx')
    await startUi(wanted)
  }
}

await main(process.argv.slice(2).join(' ').trim()).catch(error => {
  console.error(messageOf(error))
  process.exitCode = 1
})
