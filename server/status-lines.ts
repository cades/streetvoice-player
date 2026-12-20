import { execFile, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'

const SONG_OPTION = '@streetvoice-song'
const LAST_WORDS_MS = 500

const run = promisify(execFile)

/** tmux reads `#` as the start of a format, and `##` as the character. */
export const statusText = (text: string) => text.replace(/\p{Cc}/gu, ' ').replaceAll('#', '##')

/** Keeps the current song in an option of every tmux it knows, for status lines to show with `#{@streetvoice-song}`. */
export const createStatusLines = () => {
  const sockets = new Set<string>()
  let shown: string | undefined

  const argv = (socket: string) =>
    shown === undefined
      ? ['-S', socket, 'set-option', '-gu', SONG_OPTION]
      : ['-S', socket, 'set-option', '-g', SONG_OPTION, statusText(shown)]

  const tell = (socket: string) => void run('tmux', argv(socket)).catch(() => sockets.delete(socket))

  return {
    follow: (socket: string) => {
      sockets.add(socket)
      tell(socket)
    },
    show: (text: string | undefined) => {
      shown = text
      for (const socket of sockets) tell(socket)
    },
    clear: () => {
      shown = undefined
      for (const socket of sockets) spawnSync('tmux', argv(socket), { timeout: LAST_WORDS_MS })
    },
  }
}
