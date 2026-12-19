import { Text } from 'ink'
import { useEffect, useState } from 'react'

import { FRAME_MS } from '../core/art/animations.ts'
import type { Animation, Clocked } from '../core/art/animations.ts'
import type { Run } from '../core/art/frames.ts'

const channels = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)).join(';')

const painted = ({ text, color, backgroundColor }: Run) =>
  `\x1b[38;2;${channels(color)};48;2;${channels(backgroundColor)}m${text}`

/** One string for the whole picture: an element for every run of colour costs several times as much to draw. */
const paint = (rows: Run[][]) => rows.map(runs => `${runs.map(painted).join('')}\x1b[39;49m`).join('\n')

type Props<S extends object> = { animation: Animation<S>; isMoving: boolean; seed: number; columns: number }

export const Animated = <S extends object>({ animation, isMoving, seed, columns }: Props<S>) => {
  const [state, setState] = useState<Clocked<S>>({ ...animation.first, t: 0 })

  useEffect(() => {
    if (!isMoving) return
    const step = (now: Clocked<S>) => ({ ...animation.draw(now, { isMoving, seed, columns }).next, t: now.t + 1 })
    const timer = setInterval(() => setState(step), FRAME_MS)
    return () => clearInterval(timer)
  }, [animation, isMoving, seed, columns])

  return <Text>{paint(animation.draw(state, { isMoving, seed, columns }).cells)}</Text>
}
