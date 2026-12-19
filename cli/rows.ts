import type { App } from '../core/app.ts'
import { fit, widthOf } from '../core/fit.ts'
import { SIGNING_IN_TEXT } from '../core/labels.ts'
import type { Page, Song, Tab } from '../core/types.ts'

type Open = { open: () => Promise<unknown> }

export type Row =
  | { kind: 'blank' }
  | { kind: 'text'; text: string; isDim: boolean }
  | { kind: 'heading'; title: string }
  | ({ kind: 'button'; label: string } & Open)
  | ({ kind: 'entry'; title: string; detail: string; cover: 'likes' | number } & Open)
  | ({ kind: 'song'; number: number; title: string; artist: string; isCurrent: boolean } & Open)

export type Cursor = { selected: number; top: number }

export const wrap = (text: string, cells: number): string[] =>
  text.split('\n').flatMap(line => {
    const lines: string[] = []
    let rest = line
    while (widthOf(rest) > cells) {
      const whole = fit(rest, cells + 1).slice(0, -1)
      const lastSpace = whole.lastIndexOf(' ')
      const isMidWord = /[\w']$/.test(whole) && /^[\w']/.test(rest.slice(whole.length))
      const end = isMidWord && lastSpace > 0 ? lastSpace : whole.length
      lines.push(rest.slice(0, end).trimEnd())
      rest = rest.slice(end).trimStart()
    }
    return [...lines, rest]
  })

const text = (isDim: boolean) => (line: string): Row => ({ kind: 'text', text: line, isDim })

export const rowsOf = (page: Page, tab: Tab, current: Song | undefined, app: App, cells: number): Row[] => {
  switch (page.kind) {
    case 'loading':
      return [text(true)('載入中…')]
    case 'message':
      return wrap(page.text, cells).map(text(true))
    case 'signing-in':
      return wrap(SIGNING_IN_TEXT, cells).map(text(false))
    case 'signed-out':
      return [
        ...wrap(page.text, cells).map(text(false)),
        { kind: 'blank' },
        { kind: 'button', label: '登入街聲', open: app.signIn },
      ]
    case 'playlists':
      return [
        ...(page.hasLikes
          ? [{ kind: 'entry', title: '喜歡的歌', detail: '你按過喜歡的歌都在這裡', cover: 'likes', open: app.openLikes } as const]
          : []),
        ...page.groups.flatMap(({ title, playlists }, index): Row[] => [
          ...(index > 0 || page.hasLikes ? [{ kind: 'blank' } as const] : []),
          { kind: 'heading', title },
          ...(playlists.length === 0 ? [text(true)('還沒有歌單')] : []),
          ...playlists.map(
            (playlist): Row => ({
              kind: 'entry',
              title: playlist.title,
              detail: `${playlist.songCount} 首・${playlist.owner}`,
              cover: playlist.id,
              open: () => app.openPlaylist(playlist, tab),
            }),
          ),
        ]),
      ]
    case 'songs':
      if (page.songs.length === 0) return [text(true)('沒有歌')]
      return page.songs.map((song, index) => ({
        kind: 'song',
        number: index + 1,
        title: song.title,
        artist: song.artist,
        isCurrent: song.id === current?.id,
        open: () => app.music.playFrom(page.songs, index),
      }))
    case 'lyrics':
      return wrap(page.text, cells).map(text(false))
  }
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high))

const selectableIn = (rows: Row[]) => rows.flatMap((row, index) => ('open' in row ? [index] : []))

/** The list's window: how many lines it has, and how many of them a row takes. */
export type Window = { height: number; heightOf: (row: Row) => number }

/** The first row that can be at the top with `last` still in full view. */
const topShowing = (rows: Row[], last: number, { height, heightOf }: Window) => {
  let top = last
  let used = 0
  for (let index = last; index >= 0; index--) {
    const row = rows[index]
    used += row === undefined ? 0 : heightOf(row)
    if (used > height) break
    top = index
  }
  return Math.max(0, top)
}

export const moveCursor = (rows: Row[], { selected, top }: Cursor, step: number, window: Window): Cursor => {
  const lastTop = topShowing(rows, rows.length - 1, window)
  const selectable = selectableIn(rows)
  if (selectable.length === 0) return { selected, top: clamp(top + step, 0, lastTop) }

  const position = clamp(Math.max(0, selectable.indexOf(selected)) + step, 0, selectable.length - 1)
  const target = selectable[position] ?? 0
  const lowestTop = topShowing(rows, target, window)
  if (position === 0 && lowestTop === 0) return { selected: target, top: 0 }
  return { selected: target, top: clamp(top, lowestTop, Math.min(target, lastTop)) }
}

export const firstCursor = (rows: Row[]): Cursor => ({ selected: selectableIn(rows)[0] ?? 0, top: 0 })

export const rowsInView = (rows: Row[], top: number, { height, heightOf }: Window) => {
  let used = 0
  const end = rows.findIndex((row, index) => index >= top && (used += heightOf(row)) > height)
  return rows.slice(top, end === -1 ? rows.length : end)
}
