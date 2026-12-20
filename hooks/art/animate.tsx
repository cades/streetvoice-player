import type { ClientSurface, RenderElement } from 'claude-code'

import { FRAME_MS } from '../../core/art/animations.ts'
import type { Animation, Clocked } from '../../core/art/animations.ts'

export type ArtProps = { isPlaying: boolean; seed: number }

type Draw<S extends object> = (state: Clocked<S>, isMoving: boolean) => ReturnType<Animation<S>['draw']>

// Per instance: the draw that saw the newest props, and how to stop its timer.
const draws = new WeakMap<object, unknown>()
const timers = new WeakMap<object, () => void>()

/**
 * Draws one frame, and keeps a timer stepping the frames only while a song plays in a window
 * that has the focus and the viewer has not asked for less motion. Otherwise the frame holds.
 */
export function animate<S extends object>(
  props: ArtProps,
  surface: ClientSurface<Clocked<S>>,
  animation: Animation<S>,
): RenderElement {
  const draw: Draw<S> = (state, isMoving) => animation.draw(state, { isMoving, seed: props.seed })
  const isMoving = props.isPlaying && surface.isWindowFocused && !surface.isMotionReduced
  const stateOf = () => surface.state ?? { ...animation.first, t: 0 }
  draws.set(surface, draw)

  const stop = timers.get(surface)
  if (isMoving && stop === undefined) {
    const tick = () => {
      const now = stateOf()
      const latest = (draws.get(surface) as Draw<S> | undefined) ?? draw
      surface.setState({ ...latest(now, true).next, t: now.t + 1 })
    }
    timers.set(surface, surface.every(FRAME_MS, tick))
  } else if (!isMoving && stop !== undefined) {
    stop()
    timers.delete(surface)
  }

  const { Box, Text } = surface.elements
  return (
    <Box flexDirection="column">
      {draw(stateOf(), isMoving).cells.map(runs => (
        <Text>
          {runs.map(({ text, color, backgroundColor }) => (
            <Text color={color} backgroundColor={backgroundColor}>
              {text}
            </Text>
          ))}
        </Text>
      ))}
    </Box>
  )
}
