import { execFile, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'

const SONG_OPTION = '@streetvoice-song'
const LAST_WORDS_MS = 500

// Somebody is looking at the session, at this window of it, and no other pane is zoomed over this one.
const IS_VISIBLE =
  '#{&&:#{session_attached},#{&&:#{window_active},#{||:#{pane_active},#{!=:#{window_zoomed_flag},1}}}}'

const run = promisify(execFile)

/** tmux reads `#` as the start of a format, and `##` as the character. */
export const statusText = (text: string) => text.replace(/\p{Cc}/gu, ' ').replaceAll('#', '##')

const connect = (pane: string, sidePaneScript: string | undefined) => {
  let announced: string | undefined

  return {
    isVisible: async () => (await run('tmux', ['display-message', '-p', '-t', pane, IS_VISIBLE])).stdout.trim() === '1',

    /** For the status line, which shows it with `#{@streetvoice-song}`. */
    announceSong: async (text: string | undefined) => {
      if (text === announced) return
      announced = text
      await run('tmux', text === undefined ? ['set-option', '-gu', SONG_OPTION] : ['set-option', '-g', SONG_OPTION, statusText(text)])
    },

    forgetSong: () => {
      if (announced !== undefined) spawnSync('tmux', ['set-option', '-gu', SONG_OPTION], { timeout: LAST_WORDS_MS })
    },

    hide: sidePaneScript === undefined ? null : () => run(sidePaneScript, ['hide']),
  }
}

const { TMUX_PANE, STREETVOICE_PANE_SCRIPT } = process.env

export const tmux = TMUX_PANE === undefined ? null : connect(TMUX_PANE, STREETVOICE_PANE_SCRIPT)
