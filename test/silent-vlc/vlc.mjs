// Answers like VLC's rc interface without a sound. SILENT_VLC_SECONDS sets how long every song lasts.
import { createInterface } from 'node:readline'

const length = Number(process.env.SILENT_VLC_SECONDS ?? 200)
let url = null
let isPlaying = false
let resumedAt = 0
let elapsedBefore = 0

const elapsed = () => Math.min(length, elapsedBefore + (isPlaying ? (Date.now() - resumedAt) / 1000 : 0))

const playFrom = seconds => {
  elapsedBefore = seconds
  resumedAt = Date.now()
}

const report = () => {
  if (url === null || elapsed() >= length) return '( state stopped )'
  return `( new input: ${url} )\n( state ${isPlaying ? 'playing' : 'paused'} )`
}

const commands = {
  add: (wanted, option = '') => {
    url = wanted
    isPlaying = true
    playFrom(Number(/^:start-time=(\d+)$/.exec(option)?.[1] ?? 0))
  },
  pause: () => {
    playFrom(elapsed())
    isPlaying = !isPlaying
  },
  seek: seconds => playFrom(Number(seconds)),
  get_length: () => console.log(length),
  get_time: () => console.log(Math.floor(elapsed())),
  status: () => console.log(report()),
  quit: () => process.exit(0),
}

createInterface({ input: process.stdin })
  .on('line', line => {
    const [command, ...values] = line.split(' ')
    commands[command]?.(...values)
  })
  .on('close', () => process.exit(0))
