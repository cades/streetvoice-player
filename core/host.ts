import type { Heart, Player, Repeat, Screen, ThemeId } from './types.ts'

export type Cell<T> = {
  read: () => Promise<T>
  update: (change: (now: T) => T) => Promise<unknown>
}

export type HttpRequest = { method: string; headers: Record<string, string>; body?: string }
export type HttpResponse = { status: number; ok: boolean; text: string }

/** Something to talk with: a program, or the player server. */
export type Line = {
  /** Ends when the other side goes away. */
  output: AsyncIterable<string>
  send: (text: string) => Promise<unknown>
}

type Common = {
  /** Must not follow redirects. */
  fetch: (url: string, request: HttpRequest) => Promise<HttpResponse>
  run: (argv: string[]) => Promise<{ exitCode: number; stdout: string }>
  every: (milliseconds: number, task: () => void) => { cancel: () => void }
  log: (text: string) => void
}

/** What a window needs from whatever it runs in: a Claude Code mod or a Node.js process. */
export type Host = Common & {
  state: {
    screen: Cell<Screen>
    player: Cell<Player>
    repeat: Cell<Repeat>
    heart: Cell<Heart | null>
    theme: Cell<ThemeId>
  }
  /** Reaches the player server, and starts it first when there is none. */
  openLine: () => Promise<Line>
  /** The socket of the tmux that this window is in. */
  tmux?: string | undefined
  /** Runs login/cli.mjs, which stays open until the person has signed in. */
  openSignInWindow: () => Promise<{ exitCode: number | null; stderr: string }>
  toast: (text: string) => void
  showNowPlaying: (text: string | undefined) => void
  onPageLoaded: (screen: Screen) => void | Promise<unknown>
}

/** What the player server needs from the process it runs in. */
export type PlayingHost = Common & {
  /** Rejects when the program cannot be started. */
  open: (argv: string[]) => Promise<Line>
  showNowPlaying: (text: string | undefined) => void
  /** Keeps the status line of the tmux behind this socket up to date as well. */
  followTmux: (socket: string) => void
  remember: (what: Remembered) => void
  onQuit: () => void
}

/** What the next server starts from. */
export type Remembered = {
  player: Player
  repeat: Repeat
  theme: ThemeId
  /** Whether it goes on by itself, for a server that makes room for a newer one. */
  isPlaying: boolean
}
