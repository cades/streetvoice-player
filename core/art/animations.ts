import { cellsOf, spectrumFrame, sunsetCells, vinylFrame } from './frames.ts'
import type { Run } from './frames.ts'

export const FRAME_MS = 66
const FRAME_SECONDS = FRAME_MS / 1000

export type Clocked<S> = S & { t: number }

type Scene = {
  isMoving: boolean
  /** Sets one song's picture apart from another's. */
  seed: number
  /** The width to fill; the record has one size. */
  columns?: number
}

/** What an animation shows at step `t`, and what it has to remember for the step after. */
export type Animation<S extends object> = {
  first: S
  draw: (state: Clocked<S>, scene: Scene) => { cells: Run[][]; next: S }
}

export const sunset: Animation<object> = {
  first: {},
  draw: ({ t }, { columns }) => ({ cells: sunsetCells(t * FRAME_SECONDS, columns), next: {} }),
}

// Each song starts the bars somewhere else in their rhythm.
const SECONDS_PER_SEED = 0.618

export const spectrum: Animation<{ peaks: number[] }> = {
  first: { peaks: [] },
  draw: ({ t, peaks }, { isMoving, seed, columns }) => {
    const phase = t * FRAME_SECONDS + seed * SECONDS_PER_SEED
    const { pixels, peaks: next } = spectrumFrame(phase, isMoving, peaks, columns)
    return { cells: cellsOf(pixels), next: { peaks: next } }
  },
}

const TURNS_PER_SECOND = 0.55
const RADIANS_PER_FRAME = FRAME_SECONDS * TURNS_PER_SECOND * 2 * Math.PI

export const vinyl: Animation<object> = {
  first: {},
  draw: ({ t }, { isMoving }) => ({ cells: cellsOf(vinylFrame(t * RADIANS_PER_FRAME, isMoving)), next: {} }),
}
