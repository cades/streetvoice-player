import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { stripVTControlCharacters } from 'node:util'

import { createCell, createState } from '../cli/state.ts'
import { widthOf } from '../core/fit.ts'

process.env.NODE_ENV = 'production'
const { render } = await import('ink')
const { createElement } = await import('react')
// Node.js does not read .tsx files, so these come from the build.
const { PlayerScreen } = await import('../dist/cli/screen.js')
const { repaint } = await import('../dist/cli/animated.js')

const song = id => ({ id, title: `歌${id}`, artist: '樂團', seconds: 200 })
const songs = Array.from({ length: 30 }, (_, index) => song(index + 1))
const songsPage = { kind: 'songs', title: '即時排行', songs, parent: null }
const playlistsPage = {
  kind: 'playlists',
  hasLikes: true,
  groups: [{ title: '收藏的歌單', playlists: [{ id: 7, title: '睡前聽', owner: '小明', songCount: 3 }] }],
}

const COMMANDS = ['openTabAt', 'skip', 'togglePause', 'seek', 'toggleLike', 'changeRepeat', 'changeStyle', 'changeTheme', 'search', 'goBack', 'leave', 'quit']

const open = async (t, { tab = 'chart', page = songsPage, theme = 'synthwave', status = 'idle', draft = null, isVisible = true, columns = 56, rows = 40, isSidePane = false, onRender } = {}) => {
  const frames = []
  const stdout = Object.assign(new EventEmitter(), { columns, rows, isTTY: true, write: text => frames.push(text) })
  const stdin = Object.assign(new EventEmitter(), {
    isTTY: true,
    setEncoding: () => {},
    setRawMode: () => {},
    ref: () => {},
    unref: () => {},
    read: () => pressed.shift() ?? null,
  })
  const pressed = []
  const calls = []
  const played = []
  const app = { music: { playFrom: async (_, index) => played.push(index + 1) }, openLikes: async () => played.push('likes'), openPlaylist: async ({ title }) => played.push(title) }
  const commands = Object.fromEntries(COMMANDS.map(name => [name, (...args) => calls.push([name, ...args])]))
  commands.attempt = task => void task()

  let screen
  const draw = () => createElement(PlayerScreen, { app, cells: { ...cells }, commands, isSidePane })
  const redraw = () => screen?.rerender(draw())
  const cells = {
    ...createState(redraw, theme),
    notice: createCell('', redraw),
    draft: createCell(draft, redraw),
    isVisible: createCell(isVisible, redraw),
  }
  await cells.screen.update(now => ({ ...now, tab, page }))
  if (status !== 'idle') await cells.player.update(now => ({ ...now, queue: songs, index: 0, status, elapsed: 42, length: 200 }))
  screen = render(draw(), { stdout, stdin, debug: true, exitOnCtrlC: false, patchConsole: false, onRender })
  t.after(() => screen.unmount())
  await wait(50)

  return {
    cells,
    calls,
    played,
    frames,
    lines: () => stripVTControlCharacters(frames.at(-1)).split('\n'),
    press: async (...keys) => {
      for (const key of keys) {
        pressed.push(key)
        stdin.emit('readable')
        await wait(30)
      }
    },
  }
}

const UP = '\x1b[A'
const DOWN = '\x1b[B'
const ENTER = '\r'
const BACKSPACE = '\x7f'
const END = '\x1b[F'
const alt = key => `\x1b${key}`

for (const theme of ['synthwave', 'record-shop']) {
  for (const [columns, rows] of [[56, 40], [56, 18], [40, 24], [130, 50]]) {
    test(`${theme} fits ${columns}x${rows} and shows the list, the song and the keys`, async t => {
      const { lines } = await open(t, { theme, status: 'playing', columns, rows })
      assert.equal(lines().length, rows)
      assert.ok(lines().every(line => widthOf(line.trimEnd()) <= columns))
      const text = lines().join('\n')
      for (const part of ['榜單', '即時排行', '2. 歌2', '0:42 / 3:20', '暫停', '上一首', '下一首']) assert.ok(text.includes(part), part)
    })
  }
}

