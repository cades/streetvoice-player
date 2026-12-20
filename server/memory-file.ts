import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

import type { Remembered } from '../core/host.ts'
import { FIRST_TIME } from '../core/playing.ts'
import { THEME_IDS } from '../core/themes/choice.ts'
import { MEMORY } from './place.ts'

const REPEATS = ['off', 'all', 'one'] as const

const read = (file: string): Record<string, unknown> => {
  try {
    return Object(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    return {}
  }
}

const isPlayer = (player: unknown): player is Remembered['player'] => {
  const { queue, index, elapsed, status } = Object(player)
  return Array.isArray(queue) && Number.isInteger(index) && Number.isFinite(elapsed) && typeof status === 'string'
}

/** Versions before the server kept the theme of the terminal player here. */
const oldSettings = () =>
  read(join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'streetvoice-cli', 'settings.json'))

export const readMemory = (): Remembered => {
  const { player, repeat, theme = oldSettings().theme, isPlaying } = read(MEMORY)
  return {
    player: isPlayer(player) ? { ...FIRST_TIME.player, ...player } : FIRST_TIME.player,
    repeat: REPEATS.find(known => known === repeat) ?? FIRST_TIME.repeat,
    theme: THEME_IDS.find(known => known === theme) ?? FIRST_TIME.theme,
    isPlaying: isPlaying === true && isPlayer(player),
  }
}

export const saveMemory = (what: Remembered) => {
  const unfinished = `${MEMORY}.new`
  writeFileSync(unfinished, JSON.stringify(what), { mode: 0o600 })
  renameSync(unfinished, MEMORY)
}
