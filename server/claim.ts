import { once } from 'node:events'
import { mkdirSync, rmSync, statSync } from 'node:fs'
import { connect, createServer } from 'node:net'
import type { Server } from 'node:net'
import { setTimeout as wait } from 'node:timers/promises'

const LOCK_IS_LEFT_OVER_AFTER_MS = 5000
const LOOK_AGAIN_MS = 20

const isServed = (socket: string) =>
  new Promise<boolean>(resolve => {
    const line = connect(socket)
    line.once('error', () => resolve(false))
    line.once('connect', () => {
      line.destroy()
      resolve(true)
    })
  })

const takeLock = (lock: string) => {
  try {
    mkdirSync(lock)
    return true
  } catch {
    const age = Date.now() - (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now())
    if (age > LOCK_IS_LEFT_OVER_AFTER_MS) rmSync(lock, { recursive: true, force: true })
    return false
  }
}

/**
 * Listens on the socket, or resolves to null when another server does. The lock keeps two servers that start together
 * from each taking the other's new socket for one that a crash left behind.
 */
export const claim = async (socket: string, lock: string): Promise<Server | null> => {
  while (!takeLock(lock)) {
    if (await isServed(socket)) return null
    await wait(LOOK_AGAIN_MS)
  }
  try {
    if (await isServed(socket)) return null
    rmSync(socket, { force: true })
    const server = createServer().listen(socket)
    await once(server, 'listening')
    return server
  } finally {
    rmSync(lock, { recursive: true, force: true })
  }
}
