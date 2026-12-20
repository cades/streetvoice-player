import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const repository = name => fileURLToPath(new URL(`../${name}`, import.meta.url))
const SERVER = repository('server/main.ts')
const START = repository('server/start.ts')
const COMMAND = repository('dist/cli/index.js')

const SONG = { id: 1, title: '浪子回頭', artist: '茄子蛋', seconds: 200 }
const memoryWith = player => ({
  player: { queue: [SONG], index: 0, status: 'paused', elapsed: 70, length: 200, reason: '', ...player },
  repeat: 'all',
  theme: 'record-shop',
  isPlaying: false,
})

/** A state folder of its own. The path of a socket has to be short, which the usual one for temporary files is not. */
const useFolder = (t, name = '') => {
  const parent = mkdtempSync('/tmp/streetvoice-')
  const folder = join(parent, name)
  const started = []
  t.after(async () => {
    for (const program of started) program.kill('SIGKILL')
    if (existsSync(join(folder, 'player.sock'))) await run(COMMAND, 'stop')
    rmSync(parent, { recursive: true, force: true })
  })

  // Without a tmux to report to, and with the home folder of nobody.
  const env = { ...process.env, STREETVOICE_HOME: folder, HOME: parent, TMUX: '' }
  const start = (...argv) => {
    const program = spawn(process.execPath, argv, { env })
    started.push(program)
    program.heard = ''
    for (const output of [program.stdout, program.stderr]) output.setEncoding('utf8').on('data', text => (program.heard += text))
    return program
  }
  const run = async (...argv) => {
    const program = start(...argv)
    const [exitCode] = await once(program, 'close')
    return { exitCode, heard: program.heard.replace(/.*(Warning: Type Stripping|--trace-warnings).*\n/g, '').trim() }
  }
  const startServer = async () => {
    const server = start(SERVER)
    await until(() => existsSync(file('player.sock')))
    return server
  }
  const file = name => join(folder, name)
  return { folder, file, start, run, startServer }
}

const until = async (isSo, milliseconds = 5000) => {
  const deadline = Date.now() + milliseconds
  while (!isSo()) {
    assert.ok(Date.now() < deadline, `still not so after ${milliseconds} ms: ${isSo}`)
    await wait(20)
  }
}

const isAlive = ({ exitCode, signalCode }) => exitCode === null && signalCode === null

test('of ten servers that start together one stays', async t => {
  const { start, run } = useFolder(t)
  const servers = Array.from({ length: 10 }, () => start(SERVER))
  await until(() => servers.filter(isAlive).length === 1)
  await wait(300)
  assert.equal(servers.filter(isAlive).length, 1)
  assert.equal((await run(START)).exitCode, 0)
})

test('the socket that a crash leaves behind does not stop the next server', async t => {
  const { startServer, file, run } = useFolder(t)
  const first = await startServer()
  first.kill('SIGKILL')
  await once(first, 'close')
  assert.ok(existsSync(file('player.sock')))
  assert.equal((await run(COMMAND, 'stop')).heard, '現在沒有在放歌')
  const { exitCode, heard } = await run(START)
  assert.equal(exitCode, 0)
  assert.equal(JSON.parse(heard).at(-1), file('player.sock'))
})

test('a server without its socket ends, and leaves a newer one alone', async t => {
  const { startServer, file, run } = useFolder(t)
  const first = await startServer()
  rmSync(file('player.sock'))
  const second = await startServer()
  await until(() => !isAlive(first))
  assert.ok(isAlive(second))
  assert.equal((await run(START)).exitCode, 0)
})

test('only the person has access to the folder and to what is in it', async t => {
  const { startServer, file, run } = useFolder(t, 'made by the server')
  await startServer()
  await run(COMMAND, 'stop')
  assert.equal(statSync(file('state.json')).mode & 0o777, 0o600)
  assert.equal(statSync(file('.')).mode & 0o777, 0o700)
})

test('what was playing is remembered, and nothing starts by itself', async t => {
  const { file, run } = useFolder(t)
  writeFileSync(file('state.json'), JSON.stringify(memoryWith()))
  await run(START)
  assert.deepEqual(await run(COMMAND, 'stop'), { exitCode: 0, heard: '音樂停了' })
  await until(() => !existsSync(file('player.sock')))
  assert.deepEqual(JSON.parse(readFileSync(file('state.json'), 'utf8')), memoryWith())
})

for (const [name, text] of [['empty', ''], ['half written', '{"player":{"queue":[{"id"'], ['from another program', '{"player":7,"theme":"gone"}']]) {
  test(`a memory that is ${name} counts as the first time`, async t => {
    const { file, run } = useFolder(t)
    writeFileSync(file('state.json'), text)
    assert.deepEqual(await run(COMMAND, 'next'), { exitCode: 0, heard: '還沒放過歌，先打開播放器挑一首' })
  })
}

test('a server that cannot start says at once where to look', async t => {
  const { file, run } = useFolder(t, 'a path too long for a socket '.repeat(5))
  const before = Date.now()
  const { exitCode, heard } = await run(COMMAND, 'pause')
  assert.equal(exitCode, 1)
  assert.equal(heard, `背景的播放器開不起來，原因記在 ${file('server.log')}`)
  assert.match(readFileSync(file('server.log'), 'utf8'), /Error/)
  assert.ok(Date.now() - before < 5000)
})
