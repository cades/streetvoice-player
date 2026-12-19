import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

import { DEFAULT_THEME, THEME_IDS } from '../core/themes/choice.ts'
import type { ThemeId } from '../core/types.ts'

const settingsFile = () =>
  join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'streetvoice-cli', 'settings.json')

export const readTheme = (): ThemeId => {
  try {
    const { theme } = JSON.parse(readFileSync(settingsFile(), 'utf8'))
    return THEME_IDS.find(id => id === theme) ?? DEFAULT_THEME
  } catch {
    return DEFAULT_THEME
  }
}

export const saveTheme = (theme: ThemeId) => {
  mkdirSync(dirname(settingsFile()), { recursive: true })
  writeFileSync(settingsFile(), `${JSON.stringify({ theme }, null, 2)}\n`)
}
