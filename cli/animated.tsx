import { Box, Text, Transform, measureElement, useStdout } from 'ink'
import type { DOMElement } from 'ink'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'

import { FRAME_MS } from '../core/art/animations.ts'
import type { Animation, Clocked } from '../core/art/animations.ts'
import type { Run } from '../core/art/frames.ts'

type Picture = {
  /** Asks Ink where it has put the picture. */
  locate: () => { x: number; y: number } | undefined
  place: { x: number; y: number } | undefined
  rows: string[]
  rowsOnScreen: string[]
  isMoving: boolean
  step: () => void
  write: (text: string) => void
}

const START_SYNC = '\x1b[?2026h'
const END_SYNC = '\x1b[?2026l'
const SAVE_CURSOR = '\x1b7'
const RESTORE_CURSOR = '\x1b8'
const moveTo = (x: number, y: number) => `\x1b[${y + 1};${x + 1}H`

const channels = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)).join(';')

const paintRun = ({ text, color, backgroundColor }: Run) =>
  `\x1b[38;2;${channels(color)};48;2;${channels(backgroundColor)}m${text}`

const paintRow = (runs: readonly Run[]) => `${runs.map(paintRun).join('')}\x1b[39;49m`

const blankRow = (runs: readonly Run[]) => runs.map(({ text }) => ' '.repeat(text.length)).join('')

const pictures = new Set<Picture>()
let clock: NodeJS.Timeout | undefined

const writeChangedRows = (picture: Picture) => {
  const { place, rows, rowsOnScreen, write } = picture
  if (place === undefined) return
  const changes = rows
    .map((row, index) => (row === rowsOnScreen[index] ? '' : moveTo(place.x, place.y + index) + row))
    .join('')
  picture.rowsOnScreen = rows
  if (changes !== '') write(START_SYNC + SAVE_CURSOR + changes + RESTORE_CURSOR + END_SYNC)
}

const tick = () => {
  for (const picture of pictures) if (picture.isMoving) picture.step()
  pictures.forEach(writeChangedRows)
}

const runClockWhileMoving = () => {
  if ([...pictures].some(({ isMoving }) => isMoving)) clock ??= setInterval(tick, FRAME_MS)
  else {
    clearInterval(clock)
    clock = undefined
  }
}

/**
 * Goes in Ink's `onRender` option. Ink skips cells that it believes are still on the screen, so the pictures are
 * written again after everything it writes. The microtask lets React add the pictures that are new first.
 */
export const repaint = () =>
  queueMicrotask(() => {
    for (const picture of pictures) {
      picture.place = picture.locate()
      picture.rowsOnScreen = []
      writeChangedRows(picture)
    }
  })

type Props<S extends object> = { animation: Animation<S>; isMoving: boolean; seed: number; columns: number }

/**
 * Pixel art that moves without Ink, which lays out and styles the whole screen again for every frame: that took
 * 29% of a processor core, and this takes 3%. Ink keeps the art's place and draws its newest frame whenever it draws
 * the screen; in between, the art writes itself over that place. So Ink has to fill the screen from its first row.
 */
export const Animated = <S extends object>({ animation, isMoving, seed, columns }: Props<S>) => {
  const { stdout } = useStdout()
  const box = useRef<DOMElement>(null)
  const [memory] = useState<{ state: Clocked<S> }>(() => ({ state: { ...animation.first, t: 0 } }))

  const { picture, blank } = useMemo(() => {
    const draw = () => animation.draw(memory.state, { isMoving, seed, columns })
    let { cells, next } = draw()
    const picture: Picture = {
      locate: () => (box.current === null ? undefined : measureElement(box.current)),
      place: undefined,
      rows: cells.map(paintRow),
      rowsOnScreen: [],
      isMoving,
      step: () => {
        memory.state = { ...next, t: memory.state.t + 1 }
        ;({ cells, next } = draw())
        picture.rows = cells.map(paintRow)
      },
      write: text => void stdout.write(text),
    }
    return { picture, blank: cells.map(blankRow).join('\n') }
  }, [stdout, memory, animation, isMoving, seed, columns])

  useLayoutEffect(() => {
    pictures.add(picture)
    runClockWhileMoving()
    return () => {
      pictures.delete(picture)
      runClockWhileMoving()
    }
  }, [picture])

  return (
    <Box ref={box} flexShrink={0}>
      <Transform transform={(_, row) => picture.rows[row] ?? ''}>
        <Text>{blank}</Text>
      </Transform>
    </Box>
  )
}
