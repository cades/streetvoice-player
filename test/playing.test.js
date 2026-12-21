import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'

import { FIRST_SCREEN } from '../core/app.ts'
import { IDLE } from '../core/player.ts'
import { createLineReader, lineOf, PROTOCOL } from '../core/protocol.ts'
import { playCommand, simulate, song } from './simulate.js'

const SONGS = [song(1), song(2), song(3)]

const playerOf = ({ state }) => {
  const { queue, index, status, elapsed } = state.player.now()
  return { title: queue[index]?.title, status, elapsed }
}

const openWindows = async (count, options) => {
  const computer = simulate(options)
  const windows = []
  for (let index = 0; index < count; index++) windows.push(await computer.openWindow())
  return { ...computer, windows }
}

test('a song played in one window shows in the others, and in one opened later', async () => {
  const { windows: [a, b], openWindow, vlcPlays } = await openWindows(2)
  await a.app.music.playFrom(SONGS, 1)
  await vlcPlays(2, 30)
  for (const window of [a, b, await openWindow()]) {
    assert.deepEqual(playerOf(window), { title: '歌2', status: 'playing', elapsed: 30 })
    assert.match(window.nowPlaying(), /歌2/)
  }
})

test('every window controls the same VLC', async () => {
  const { windows: [a, b], toVlc, vlcPlays } = await openWindows(2)
  await a.app.music.playFrom(SONGS, 0)
  await vlcPlays(1, 10)
  await b.app.music.togglePause()
  assert.deepEqual([playerOf(a).status, playerOf(b).status], ['paused', 'paused'])
  await b.app.music.skip(1)
  await a.app.music.playFrom([song(9)], 0)
  assert.deepEqual(toVlc, [playCommand(1), 'pause\n', playCommand(2), playCommand(9)])
  assert.equal(playerOf(b).title, '歌9')
})

test('presses at the same moment in two windows all count', async () => {
  const { windows: [a, b], vlcPlays, toVlc } = await openWindows(2)
  await a.app.music.playFrom(SONGS, 0)
  await vlcPlays(1, 10)
  await Promise.all([a.app.music.togglePause(), b.app.music.togglePause()])
  assert.equal(playerOf(a).status, 'playing')
  await Promise.all([a.app.music.skip(1), b.app.music.skip(1)])
  assert.equal(playerOf(b).title, '歌3')
  assert.equal(toVlc.at(-1), playCommand(3))
})

test('repeat and theme change everywhere, and the change shows as soon as the press is done', async () => {
  const { windows: [a, b] } = await openWindows(2)
  await a.app.changeRepeat()
  await a.app.changeTheme()
  for (const { state } of [a, b]) assert.deepEqual([state.repeat.now(), state.theme.now()], ['all', 'record-shop'])
})

test('a like shows everywhere, and only the window that asked says so', async () => {
  const { windows: [a, b], requested } = await openWindows(2, { cookie: 'sessionid=abc' })
  await a.app.music.playFrom(SONGS, 0)
  await b.app.toggleLike()
  assert.deepEqual([a.state.heart.now(), b.toasts, a.toasts], [{ songId: 1, isLiked: true }, ['♥ 喜歡「歌1」'], []])
  assert.ok(requested.includes('POST /api/v5/song/1/likes/'))
})

test('signing in and out reaches every window', async () => {
  const { openWindow } = simulate()
  const a = await openWindow()
  const b = await openWindow({
    signIn: async keychain => {
      keychain.cookie = 'sessionid=abc'
      return { exitCode: 0, stderr: '' }
    },
  })
  await a.app.openTab('mine')
  assert.match(a.state.screen.now().page.text, /登入後/)
  await b.app.signIn()
  await settle()
  assert.match(a.state.screen.now().page.text, /登入過期/)
  await a.app.signOut()
  await settle()
  assert.match(b.state.screen.now().page.text, /登入後/)
})

test('with every window closed the music goes on to the next song', async () => {
  const { windows: [a, b], vlcPlays, vlcEndsSong, pass, toVlc, isServing, openWindow } = await openWindows(2)
  await a.app.music.playFrom(SONGS, 0)
  await vlcPlays(1, 10)
  a.close()
  b.close()
  await pass(600_000)
  await vlcEndsSong()
  assert.equal(toVlc.at(-1), playCommand(2))
  assert.ok(isServing())
  await vlcPlays(2, 5)
  assert.deepEqual(playerOf(await openWindow()), { title: '歌2', status: 'playing', elapsed: 5 })
})

