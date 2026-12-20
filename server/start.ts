// Run by the Claude Code mod, which cannot open a socket itself: makes sure that the player server is there, and
// prints the command that talks with it.
import { messageOf } from '../core/player.ts'
import { ask } from './connect.ts'
import { programBeside, SOCKET } from './place.ts'

try {
  await ask(null)
  console.log(JSON.stringify(process.platform === 'darwin' ? ['nc', '-U', SOCKET] : [process.execPath, programBeside('relay'), SOCKET]))
} catch (error) {
  console.error(messageOf(error))
  process.exitCode = 1
}
