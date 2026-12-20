import type { Host, Line } from './host.ts'
import { nowPlayingText } from './labels.ts'
import { drawIfNew } from './memory.ts'
import { currentSong, IDLE, isOver, messageOf } from './player.ts'
import { createLineReader, lineOf, PROTOCOL } from './protocol.ts'
import type { FromServer, Shared, Wish } from './protocol.ts'
import { DEFAULT_THEME } from './themes/choice.ts'

const HELLOS = 3
const COME_BACK_AFTER_MS = 1000
const STEADY_MS = 10_000
const MAX_SHORT_VISITS = 3

const NOTHING_HEARD: Shared = { ...IDLE, repeat: 'off', heart: null, theme: DEFAULT_THEME }

const TOO_OLD = '背景的播放器比這個畫面新，更新後重開就能用'
const KEEPS_ENDING = '背景的播放器一直自己關掉'

type Dependencies = { onSongChange: () => void; onAccountChange: () => void }

/** The window's end of the line to the player server: shows what the server tells, and passes on what is pressed. */
export const followPlayer = (host: Host, { onSongChange, onAccountChange }: Dependencies) => {
  const { state } = host
  const waiting = new Map<number, { resolve: () => void; reject: (error: Error) => void }>()
  let shared = NOTHING_HEARD
  let shownNowPlaying: string | undefined
  let joining: Promise<Line> | null = null
  let latestWish = 0
  let shortVisits = 0

  const redraw = async () => {
    const { repeat, heart, theme, ...player } = shared
    await drawIfNew(state.player, player)
    await drawIfNew(state.repeat, repeat)
    await drawIfNew(state.heart, heart)
    await drawIfNew(state.theme, theme)
  }

  const showNews = async (news: Partial<Shared>) => {
    const songBefore = currentSong(shared)
    shared = { ...shared, ...news }
    await redraw()
    const song = currentSong(shared)
    const nowPlaying = song === undefined || isOver(shared) ? undefined : nowPlayingText(song)
    if (nowPlaying !== shownNowPlaying) host.showNowPlaying(nowPlaying)
    shownNowPlaying = nowPlaying
    if (song?.id !== songBefore?.id) onSongChange()
  }

  const hear = async (message: FromServer) => {
    if (message.kind === 'news') await showNews(message.news)
    if (message.kind === 'toast') host.toast(message.text)
    if (message.kind === 'account-changed') onAccountChange()
    if (message.kind === 'done') {
      waiting.get(message.id)?.resolve()
      waiting.delete(message.id)
    }
  }

  const loseLine = (wasShort: boolean) => {
    joining = null
    for (const { reject } of waiting.values()) reject(new Error('背景的播放器剛才斷線了，再按一次'))
    waiting.clear()
    shortVisits = wasShort ? shortVisits + 1 : 0
    if (shortVisits >= MAX_SHORT_VISITS) {
      host.toast(KEEPS_ENDING)
      return
    }
    const timer = host.every(COME_BACK_AFTER_MS, () => {
      timer.cancel()
      void join().catch(error => host.toast(messageOf(error)))
    })
  }

  /** Resolves to whether the server answered; it does not when it makes room for a newer one. */
  const sayHello = (line: Line) =>
    new Promise<boolean>((resolve, reject) => {
      const read = createLineReader<FromServer>()
      let welcomedAt: number | null = null

      const listen = async () => {
        for await (const text of line.output) {
          for (const message of read(text)) {
            if (message.kind === 'too-old') reject(new Error(TOO_OLD))
            await hear(message)
            if (message.kind !== 'news' || welcomedAt !== null) continue
            welcomedAt = Date.now()
            resolve(true)
          }
        }
      }

      void listen()
        .catch(error => host.log(messageOf(error)))
        .finally(() => (welcomedAt === null ? resolve(false) : loseLine(Date.now() - welcomedAt < STEADY_MS)))
      line.send(lineOf({ kind: 'hello', protocol: PROTOCOL, isWindow: true, tmux: host.tmux })).catch(reject)
    })

  const open = async () => {
    for (let hello = 0; hello < HELLOS; hello++) {
      const line = await host.openLine()
      if (await sayHello(line)) return line
    }
    throw new Error(KEEPS_ENDING)
  }

  const join = () =>
    (joining ??= open().catch(error => {
      if (messageOf(error) !== TOO_OLD) joining = null
      throw error
    }))

  return {
    join,
    redraw,
    song: () => currentSong(shared),

    /** Resolves once the window shows what came of it. */
    tell: async (wish: Wish) => {
      const line = await join()
      latestWish += 1
      const id = latestWish
      const done = new Promise<void>((resolve, reject) => waiting.set(id, { resolve, reject }))
      await Promise.all([line.send(lineOf({ kind: 'wish', id, wish })), done])
    },
  }
}