test('keys do what the README says', async t => {
  const { press, calls } = await open(t)
  await press('1', '5', 'j', 'k', 'l', ' ', 'h', 'r', 't', '/', 'b', 'q')
  await press('\x1b[D', '\x1b[C', '\t', '\x1b[Z', BACKSPACE, '\x03')
  assert.deepEqual(calls, [
    ['openTabAt', 0], ['openTabAt', 4], ['skip', -1], ['togglePause'], ['skip', 1], ['togglePause'], ['toggleLike'],
    ['changeRepeat'], ['changeTheme'], ['search', ''], ['goBack'], ['leave'],
    ['seek', -1], ['seek', 1], ['changeStyle', 1], ['changeStyle', -1], ['goBack'], ['quit'],
  ])
})

test('a held key counts every time, even when several arrive at once', async t => {
  const { press, calls } = await open(t)
  await press('lll')
  assert.equal(calls.length, 3)
})

test('arrows choose a song and Enter plays it', async t => {
  const { press, played, lines } = await open(t)
  await press(DOWN, DOWN, UP, ENTER, END, ENTER)
  assert.deepEqual(played, [2, 30])
  assert.ok(lines().join('\n').includes('30. 歌30'))
})

test('liked songs and playlists open from the list', async t => {
  const { press, played } = await open(t, { tab: 'mine', page: playlistsPage, theme: 'record-shop' })
  await press(ENTER, DOWN, ENTER)
  assert.deepEqual(played, ['likes', '睡前聽'])
})

test('changing the theme keeps the place in the list', async t => {
  const { press, played, cells } = await open(t)
  await press(DOWN, DOWN, DOWN)
  await cells.theme.update(() => 'record-shop')
  await press(ENTER)
  assert.deepEqual(played, [4])
})

test('while typing a search every key is text, except the ones tmux sends', async t => {
  const { press, calls, cells, lines } = await open(t, { tab: 'search', page: { kind: 'message', text: '輸入歌名' }, draft: '' })
  await press('茄子', 'k', '1', 'q', BACKSPACE, alt('k'), alt('l'))
  assert.equal(cells.draft.now(), '茄子k1')
  assert.ok(lines().some(line => line.includes('找歌：茄子k1')))
  await press(ENTER)
  assert.deepEqual(calls, [['togglePause'], ['skip', 1], ['search', '茄子k1']])
  assert.equal(cells.draft.now(), null)
})

test('keys work again when the page changes while somebody is typing', async t => {
  const { press, calls, cells } = await open(t, { tab: 'search', page: { kind: 'message', text: '輸入歌名' }, draft: '茄' })
  await cells.screen.update(now => ({ ...now, tab: 'mine', page: playlistsPage }))
  await press('k')
  assert.deepEqual(calls, [['togglePause']])
})

const framesDrawnIn = async ({ frames }, milliseconds) => {
  const before = frames.length
  await wait(milliseconds)
  return new Set(frames.slice(before)).size
}

test('the art moves while a song plays, and rests when paused or out of sight', async t => {
  assert.ok((await framesDrawnIn(await open(t, { status: 'playing', onRender: repaint }), 400)) >= 3)
  assert.equal(await framesDrawnIn(await open(t, { status: 'paused', onRender: repaint }), 400), 0)
  assert.equal(await framesDrawnIn(await open(t, { status: 'playing', isVisible: false, onRender: repaint }), 400), 0)
})

test('q says what it does: hide a side pane, leave a terminal', async t => {
  assert.ok((await open(t, { isSidePane: true })).lines().at(-1).includes('q 收起'))
  assert.ok((await open(t)).lines().at(-1).includes('q 離開'))
})
