import { setImmediate as settle } from 'node:timers/promises'

import { createState } from '../cli/state.ts'
import { createApp } from '../core/app.ts'
import { createPlaying, FIRST_TIME } from '../core/playing.ts'
import { REPORT_REQUEST } from '../core/vlc.ts'

export const song = (id, title = `歌${id}`) => ({ id, title, artist: '樂團', seconds: 200 })
export const playCommand = (id, startAt) =>
  `clear\nadd https://akhls.streetvoice.com/${id}.m3u8${startAt === undefined ? '' : ` :start-time=${startAt}`}\n`

const reply = (status, body = {}) => ({ status, ok: status < 300, text: JSON.stringify(body) })

/** Text on its way from one side to the other. */
export const createPipe = () => {
  const pending = []
  let hasEnded = false
  let wakeReader = () => {}
  return {
    push: text => {
      pending.push(text)
      wakeReader()
    },
    end: () => {
      hasEnded = true
      wakeReader()
    },
    output: (async function* () {
      while (true) {
        while (pending.length > 0) yield pending.shift()
        if (hasEnded) return
        await new Promise(resolve => (wakeReader = resolve))
      }
    })(),
  }
}

const createClock = () => {
  let now = 0
  let timers = []
  return {
    every: (milliseconds, task) => {
      const timer = { milliseconds, task, due: now + milliseconds }
      timers.push(timer)
      return { cancel: () => (timers = timers.filter(other => other !== timer)) }
    },
    pass: async milliseconds => {
      const end = now + milliseconds
      await settle()
      while (true) {
        const [next] = timers.filter(({ due }) => due <= end).sort((one, other) => one.due - other.due)
        if (next === undefined) break
        now = next.due
        next.due += next.milliseconds
        next.task()
        await settle()
      }
      now = end
    },
  }
}

/** A computer with one player server, which starts when the first window opens. */
export const simulate = ({ remembered = FIRST_TIME, cookie = null, liked = [], cutsLines = false } = {}) => {
  const clock = createClock()
  const keychain = { cookie }
  const toVlc = []
  const requested = []
  const statusLines = new Set()
  let memory = remembered
  let vlc
  let server = null
  let servers = 0
  let nowPlaying
  let streams = Promise.resolve()

  const common = {
    every: clock.every,
    log: () => {},
    run: async argv => {
      if (argv.includes('delete-generic-password')) keychain.cookie = null
      return keychain.cookie === null ? { exitCode: 44, stdout: '' } : { exitCode: 0, stdout: keychain.cookie }
    },
    fetch: async (url, { method, body }) => {
      requested.push(`${method} ${url.replace('https://streetvoice.com', '')}`)
      const songId = /song\/(\d+)\/hls/.exec(url)?.[1]
      if (songId !== undefined) {
        await streams
        return reply(200, { file: `https://akhls.streetvoice.com/${songId}.m3u8` })
      }
      if (url.endsWith('/accounts/login/')) return { status: 200, ok: true, text: '<input name="csrfmiddlewaretoken" value="tok">' }
      if (url.includes('/like_status/')) return reply(200, JSON.parse(body).ids.map(id => ({ id, is_like: liked.includes(id) })))
      if (/song\/\d+\/likes/.test(url)) return reply(200)
      return url.includes('/user/me/') ? reply(403) : reply(404)
    },
  }

  const startServer = () => {
    servers += 1
    const lines = new Set()
    const playing = createPlaying(
      {
        ...common,
        open: async () => {
          vlc = createPipe()
          return { output: vlc.output, send: async text => text !== REPORT_REQUEST && toVlc.push(text) }
        },
        showNowPlaying: text => (nowPlaying = text),
        followTmux: socket => statusLines.add(socket),
        remember: what => (memory = JSON.parse(JSON.stringify(what))),
        onQuit: () => {
          server = null
          for (const line of lines) line.end()
        },
      },
      memory,
    )
    return {
      playing,
      dial: () => {
        const line = createPipe()
        lines.add(line)
        const { hear, gone } = playing.admit(text => {
          for (const piece of cutsLines ? text.match(/[^]{1,7}/g) : [text]) line.push(piece)
        })
        return {
          output: line.output,
          send: async text => hear(text),
          vanish: () => {
            lines.delete(line)
            gone()
          },
        }
      },
      crash: () => {
        server = null
        for (const line of lines) line.end()
      },
    }
  }

  const openLine = async () => (server ??= startServer()).dial()

  const openWindow = async ({ signIn = async () => ({ exitCode: 0, stderr: '' }), tmux } = {}) => {
    const toasts = []
    const state = createState(() => {})
    let line
    let signInWindows = 0
    let shown
    const app = createApp({
      ...common,
      state,
      tmux,
      openLine: async () => (line = await openLine()),
      openSignInWindow: () => {
        signInWindows += 1
        return signIn(keychain)
      },
      toast: text => toasts.push(text),
      showNowPlaying: text => (shown = text),
      onPageLoaded: () => {},
    })
    await app.join()
    return {
      app,
      state,
      toasts,
      close: () => line.vanish(),
      signInWindows: () => signInWindows,
      nowPlaying: () => shown,
    }
  }

  const vlcSends = async text => {
    vlc.push(text)
    await settle()
  }

  return {
    openWindow,
    openLine,
    toVlc,
    requested,
    statusLines,
    pass: clock.pass,
    vlcPlays: (id, elapsed) =>
      vlcSends(`200\r\n${elapsed}\r\n( new input: https://akhls.streetvoice.com/${id}.m3u8 )\r\n( state playing )\r\n`),
    vlcEndsSong: () => vlcSends('200\r\n0\r\n( state stopped )\r\n'),
    vlcExits: async () => {
      vlc.end()
      await settle()
    },
    crash: async () => {
      server.crash()
      await settle()
    },
    isServing: () => server !== null,
    servers: () => servers,
    memory: () => memory,
    nowPlaying: () => nowPlaying,
    /** Keeps the address of the next song from arriving until the returned function is called. */
    holdStreams: () => {
      let release
      streams = new Promise(resolve => (release = resolve))
      return async () => {
        streams = Promise.resolve()
        release()
        await settle()
      }
    },
  }
}

/** One window, for what does not need more of them. */
export const simulateOne = async options => {
  const computer = simulate()
  return { ...computer, ...(await computer.openWindow(options)) }
}
