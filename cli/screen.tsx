import { Box, Text, useBoxMetrics, useCursor, useWindowSize } from 'ink'
import type { DOMElement } from 'ink'
import { useRef, useState } from 'react'

import type { App } from '../core/app.ts'
import { spectrum, sunset, vinyl } from '../core/art/animations.ts'
import { fit, widthOf } from '../core/fit.ts'
import { isLikedSong } from '../core/labels.ts'
import { currentSong } from '../core/player.ts'
import { CHART_STYLES } from '../core/streetvoice.ts'
import { THEME_NAME } from '../core/themes/choice.ts'
import type { Frame, Palette, Theme } from '../core/themes/contract.ts'
import { controlsFor, tabsFor } from '../core/themes/frame.ts'
import { THEMES } from '../core/themes/index.ts'
import type { Page } from '../core/types.ts'
import { Animated } from './animated.tsx'
import { UI } from './elements.tsx'
import { useKeys } from './keys.ts'
import type { Commands } from './keys.ts'
import { firstCursor, moveCursor, rowsInView, rowsOf } from './rows.ts'
import type { Cursor, Row, Window } from './rows.ts'
import type { Cells } from './state.ts'

const MAX_COLUMNS = 80
const FOCUS_BAR = '▌'
const COLUMNS_BESIDE_LIST = 2
const MIN_LIST_ROWS = 5
const SEARCH_LABEL = ' 找歌：'
const NO_ART = { sunset: null, spectrum: null, vinyl: null }

const pressedWithKeys = () => {}

type RowProps = { row: Row; look: Theme; frame: Frame; isFocused: boolean; height: number }

const RowBody = ({ row, look, frame, isFocused }: RowProps) => {
  const { palette } = look
  switch (row.kind) {
    case 'blank':
      return <Text> </Text>
    case 'text':
      return <Text color={row.isDim ? palette.dim : palette.text}>{` ${row.text}`}</Text>
    case 'heading':
      return look.heading(frame, row.title)
    case 'button':
      return <Text color={palette.background} backgroundColor={palette.accent} bold>{` ${row.label} `}</Text>
    case 'entry':
      return look.entry(frame, { ...row, key: 'entry', isFocused, onPress: pressedWithKeys })
    case 'song':
      return look.song(frame, { ...row, key: 'song', isFocused, onPress: pressedWithKeys })
  }
}

const ListRow = (props: RowProps) => {
  const { look, isFocused, height } = props
  const bar = Array<string>(height).fill(isFocused ? FOCUS_BAR : ' ').join('\n')
  return (
    <Box flexShrink={0}>
      <Text color={look.palette.focus[0] ?? look.palette.accent}>{bar}</Text>
      <RowBody {...props} />
    </Box>
  )
}

const ChartStyles = ({ chosen, palette }: { chosen: string; palette: Palette }) => (
  <Box gap={1} paddingLeft={1} flexWrap="wrap">
    {CHART_STYLES.map(({ id, label }) => (
      <Text key={id} color={id === chosen ? palette.accent : palette.dim} bold={id === chosen}>
        {label}
      </Text>
    ))}
  </Box>
)

const endThatFits = (text: string, cells: number) => {
  const characters = [...text]
  while (widthOf(characters.join('')) > cells) characters.shift()
  return characters.join('')
}

type SearchBoxProps = { draft: string | null; keyword: string; left: number; columns: number; palette: Palette }

const SearchBox = ({ draft, keyword, left, columns, palette }: SearchBoxProps) => {
  const box = useRef<DOMElement>(null)
  const { top } = useBoxMetrics(box)
  const { setCursorPosition } = useCursor()
  const shown = endThatFits(draft ?? keyword, columns - widthOf(SEARCH_LABEL) - 1)

  // Input methods draw the characters being composed at the terminal's own cursor.
  setCursorPosition(draft === null ? undefined : { x: left + widthOf(SEARCH_LABEL + shown), y: top })
  return (
    <Box ref={box}>
      <Text color={palette.dim}>{SEARCH_LABEL}</Text>
      <Text color={palette.text}>{shown}</Text>
    </Box>
  )
}

const PageTitle = ({ page, frame, palette }: { page: Page; frame: Frame; palette: Palette }) => {
  if (page.kind !== 'songs' && page.kind !== 'lyrics') return null
  const isInsidePlaylist = page.kind === 'songs' && page.parent !== null
  return (
    <Box marginTop={1} paddingLeft={1}>
      {isInsidePlaylist && <Text color={palette.dim}>{'b: 返回  '}</Text>}
      <Text color={palette.accent} bold wrap="truncate-end">
        {fit(page.title, frame.columns - (isInsidePlaylist ? 10 : 1))}
      </Text>
    </Box>
  )
}

