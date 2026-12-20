import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Not in $TMPDIR, which differs between programs of one person, and two servers would play at once.
export const FOLDER = process.env.STREETVOICE_HOME || join(homedir(), '.local', 'state', 'streetvoice-cli')
export const SOCKET = join(FOLDER, 'player.sock')
export const LOCK = join(FOLDER, 'starting')
export const MEMORY = join(FOLDER, 'state.json')
export const LOG = join(FOLDER, 'server.log')

export const makeFolder = () => mkdirSync(FOLDER, { recursive: true, mode: 0o700 })

/** A program next to this file: TypeScript in the repository and in the Claude Code plugin, JavaScript from npm. */
export const programBeside = (name: string) =>
  fileURLToPath(new URL(`./${name}${extname(import.meta.url)}`, import.meta.url))