test('without music and without a window the server rests after a minute, and not before', async () => {
  const { windows: [a], pass, isServing, openWindow } = await openWindows(1)
  await pass(600_000)
  assert.ok(isServing())
  a.close()
  await pass(50_000)
  const b = await openWindow()
  await pass(600_000)
  assert.ok(isServing())
  b.close()
  await pass(60_000)
  assert.ok(!isServing())
})

test('the server rests after the last song of a list that nobody watches', async () => {
  const { windows: [a], vlcPlays, vlcEndsSong, pass, isServing } = await openWindows(1)
  await a.app.music.playFrom([song(1)], 0)
  await vlcPlays(1, 10)
  a.close()
  await pass(600_000)
  assert.ok(isServing())
  await vlcEndsSong()
  await pass(60_000)
  assert.ok(!isServing())
})

test('the next server starts where the last one stopped, and waits for a press', async () => {
  const { windows: [a], vlcPlays, pass, toVlc, openWindow } = await openWindows(1)
  await a.app.music.playFrom(SONGS, 1)
  await a.app.changeTheme()
  await vlcPlays(2, 70)
  await a.app.music.togglePause()
  a.close()
  await pass(60_000)
  assert.equal(toVlc.at(-1), 'quit\n')

  const b = await openWindow()
  assert.deepEqual(playerOf(b), { title: '歌2', status: 'paused', elapsed: 70 })
  assert.equal(b.state.theme.now(), 'record-shop')
  assert.equal(toVlc.at(-1), 'quit\n')
  await b.app.music.togglePause()
  assert.equal(toVlc.at(-1), playCommand(2, 70))
})

test('a press while a song is loading pauses it, and the next press loads it again', async () => {
  const { windows: [a], toVlc } = await openWindows(1)
  await a.app.music.playFrom(SONGS, 1)
  assert.deepEqual(playerOf(a), { title: '歌2', status: 'loading', elapsed: 0 })
  await a.app.music.togglePause()
  assert.deepEqual(playerOf(a), { title: '歌2', status: 'paused', elapsed: 0 })
  assert.equal(toVlc.at(-1), 'stop\n')
  await a.app.music.togglePause()
  assert.equal(toVlc.at(-1), playCommand(2))
})

test('a press while the next song is on its way stops the one before it', async () => {
  const { windows: [a], toVlc, vlcPlays, holdStreams } = await openWindows(1)
  await a.app.music.playFrom(SONGS, 0)
  await vlcPlays(1, 30)
  const release = holdStreams()
  const skipping = a.app.music.skip(1)
  await settle()
  assert.deepEqual(playerOf(a), { title: '歌2', status: 'loading', elapsed: 0 })
  await a.app.music.togglePause()
  assert.deepEqual(playerOf(a), { title: '歌2', status: 'paused', elapsed: 0 })
  assert.equal(toVlc.at(-1), 'stop\n')
  await release()
  await skipping
  assert.equal(toVlc.at(-1), 'stop\n')
})

test('stopping ends the music, and an open window can go on from there', async () => {
  const { windows: [a, b], vlcPlays, toVlc, isServing, pass } = await openWindows(2)
  await a.app.music.playFrom(SONGS, 0)
  await vlcPlays(1, 70)
  await b.app.music.stop()
  assert.equal(toVlc.at(-1), 'quit\n')
  assert.deepEqual(playerOf(a), { title: '歌1', status: 'paused', elapsed: 70 })
  await pass(600_000)
  assert.ok(isServing())
  await a.app.music.togglePause()
  assert.equal(toVlc.at(-1), playCommand(1, 70))
})

/** What a program that is no window hears back. */
const call = async (computer, hello, ...wishes) => {
  const line = await computer.openLine()
  const read = createLineReader()
  const heard = []
  void (async () => {
    for await (const text of line.output) heard.push(...read(text))
  })()
  await line.send(lineOf({ kind: 'hello', protocol: PROTOCOL, isWindow: false, ...hello }))
  for (const [id, wish] of wishes.entries()) await line.send(lineOf({ kind: 'wish', id, wish }))
  await settle()
  return { heard, line }
}

test('a stop from outside ends the server at once when no window is open', async () => {
  const computer = await openWindows(1)
  const [a] = computer.windows
  await a.app.music.playFrom(SONGS, 0)
  await computer.vlcPlays(1, 70)
  a.close()
  const { heard } = await call(computer, {}, { kind: 'stop' })
  assert.deepEqual(heard.at(-1), { kind: 'done', id: 0 })
  assert.ok(!computer.isServing())
  assert.equal(computer.memory().player.elapsed, 70)
})

