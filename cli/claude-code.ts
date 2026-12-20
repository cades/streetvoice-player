import type { Box, Text } from 'ink'
import type { ReactElement } from 'react'

import type { Button } from './elements.tsx'

// tsconfig.json puts these in the place of Claude Code's types, so that the themes check against this player's elements.
export type RenderElement = ReactElement
export type Elements = { terminal: { Box: typeof Box; Text: typeof Text; Button: Button } }
