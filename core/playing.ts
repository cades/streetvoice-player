import { createCell } from './cell.ts'
import type { PlayingHost, Remembered } from './host.ts'
import { nowPlayingText } from './labels.ts'
import { createPlayer, currentSong, IDLE, isOver, isRunning, messageOf } from './player.ts'
import { createLineReader, lineOf, PROTOCOL } from './protocol.ts'
import type { FromServer, Shared, ToServer, Wish } from './protocol.ts'
import { createRequests } from './requests.ts'
import { createStreetVoice } from './streetvoice.ts'
import { DEFAULT_THEME, nextTheme } from './themes/choice.ts'
import type { Heart, Repeat } from './types.ts'

const REST_AFTER_MS = 60_000

const NEXT_REPEAT: Record<Repeat, Repeat> = { off: 'all', all: 'one', one: 'off' }

export const FIRST_TIME: Remembered = { player: IDLE, repeat: 'off', theme: DEFAULT_THEME, isPlaying: false }

/** Whoever has said hello: a window, or a command that leaves after one wish. */
type Caller = { tell: (message: FromServer) => void; isWindow: boolean }

/** The one player behind all windows. It talks with them in lines of text and knows nothing of sockets. */
export const createPlaying = (host: PlayingHost, remembered: Remembered) => {
  const callers = new Set<Caller>()
  const requests = createRequests(host)
  const streetVoice = createStreetVoice(requests.send)
  let resting: { cancel: () => void } | null = null
  let isQuitting = false
  let isSavingLike = false
  let toldNowPlaying: string | undefined

  const logToDebug = (error: unknown) => host.log(messageOf(error))

  const tellAll = (message: FromServer) => {
    for (const { tell } of callers) tell(message)
  }

  const spread = () => {
    const now = everything()
    const changed = Object.entries(now).filter(([key, value]) => value !== told[key as keyof Shared])
    told = now
    if (changed.length === 0 || isQuitting) return
    tellAll({ kind: 'news', news: Object.fromEntries(changed) })
    if (changed.some(([key]) => key !== 'elapsed' && key !== 'heart')) host.remember(memory())
    showNowPlaying()
    restWhenUnused()
  }

  const player = createCell(remembered.player, spread)
  const repeat = createCell(remembered.repeat, spread)
  const theme = createCell(remembered.theme, spread)
  const heart = createCell<Heart | null>(null, spread)

  const everything = (): Shared => ({ ...player.now(), repeat: repeat.now(), heart: heart.now(), theme: theme.now() })
  let told = everything()

  const memory = (isPlaying = false): Remembered => ({
    player: isRunning(player.now()) ? { ...player.now(), status: 'paused' } : player.now(),
    repeat: repeat.now(),
    theme: theme.now(),
    isPlaying,
  })

  const showNowPlaying = () => {
    const song = currentSong(player.now())
    const text = song === undefined || isOver(player.now()) ? undefined : nowPlayingText(song)
    if (text !== toldNowPlaying) host.showNowPlaying(text)
    toldNowPlaying = text
  }

  const hasWindows = () => [...callers].some(({ isWindow }) => isWindow)

  const restWhenUnused = () => {
    if (isRunning(player.now()) || hasWindows()) {
      resting?.cancel()
      resting = null
    } else {
      resting ??= host.every(REST_AFTER_MS, () => void quit().catch(logToDebug))
    }
  }

  const quit = async ({ isMakingRoom = false } = {}) => {
    if (isQuitting) return
    isQuitting = true
    resting?.cancel()
    host.remember(memory(isMakingRoom && isRunning(player.now())))
    await vlcPlayer.quit().catch(logToDebug)
    host.onQuit()
  }

  const refreshHeart = async () => {
    const song = currentSong(player.now())
    if (song === undefined || !(await requests.isSignedIn())) {
      await heart.update(() => null)
      return
    }
    await showHeart(song.id, await streetVoice.isLiked(song.id))
  }

  const showHeart = async (songId: number, isLiked: boolean) => {
    if (currentSong(player.now())?.id === songId) await heart.update(() => ({ songId, isLiked }))
  }

  const vlcPlayer = createPlayer(host, {
    player,
    repeat,
    streamUrl: streetVoice.streamUrl,
    onSongChange: () => void refreshHeart().catch(logToDebug),
    toast: text => tellAll({ kind: 'toast', text }),
  })

  const toggleLike = async (toast: (text: string) => void) => {
    const song = currentSong(player.now())
    if (song === undefined || isSavingLike) return
    if (!(await requests.isSignedIn())) {
      toast('先登入街聲，才能按喜歡')
      return
    }
    isSavingLike = true
    try {
      const known = heart.now()
      const wasLiked = known?.songId === song.id ? known.isLiked : await streetVoice.isLiked(song.id)
      await streetVoice.setLiked(song.id, !wasLiked)
      await showHeart(song.id, !wasLiked)
      toast(wasLiked ? `♡ 取消喜歡「${song.title}」` : `♥ 喜歡「${song.title}」`)
    } catch (error) {
      requests.forget()
      toast(`沒存成功：${messageOf(error)}`)
    } finally {
      isSavingLike = false
    }
  }

  const stop = async () => {
    await vlcPlayer.quit()
    if (isRunning(player.now())) await player.update(now => ({ ...now, status: 'paused' }))
  }

  const carryOut = async (wish: Wish, caller: Caller) => {
    switch (wish.kind) {
      case 'play':
        return vlcPlayer.playFrom(wish.queue, wish.index)
      case 'skip':
        return vlcPlayer.skip(wish.step)
      case 'toggle-pause':
        return vlcPlayer.togglePause()
      case 'seek':
        return vlcPlayer.seekBy(wish.seconds)
      case 'change-repeat':
        return repeat.update(now => NEXT_REPEAT[now])
      case 'change-theme':
        return theme.update(nextTheme)
      case 'toggle-like':
        return toggleLike(text => caller.tell({ kind: 'toast', text }))
      case 'account-changed':
        requests.forget()
        for (const other of callers) if (other !== caller) other.tell({ kind: 'account-changed' })
        return refreshHeart()
      case 'stop':
        return stop()
    }
  }

  const greet = ({ protocol, isWindow, tmux }: ToServer & { kind: 'hello' }, tell: Caller['tell']) => {
    if (protocol > PROTOCOL) void quit({ isMakingRoom: true }).catch(logToDebug)
    if (protocol < PROTOCOL) tell({ kind: 'too-old' })
    if (protocol !== PROTOCOL || isQuitting) return null
    const caller = { tell, isWindow }
    callers.add(caller)
    tell({ kind: 'news', news: everything() })
    if (tmux !== undefined) host.followTmux(tmux)
    restWhenUnused()
    return caller
  }

  void refreshHeart().catch(logToDebug)
  if (remembered.isPlaying) void vlcPlayer.togglePause().catch(logToDebug)
  showNowPlaying()
  restWhenUnused()

  return {
    quit,

    admit: (say: (text: string) => void) => {
      const read = createLineReader<ToServer>()
      const tell: Caller['tell'] = message => say(lineOf(message))
      let caller: Caller | null = null

      const hear = async (message: ToServer) => {
        if (message.kind === 'hello') caller = greet(message, tell)
        else if (caller !== null) {
          const { id, wish } = message
          await carryOut(wish, caller).catch(error => tell({ kind: 'toast', text: messageOf(error) }))
          tell({ kind: 'done', id })
          if (wish.kind === 'stop' && !hasWindows()) await quit()
        }
      }

      return {
        hear: (text: string) => {
          try {
            for (const message of read(text)) void hear(message).catch(logToDebug)
          } catch (error) {
            logToDebug(error)
          }
        },
        gone: () => {
          if (caller !== null) callers.delete(caller)
          restWhenUnused()
        },
      }
    },
  }
}
