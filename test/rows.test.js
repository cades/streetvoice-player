import assert from 'node:assert/strict'
import { test } from 'node:test'

import { firstCursor, moveCursor, rowsInView, rowsOf, wrap } from '../cli/rows.ts'

const playlist = (id, title) => ({ id, title, owner: '小明', songCount: 3 })
const page = {
  kind: 'playlists',
  hasLikes: true,
  groups: [
    { title: '收藏的歌單', playlists: [playlist(1, '睡前聽'), playlist(2, '通勤')] },
    { title: '我建立的歌單', playlists: [] },
  ],
}
const oneLineEach = height => ({ height, heightOf: () => 1 })
const songs = count => Array.from({ length: count }, (_, index) => ({ kind: 'song', title: `${index}`, open: () => {} }))

test('opening a row opens the playlist it names', async () => {
  const opened = []
  const app = { openLikes: () => {}, openPlaylist: ({ title }, tab) => opened.push([title, tab]) }
  const rows = rowsOf(page, 'mine', undefined, app, 40)
  await rows.find(({ title }) => title === '通勤').open()
  assert.deepEqual(opened, [['通勤', 'mine']])
})

test('the cursor stops only on rows that open something', () => {
  const rows = rowsOf(page, 'mine', undefined, { openLikes: () => {} }, 40)
  const titleAt = ({ selected }) => rows[selected].title
  const move = (cursor, step) => moveCursor(rows, cursor, step, oneLineEach(20))
  let cursor = firstCursor(rows)
  assert.equal(titleAt(cursor), '喜歡的歌')
  cursor = move(cursor, 1)
  assert.equal(titleAt(cursor), '睡前聽')
  cursor = move(cursor, Infinity)
  assert.equal(titleAt(cursor), '通勤')
  assert.equal(titleAt(move(cursor, -Infinity)), '喜歡的歌')
})

test('the list scrolls to keep the cursor in sight', () => {
  const rows = songs(50)
  assert.deepEqual(moveCursor(rows, { selected: 9, top: 0 }, 1, oneLineEach(10)), { selected: 10, top: 1 })
  assert.deepEqual(moveCursor(rows, { selected: 10, top: 10 }, -1, oneLineEach(10)), { selected: 9, top: 9 })
})

test('rows of two lines stay whole and in sight', () => {
  const rows = songs(10)
  const window = { height: 7, heightOf: () => 2 }
  const cursor = moveCursor(rows, { selected: 2, top: 0 }, 1, window)
  assert.deepEqual(cursor, { selected: 3, top: 1 })
  assert.deepEqual(rowsInView(rows, cursor.top, window).map(({ title }) => title), ['1', '2', '3'])
})

test('a list that gets taller shows more rows instead of a gap at the end', () => {
  const atEnd = moveCursor(songs(50), { selected: 0, top: 0 }, Infinity, oneLineEach(10))
  assert.deepEqual(atEnd, { selected: 49, top: 40 })
  assert.equal(moveCursor(songs(50), atEnd, 0, oneLineEach(20)).top, 30)
})

test('text without anything to open scrolls instead', () => {
  const rows = Array.from({ length: 50 }, (_, index) => ({ kind: 'text', text: `${index}` }))
  assert.equal(moveCursor(rows, { selected: 0, top: 0 }, 1, oneLineEach(10)).top, 1)
  assert.equal(moveCursor(rows, { selected: 0, top: 0 }, Infinity, oneLineEach(10)).top, 40)
})

test('lyrics wrap by width, and English words stay whole', () => {
  assert.deepEqual(wrap('天堂的路\n\n遠', 4), ['天堂', '的路', '', '遠'])
  assert.deepEqual(wrap('never take it slow', 10), ['never take', 'it slow'])
  assert.deepEqual(wrap('never take it slow', 8), ['never', 'take it', 'slow'])
})
