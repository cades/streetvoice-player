import type { ClientModule } from 'claude-code'

import { spectrum } from '../../core/art/animations.ts'
import { animate } from './animate.tsx'
import type { ArtProps } from './animate.tsx'

const Spectrum: ClientModule<ArtProps, { t: number; peaks: number[] }> = (props, surface) =>
  animate(props, surface, spectrum)

export default Spectrum
