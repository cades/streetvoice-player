import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

// Somebody is looking at the session, at this window of it, and no other pane is zoomed over this one.
const IS_VISIBLE =
  '#{&&:#{session_attached},#{&&:#{window_active},#{||:#{pane_active},#{!=:#{window_zoomed_flag},1}}}}'

const run = promisify(execFile)

const { TMUX_PANE } = process.env

/** Whether anybody can see the tmux pane that this program runs in, or null outside tmux. */
export const isPaneVisible =
  TMUX_PANE === undefined
    ? null
    : async () => (await run('tmux', ['display-message', '-p', '-t', TMUX_PANE, IS_VISIBLE])).stdout.trim() === '1'
