import { FIRST_SCREEN } from '../core/app.ts'
import { createCell } from '../core/cell.ts'
import type { LocalCell } from '../core/cell.ts'
import { IDLE } from '../core/player.ts'
import { DEFAULT_THEME } from '../core/themes/choice.ts'
import type { Heart, Player, Repeat, Screen, ThemeId } from '../core/types.ts'

export const createState = (onChange: () => void) => ({
  screen: createCell<Screen>(FIRST_SCREEN, onChange),
  player: createCell<Player>(IDLE, onChange),
  repeat: createCell<Repeat>('off', onChange),
  heart: createCell<Heart | null>(null, onChange),
  theme: createCell<ThemeId>(DEFAULT_THEME, onChange),
})

export type Cells = ReturnType<typeof createState> & {
  /** A message for the person, gone after a moment. */
  notice: LocalCell<string>
  /** What has been typed into the search box, or null when nobody is typing. */
  draft: LocalCell<string | null>
  /** Whether anybody can see the player; the animations rest when not. */
  isVisible: LocalCell<boolean>
}
