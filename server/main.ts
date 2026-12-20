import { statSync, watch } from 'node:fs'
import type { Socket } from 'node:net'

import { closePrograms, nodeAbilities } from '../cli/node-host.ts'
import { messageOf } from '../core/player.ts'
import { createPlaying } from '../core/playing.ts'
import { claim } from './claim.ts'
import { readMemory, saveMemory } from './memory-file.ts'
import { FOLDER, LOCK, makeFolder, SOCKET } from './place.ts'
import { createStatusLines } from './status-lines.ts'

const LAST_WORDS_MS = 500

makeFolder()
const server = await claim(SOCKET, LOCK)
if (server === null) process.exit(0)

process.once('exit', closePrograms)

const log = (text: string) => console.error(new Date().toISOString(), text)
const statusLines = createStatusLines()
const lines = new Set<Socket>()

const playing = createPlaying(
  {
    ...nodeAbilities,
    log,
    showNowPlaying: statusLines.show,
    followTmux: statusLines.follow,
    remember: what => {
      try {
        saveMemory(what)
      } catch (error) {
        log(messageOf(error))
      }
    },
    onQuit: () => {
      server.close(() => process.exit(0))
      for (const line of lines) line.end()
      statusLines.clear()
      setTimeout(() => process.exit(0), LAST_WORDS_MS)
    },
  },
  readMemory(),
)

server.on('connection', line => {
  lines.add(line)
  line.setEncoding('utf8')
  line.on('error', () => {})
  const { hear, gone } = playing.admit(text => void line.write(text))
  line.on('data', hear)
  line.once('close', () => {
    lines.delete(line)
    gone()
  })
})

for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) process.once(signal, () => void playing.quit())

// Without its socket nobody can reach this server any more, not even to stop the music.
const inode = statSync(SOCKET).ino
watch(FOLDER, () => {
  if (statSync(SOCKET, { throwIfNoEntry: false })?.ino !== inode) process.exit(0)
})