type Props = { app: App; cells: Cells; commands: Commands; isSidePane: boolean }

export const PlayerScreen = ({ app, cells, commands, isSidePane }: Props) => {
  const terminal = useWindowSize()
  const columns = Math.min(terminal.columns, MAX_COLUMNS)
  const left = Math.floor((terminal.columns - columns) / 2)

  const { tab, style, keyword, page } = cells.screen.now()
  const { status, reason, elapsed, length } = cells.player.now()
  const song = currentSong(cells.player.now())
  const themeId = cells.theme.now()
  const look = THEMES[themeId]
  const { palette } = look
  const notice = cells.notice.now()

  const listColumns = columns - COLUMNS_BESIDE_LIST
  const rows = rowsOf(page, tab, song, app, listColumns - 1)
  const list = useRef<DOMElement>(null)
  const { height } = useBoxMetrics(list)
  const heightOf = (row: Row) => (row.kind === 'entry' ? look.entryRows : 1)
  const window: Window = { height, heightOf }
  const [held, setHeld] = useState<{ page: Page; cursor: Cursor }>({ page, cursor: firstCursor(rows) })
  const cursorIn = (now: typeof held) => (now.page === page ? now.cursor : firstCursor(rows))
  const cursor = moveCursor(rows, cursorIn(held), 0, window)
  const shownRows = rowsInView(rows, cursor.top, window)

  useKeys(commands, {
    draft: cells.draft,
    isSearching: () => cells.screen.now().tab === 'search',
    rowsPerPage: Math.max(1, shownRows.length),
    move: step => setHeld(now => ({ page, cursor: moveCursor(rows, cursorIn(now), step, window) })),
    open: async () => {
      const row = rows[cursor.selected]
      if (row !== undefined && 'open' in row) await row.open()
    },
  })

  const hasRoomForArt = columns >= look.columnsWithArt && terminal.rows - look.rowsWithArt >= MIN_LIST_ROWS
  const motion = { isMoving: status === 'playing' && cells.isVisible.now(), seed: song?.id ?? 0, columns }
  const frame: Frame = {
    ui: UI[themeId],
    columns,
    listColumns,
    art: hasRoomForArt
      ? {
          sunset: <Animated animation={sunset} {...motion} />,
          spectrum: <Animated animation={spectrum} {...motion} />,
          vinyl: <Animated animation={vinyl} {...motion} />,
        }
      : NO_ART,
    nowPlaying: { song, isLiked: isLikedSong(cells.heart.now(), song), status, reason, elapsed, length },
    controls: controlsFor(app, {
      song,
      status,
      isLiked: isLikedSong(cells.heart.now(), song),
      repeat: cells.repeat.now(),
    }),
    tabs: tabsFor(app, tab),
    help: `←→ 快轉  / 搜尋  Tab 曲風  q ${isSidePane ? '收起' : '離開'}  t 主題：${THEME_NAME[themeId]}`,
  }

  return (
    <Box width={terminal.columns} height={terminal.rows} paddingLeft={left} backgroundColor={palette.background}>
      <Box flexDirection="column" width={columns} overflow="hidden">
        {look.top(frame)}
        {look.tabs(frame)}
        {tab === 'chart' && <ChartStyles chosen={style} palette={palette} />}
        {tab === 'search' && (
          <SearchBox draft={cells.draft.now()} keyword={keyword} left={left} columns={columns} palette={palette} />
        )}
        <PageTitle page={page} frame={frame} palette={palette} />
        <Box
          ref={list}
          flexDirection="column"
          flexGrow={1}
          flexShrink={1}
          flexBasis={0}
          overflow="hidden"
          marginTop={page.kind === 'songs' || page.kind === 'lyrics' ? 0 : 1}
        >
          {shownRows.map((row, index) => (
            <ListRow
              key={cursor.top + index}
              row={row}
              look={look}
              frame={frame}
              height={heightOf(row)}
              isFocused={'open' in row && cursor.top + index === cursor.selected}
            />
          ))}
        </Box>
        {notice !== '' && <Text color={palette.accent}>{` ${fit(notice, columns - 1)}`}</Text>}
        {look.bottom(frame)}
      </Box>
    </Box>
  )
}
