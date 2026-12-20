import type { Heart, Player, Repeat, Song, ThemeId } from './types.ts'

/** Goes up when a server and a window of different versions would misunderstand each other. */
export const PROTOCOL = 1

/** What every window shows the same. */
export type Shared = Player & { repeat: Repeat; heart: Heart | null; theme: ThemeId }

export type Wish =
  | { kind: 'play'; queue: Song[]; index: number }
  | { kind: 'skip'; step: 1 | -1 }
  | { kind: 'toggle-pause' }
  | { kind: 'seek'; seconds: number }
  | { kind: 'change-repeat' }
  | { kind: 'change-theme' }
  | { kind: 'toggle-like' }
  | { kind: 'account-changed' }
  | { kind: 'stop' }

export type ToServer =
  | { kind: 'hello'; protocol: number; isWindow: boolean; tmux?: string | undefined }
  | { kind: 'wish'; id: number; wish: Wish }

export type FromServer =
  /** Everything the first time, and what changed after that. */
  | { kind: 'news'; news: Partial<Shared> }
  /** Follows the news that the wish made. */
  | { kind: 'done'; id: number }
  | { kind: 'toast'; text: string }
  | { kind: 'account-changed' }
  | { kind: 'too-old' }

/** Claude Code hands a mod no text for a piece of output that is cut inside a character, so every character is ASCII. */
export const lineOf = (message: ToServer | FromServer) =>
  `${JSON.stringify(message).replace(/[\u0080-\uffff]/g, unit => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`)}\n`

export const createLineReader = <Message>() => {
  let pending = ''
  return (text: string): Message[] => {
    const lines = (pending + text).split('\n')
    pending = lines.pop() ?? ''
    return lines.map(line => JSON.parse(line) as Message)
  }
}
