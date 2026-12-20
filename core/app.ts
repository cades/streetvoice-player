import { followPlayer } from './follow.ts'
import type { Host } from './host.ts'
import { remember } from './memory.ts'
import { messageOf } from './player.ts'
import type { Wish } from './protocol.ts'
import { createRequests } from './requests.ts'
import { CHART_STYLES, createStreetVoice, StreetVoiceError } from './streetvoice.ts'
import type { Page, Playlist, Screen, Song, Tab } from './types.ts'

export const FIRST_SCREEN: Screen = { tab: 'mine', style: 'all', keyword: '', page: { kind: 'loading' } }

/** One window: what it shows of StreetVoice is its own, and the music is the player server's. */
export const createApp = (host: Host) => {
  const screen = remember(host.state.screen)
  const requests = createRequests(host)
  const streetVoice = createStreetVoice(requests.send)
  const logToDebug = (error: unknown) => host.log(messageOf(error))

  const player = followPlayer(host, {
    onSongChange: () => void followLyrics().catch(logToDebug),
    onAccountChange: () => {
      requests.forget()
      void followAccount().catch(logToDebug)
    },
  })
  const tell = (wish: Wish) => player.tell(wish).catch(error => host.toast(messageOf(error)))

  let latestPage = 0
  let isSigningIn = false

  const show = async (change: Partial<Screen>, load: () => Promise<Page>) => {
    latestPage += 1
    const request = latestPage
    await screen.update(now => ({ ...now, ...change, page: { kind: 'loading' } }))
    const page = await load().catch((error): Page => ({ kind: 'message', text: messageOf(error) }))
    if (request !== latestPage) return
    await screen.update(now => ({ ...now, page }))
    await host.onPageLoaded(await screen.read())
  }

  const songs = async (title: string, found: Promise<Song[]>, parent: Tab | null = null): Promise<Page> => ({
    kind: 'songs',
    title,
    songs: await found,
    parent,
  })

  const loadMine = async (): Promise<Page> => {
    if (isSigningIn) return { kind: 'signing-in' }
    if (!(await requests.isSignedIn())) return { kind: 'signed-out', text: '登入後才看得到你收藏的歌單。' }
    try {
      return { kind: 'playlists', groups: await streetVoice.myPlaylists(), hasLikes: true }
    } catch (error) {
      const isExpired = error instanceof StreetVoiceError && (error.status === 401 || error.status === 403)
      if (isExpired) return { kind: 'signed-out', text: '登入過期了，再登入一次就好。' }
      throw error
    }
  }

  const loadLyrics = async (): Promise<Page> => {
    const song = player.song()
    if (song === undefined) return { kind: 'message', text: '先放一首歌，這裡就會有歌詞。' }
    return { kind: 'lyrics', title: song.title, text: (await streetVoice.lyrics(song.id)) || '這首沒有附歌詞。' }
  }

  const openChart = (style: string) =>
    show({ tab: 'chart', style }, () => songs('即時排行', streetVoice.chart(style)))

  const search = (keyword: string) =>
    show({ tab: 'search', keyword }, async () =>
      keyword === ''
        ? { kind: 'message', text: '輸入歌名或歌手，按 Enter。' }
        : songs(`「${keyword}」的搜尋結果`, streetVoice.search(keyword)),
    )

  const openTab = async (tab: Tab) => {
    const { style, keyword } = await screen.read()
    if (tab === 'mine') await show({ tab }, loadMine)
    if (tab === 'chart') await openChart(style)
    if (tab === 'search') await search(keyword)
    if (tab === 'playlists') {
      await show({ tab }, async () => ({
        kind: 'playlists',
        groups: await streetVoice.featuredPlaylists(),
        hasLikes: false,
      }))
    }
    if (tab === 'lyrics') await show({ tab }, loadLyrics)
  }

  const followLyrics = async () => {
    if ((await screen.read()).tab === 'lyrics') await openTab('lyrics')
  }

  const followAccount = async () => {
    if ((await screen.read()).tab === 'mine') await openTab('mine')
  }

  const showMine = (page: Page) => {
    latestPage += 1
    return screen.update((now): Screen => ({ ...now, tab: 'mine', page }))
  }

  return {
    join: player.join,
    openTab,

    /** Puts back what the program around the window has dropped. */
    redraw: async () => {
      await screen.redraw()
      await player.redraw()
    },

    music: {
      playFrom: (queue: Song[], index: number) => tell({ kind: 'play', queue, index }),
      skip: (step: 1 | -1) => tell({ kind: 'skip', step }),
      togglePause: () => tell({ kind: 'toggle-pause' }),
      seekBy: (seconds: number) => tell({ kind: 'seek', seconds }),
      stop: () => tell({ kind: 'stop' }),
    },

    toggleLike: () => tell({ kind: 'toggle-like' }),
    changeRepeat: () => tell({ kind: 'change-repeat' }),
    changeTheme: () => tell({ kind: 'change-theme' }),
    openChart,
    search,

    changeStyle: async (step: 1 | -1) => {
      const { tab, style } = await screen.read()
      if (tab !== 'chart') return
      const index = CHART_STYLES.findIndex(({ id }) => id === style)
      const next = CHART_STYLES.at((index + step) % CHART_STYLES.length)
      if (next !== undefined) await openChart(next.id)
    },

    goBack: async () => {
      const { page } = await screen.read()
      if (page.kind === 'songs' && page.parent !== null) await openTab(page.parent)
    },

    openPlaylist: (playlist: Playlist, parent: Tab) =>
      show({}, () => songs(playlist.title, streetVoice.playlistSongs(playlist.id), parent)),

    openLikes: () => show({}, () => songs('喜歡的歌', streetVoice.likedSongs(), 'mine')),

    signIn: async () => {
      if (isSigningIn) return
      isSigningIn = true
      await showMine({ kind: 'signing-in' })
      const { exitCode, stderr } = await host.openSignInWindow().catch(error => ({ exitCode: null, stderr: messageOf(error) }))
      isSigningIn = false
      if (exitCode !== 0) {
        await showMine({ kind: 'signed-out', text: stderr.trim() || '登入沒有完成' })
        return
      }
      requests.forget()
      await tell({ kind: 'account-changed' })
      host.toast('街聲登入好了')
      await openTab('mine')
    },

    signOut: async () => {
      await requests.signOut()
      requests.forget()
      await tell({ kind: 'account-changed' })
      await openTab('mine')
    },
  }
}

export type App = ReturnType<typeof createApp>
