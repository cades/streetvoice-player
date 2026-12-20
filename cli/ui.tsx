import { render } from 'ink'
import { useSyncExternalStore } from 'react'

import { createApp } from '../core/app.ts'
import { SEEK_SECONDS, TABS } from '../core/labels.ts'
import { messageOf } from '../core/player.ts'
import { NOBODY_PLAYING } from '../core/shared-player.ts'
import { nextTheme } from '../core/themes/choice.ts'
import { repaint } from './animated.tsx'
import type { Commands } from './keys.ts'
import type { Abilities } from './node-host.ts'
import { PlayerScreen } from './screen.tsx'
import { readTheme, saveTheme } from './settings.ts'
import { createCell, createState } from './state.ts'
import type { Cells } from './state.ts'
import { tmux } from './tmux.ts'

const NOTICE_MS = 4000
const LOOK_FOR_PANE_EVERY_MS = 2000
const SIZE_SETTLED_MS = 100

const createChanges = () => {
  const listeners = new Set<() => void>()
  let count = 0
  return {
    tell: () => {
      count += 1
      for (const listener of listeners) listener()
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    count: () => count,
  }
}

export const startUi = (abilities: Abilities, keyword: string) => {
  const changes = createChanges()
  const theme = readTheme()
  const state = createState(changes.tell, theme)
  const cells: Cells = {
    ...state,
    notice: createCell('', changes.tell),
    draft: createCell<string | null>(null, changes.tell),
    isVisible: createCell(true, changes.tell),
  }
  let noticeTimer: NodeJS.Timeout | undefined

  const toast = (text: string) => {
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => void cells.notice.update(() => ''), NOTICE_MS)
    void cells.notice.update(() => text)
  }

  const attempt = (task: () => Promise<unknown>) => void task().catch(error => toast(messageOf(error)))

  const app = createApp({
    ...abilities,
    state,
    shared: createCell({ ...NOBODY_PLAYING, theme }, () => {}),
    toast,
    log: () => {},
    showNowPlaying: text => void tmux?.announceSong(text).catch(() => {}),
    onPageLoaded: ({ tab, page }) => {
      if (tab === 'search' && page.kind === 'message') void cells.draft.update(() => '')
    },
  })

  const quit = () => {
    screen.unmount()
    process.exit(0)
  }

  const lookForPane = async () => {
    if (tmux === null) return
    const isVisible = await tmux.isVisible()
    if (isVisible !== cells.isVisible.now()) await cells.isVisible.update(() => isVisible)
  }

  const commands: Commands = {
    attempt,
    quit,
    leave: () => {
      if (tmux === null || tmux.hide === null) quit()
      else attempt(tmux.hide)
    },
    openTabAt: index => {
      const tab = TABS[index]
      if (tab !== undefined) attempt(() => app.openTab(tab.id))
    },
    skip: step => attempt(() => app.music.skip(step)),
    togglePause: () => attempt(() => app.music.togglePause()),
    seek: direction => attempt(() => app.music.seekBy(direction * SEEK_SECONDS)),
    toggleLike: () => attempt(app.toggleLike),
    changeRepeat: () => attempt(app.changeRepeat),
    changeStyle: step => attempt(() => app.changeStyle(step)),
    changeTheme: () =>
      attempt(async () => {
        await app.changeTheme(nextTheme)
        saveTheme(cells.theme.now())
      }),
    search: wanted => attempt(() => app.search(wanted)),
    goBack: () => attempt(app.goBack),
  }

  const Player = () => {
    useSyncExternalStore(changes.subscribe, changes.count)
    return <PlayerScreen app={app} cells={cells} commands={commands} isSidePane={tmux !== null && tmux.hide !== null} />
  }

  const screen = render(<Player />, { alternateScreen: true, incrementalRendering: true, exitOnCtrlC: false, onRender: repaint })

  // Sizes that change faster than Ink draws leave its lines on the wrong rows, and it never corrects them.
  let settling: NodeJS.Timeout | undefined
  process.stdout.on('resize', () => {
    clearTimeout(settling)
    settling = setTimeout(() => {
      screen.clear()
      screen.rerender(<Player />)
    }, SIZE_SETTLED_MS)
  })

  process.once('SIGHUP', quit)
  process.once('exit', () => tmux?.forgetSong())
  if (tmux !== null) {
    const look = () => void lookForPane().catch(() => {})
    process.stdout.on('resize', look)
    setInterval(() => cells.player.now().status === 'playing' && look(), LOOK_FOR_PANE_EVERY_MS)
  }

  attempt(() => (keyword === '' ? app.openTab('mine') : app.search(keyword)))
}
