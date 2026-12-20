import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { FIRST_SCREEN } from '../core/app.ts'
import type { Host } from '../core/host.ts'
import { IDLE, messageOf } from '../core/player.ts'
import { DEFAULT_THEME } from '../core/themes/choice.ts'
import type { Heart, Repeat, ThemeId } from '../core/types.ts'

const NEEDS_NODE = '放歌需要 Node.js 22.18 以上，請先安裝或更新：https://nodejs.org'

// The engine follows an atom only within the file that makes it, so register.tsx makes these as well.
const screen = atom({ plugin: 'streetvoice', key: 'screen' } as const, FIRST_SCREEN, { shape: 'screen-1' })
const player = atom({ plugin: 'streetvoice', key: 'player' } as const, IDLE, { shape: 'player-1' })
const repeat = atom({ plugin: 'streetvoice', key: 'repeat' } as const, 'off' as Repeat, { shape: 'repeat-1' })
const heart = atom({ plugin: 'streetvoice', key: 'heart' } as const, null as Heart | null, { shape: 'heart-1' })
const theme = atom({ plugin: 'streetvoice', key: 'theme' } as const, DEFAULT_THEME as ThemeId, { shape: 'theme-1' })

/** Starts the player server when there is none, and resolves to the command that talks with it. */
async function startServer($: EngineInterface): Promise<string[]> {
  const { exitCode, stdout, stderr } = await $.process.run(['node', `${$.plugin.root}/server/start.ts`]).catch(error => {
    $.ui.log(messageOf(error), { to: 'debug' })
    throw new Error(NEEDS_NODE)
  })
  if (exitCode === 0) return JSON.parse(stdout)
  // Versions that cannot run TypeScript say so with this code.
  throw new Error(stderr.includes('ERR_UNKNOWN_FILE_EXTENSION') ? NEEDS_NODE : stderr.trim())
}

export function createHost($: EngineInterface, onPageLoaded: Host['onPageLoaded']): Host {
  return {
    state: {
      screen: { read: () => read($, screen), update: change => update($, screen, change) },
      player: { read: () => read($, player), update: change => update($, player, change) },
      repeat: { read: () => read($, repeat), update: change => update($, repeat, change) },
      heart: { read: () => read($, heart), update: change => update($, heart, change) },
      theme: { read: () => read($, theme), update: change => update($, theme, change) },
    },

    fetch: (url, request) => $.http.fetch(url, { ...request, redirect: 'manual' }),

    run: argv => $.process.run(argv),

    openLine: async () => {
      const { token } = await $.process.open({ argv: await startServer($) })
      const output = async function* () {
        while (true) {
          const piece = await $.process.read({ token })
          if ('exit' in piece) return
          if (piece.stream === 'stdout' && 'text' in piece) yield piece.text
        }
      }
      return { output: output(), send: text => $.process.send({ token, text }) }
    },

    openSignInWindow: async () => {
      const window = $.process.spawn({ argv: ['node', `${$.plugin.root}/login/cli.mjs`] })
      let stderr = ''
      for await (const { stream, text } of window) if (stream === 'stderr') stderr += text
      return { exitCode: (await window.result).code, stderr }
    },

    every: (milliseconds, task) => $.clock.every(milliseconds, task),
    toast: text => $.ui.toast(text),
    log: text => $.ui.log(text, { to: 'debug' }),
    showNowPlaying: text => $.ui.status(text),
    onPageLoaded,
  }
}