test('a command does not keep the server up', async () => {
  const computer = simulate()
  await call(computer, {})
  await computer.pass(60_000)
  assert.ok(!computer.isServing())
})

test('a newer window makes the server leave in the middle of a song, and the next one goes on with it', async () => {
  const computer = await openWindows(1)
  const [a] = computer.windows
  await a.app.music.playFrom(SONGS, 0)
  await computer.vlcPlays(1, 70)
  await call(computer, { protocol: PROTOCOL + 1, isWindow: true })
  assert.ok(!computer.isServing())
  await computer.openLine()
  await settle()
  assert.equal(computer.toVlc.at(-1), playCommand(1, 70))
})

test('an older window is told that it is too old', async () => {
  const computer = simulate()
  const { heard } = await call(computer, { protocol: PROTOCOL - 1, isWindow: true }, { kind: 'stop' })
  assert.deepEqual(heard, [{ kind: 'too-old' }])
  assert.ok(computer.isServing())
})

test('five hundred songs arrive whole when every line comes in small pieces', async () => {
  const { windows: [a, b] } = await openWindows(2, { cutsLines: true })
  const songs = Array.from({ length: 500 }, (_, index) => song(index + 1, `浪子回頭 ♥ 🎵 ${index}`))
  await a.app.music.playFrom(songs, 499)
  await settle()
  assert.deepEqual(b.state.player.now().queue, songs)
})

test('a line that is no message is ignored', async () => {
  const computer = simulate()
  const { heard, line } = await call(computer, {})
  await line.send('hello?\n')
  await line.send(lineOf({ kind: 'wish', id: 7, wish: { kind: 'change-repeat' } }))
  await settle()
  assert.deepEqual(heard.at(-1), { kind: 'done', id: 7 })
})

test('when the person quits VLC the music stops everywhere', async () => {
  const { windows: [a, b], vlcPlays, vlcExits } = await openWindows(2)
  await a.app.music.playFrom(SONGS, 0)
  await vlcPlays(1, 70)
  await vlcExits()
  assert.equal(b.state.player.now().reason, 'VLC 被關掉了')
})

test('the status line of every tmux gets the song, until it is over', async () => {
  const { openWindow, statusLines, nowPlaying, vlcPlays, vlcEndsSong } = simulate()
  const a = await openWindow({ tmux: '/tmp/tmux-501/default' })
  await a.app.music.playFrom([song(1)], 0)
  await vlcPlays(1, 70)
  assert.deepEqual([[...statusLines], nowPlaying()], [['/tmp/tmux-501/default'], '♪ 歌1 – 樂團'])
  await vlcEndsSong()
  assert.equal(nowPlaying(), undefined)
})

test('when Claude Code clears what is drawn, the song and the page come back', async () => {
  const { windows: [a], vlcPlays } = await openWindows(1)
  await a.app.openTab('lyrics')
  await a.app.music.playFrom(SONGS, 1)
  await vlcPlays(2, 30)
  const pageBefore = a.state.screen.now().page
  await a.state.player.update(() => IDLE)
  await a.state.screen.update(() => FIRST_SCREEN)
  await a.app.redraw()
  assert.deepEqual(playerOf(a), { title: '歌2', status: 'playing', elapsed: 30 })
  assert.deepEqual(a.state.screen.now().page, pageBefore)
})

test('after a crash every window comes back by itself', async () => {
  const { windows: [a, b], vlcPlays, crash, pass, servers } = await openWindows(2)
  await a.app.music.playFrom(SONGS, 0)
  await vlcPlays(1, 70)
  await crash()
  await pass(1000)
  assert.equal(servers(), 2)
  assert.deepEqual([playerOf(a).status, playerOf(b).status], ['paused', 'paused'])
  await a.app.changeRepeat()
  assert.equal(b.state.repeat.now(), 'all')
})

test('a server that keeps ending is left alone until the next press', async () => {
  const { windows: [a], crash, pass, servers, isServing } = await openWindows(1)
  for (let time = 0; time < 3; time++) {
    await crash()
    await pass(1000)
  }
  assert.equal(servers(), 3)
  assert.deepEqual(a.toasts, ['背景的播放器一直自己關掉'])
  assert.ok(!isServing())
  await a.app.changeRepeat()
  assert.equal(a.state.repeat.now(), 'all')
})
