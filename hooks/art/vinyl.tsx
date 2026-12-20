import type { ClientModule } from 'claude-code'

import { vinyl } from '../../core/art/animations.ts'
import { animate } from './animate.tsx'
import type { ArtProps } from './animate.tsx'

const Vinyl: ClientModule<ArtProps, { t: number }> = (props, surface) => animate(props, surface, vinyl)

export default Vinyl
