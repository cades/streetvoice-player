import { Box, Text } from 'ink'
import type { ReactNode } from 'react'

import type { Ui } from '../core/themes/contract.ts'
import { THEMES } from '../core/themes/index.ts'
import type { ThemeId } from '../core/types.ts'

type ButtonProps = { plain?: boolean; hotkey?: string; label: string; onPress: () => void; children?: ReactNode }

export type Button = (props: ButtonProps) => ReactNode

/** Draws like Claude Code's Button, with the hotkey in front. The keys themselves are in keys.ts. */
const buttonIn = (hotkeyColor: string): Button => ({ hotkey, children }) =>
  hotkey === undefined ? (
    children
  ) : (
    <Box>
      <Text color={hotkeyColor}>{`${hotkey}: `}</Text>
      {children}
    </Box>
  )

const uiOf = (id: ThemeId): Ui => ({ Box, Text, Button: buttonIn(THEMES[id].palette.dim) })

export const UI: Record<ThemeId, Ui> = { synthwave: uiOf('synthwave'), 'record-shop': uiOf('record-shop') }
