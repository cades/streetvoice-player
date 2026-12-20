import { spawn } from 'node:child_process'
import { closeSync, openSync } from 'node:fs'
import { connect } from 'node:net'
import type { Socket } from 'node:net'
import { setTimeout as wait } from 'node:timers/promises'

import type { Line } from '../core/host.ts'
import { createLineReader, lineOf, PROTOCOL } from '../core/protocol.ts'
import type { FromServer, Shared, Wish } from '../core/protocol.ts'
import { FOLDER, LOG, makeFolder, programBeside, SOCKET } from './place.ts'

const START_WITHIN_MS = 10_000
const LOOK_AGAIN_MS = 25
const HELLOS = 3

export const TMUX_SOCKET = process.env.TMUX?.split(',')[0] || undefined

export class NobodyPlaying extends Error {}

type Options = { canStart?: boolean }

const dial = () =>
  new Promise<Socket | null>(resolve => {
    const socket = connect(SOCKET)
    socket.once('connect', () => resolve(socket))
    socket.on('error', () => resolve(null))
  })

const startServer = () => {
  makeFolder()
  const log = openSync(LOG, 'w', 0o600)
  const server = spawn(process.execPath, [programBeside('main')], { detached: true, cwd: FOLDER, stdio: ['ignore', 'ignore', log] })
  closeSync(log)
  server.unref()
  return { hasFailed: () => server.exitCode !== null && server.exitCode !== 0 }
}

const reach = async ({ canStart = true }: Options) => {
  const already = await dial()
  if (already !== null) return already
  if (!canStart) throw new NobodyPlaying('現在沒有在放歌')
  const { hasFailed } = startServer()
  const deadline = Date.now() + START_WITHIN_MS
  while (Date.now() < deadline && !hasFailed()) {
    const socket = await dial()
    if (socket !== null) return socket
    await wait(LOOK_AGAIN_MS)
  }
  throw new Error(`背景的播放器開不起來，原因記在 ${LOG}`)
}

export const openLine = async (options: Options = {}): Promise<Line & { close: () => void }> => {
  const socket = await reach(options)
  socket.setEncoding('utf8')
  return {
    output: socket,
    send: async text => void socket.write(text),
    close: () => void socket.end(),
  }
}

/** Says hello as a program that is no window, asks for one thing, and resolves to how everything is after it. */
export const ask = async (wish: Wish | null, options: Options = {}): Promise<{ shared: Shared; toasts: string[] }> => {
  for (let hello = 0; hello < HELLOS; hello++) {
    const { output, send, close } = await openLine(options)
    const read = createLineReader<FromServer>()
    const toasts: string[] = []
    let shared: Shared | null = null

    await send(lineOf({ kind: 'hello', protocol: PROTOCOL, isWindow: false, tmux: TMUX_SOCKET }))
    if (wish !== null) await send(lineOf({ kind: 'wish', id: 0, wish }))

    for await (const text of output) {
      for (const message of read(text)) {
        if (message.kind === 'too-old') throw new Error('背景的播放器比較新，請更新 streetvoice-cli')
        if (message.kind === 'toast') toasts.push(message.text)
        if (message.kind === 'news') shared = { ...shared, ...message.news } as Shared
        if (shared === null || (wish !== null && message.kind !== 'done')) continue
        close()
        return { shared, toasts }
      }
    }
  }
  throw new Error(`背景的播放器一直自己關掉，原因記在 ${LOG}`)
}
