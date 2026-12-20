import type { ClientModule } from 'claude-code'

import { sunset } from '../../core/art/animations.ts'
import { animate } from './animate.tsx'
import type { ArtProps } from './animate.tsx'

const Sunset: ClientModule<ArtProps, { t: number }> = (props, surface) => animate(props, surface, sunset)

export default Sunset
