import { render } from 'ink'
import { useSyncExternalStore } from 'react'

import { createApp } from '../core/app.ts'
import { createCell } from '../core/cell.ts'
import { SEEK_SECONDS, TABS } from '../core/labels.ts'
import { isRunning, messageOf } from '../core/player.ts'
import { openLine, TMUX_SOCKET } from '../server/connect.ts'
import { repaint } from './animated.tsx'
import type { Commands } from './keys.ts'
import { closePrograms, nodeAbilities } from './node-host.ts'
import { PlayerScreen } from './screen.tsx'
import { createState } from './state.ts'
import type { Cells } from './state.ts'
import { isPaneVisible } from './tmux.ts'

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

export const startUi = async (keyword: string) => {
  const changes = createChanges()
  const state = createState(changes.tell)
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
    ...nodeAbilities,
    state,
    tmux: TMUX_SOCKET,
    openLine,
    toast,
    log: () => {},
    showNowPlaying: () => {},
    onPageLoaded: ({ tab, page }) => {
      if (tab === 'search' && page.kind === 'message') void cells.draft.update(() => '')
    },
  })

  const quit = () => {
    screen.unmount()
    if (isRunning(cells.player.now())) console.log('音樂還在放。要停的話，執行 streetvoice-cli stop')
    process.exit(0)
  }

  const lookForPane = async () => {
    if (isPaneVisible === null) return
    const isVisible = await isPaneVisible()
    if (isVisible !== cells.isVisible.now()) await cells.isVisible.update(() => isVisible)
  }

  const commands: Commands = {
    attempt,
    quit,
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
    changeTheme: () => attempt(app.changeTheme),
    search: wanted => attempt(() => app.search(wanted)),
    goBack: () => attempt(app.goBack),
  }

  const Player = () => {
    useSyncExternalStore(changes.subscribe, changes.count)
    return <PlayerScreen app={app} cells={cells} commands={commands} />
  }

  await app.join()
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
  process.once('exit', closePrograms)
  if (isPaneVisible !== null) {
    const look = () => void lookForPane().catch(() => {})
    process.stdout.on('resize', look)
    setInterval(() => cells.player.now().status === 'playing' && look(), LOOK_FOR_PANE_EVERY_MS)
  }

  attempt(() => (keyword === '' ? app.openTab('mine') : app.search(keyword)))
}
