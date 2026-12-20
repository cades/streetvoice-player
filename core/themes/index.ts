import type { ThemeId } from '../types.ts'
import type { Theme } from './contract.ts'
import { recordShop } from './record-shop.tsx'
import { synthwave } from './synthwave.tsx'

export const THEMES: Record<ThemeId, Theme> = { synthwave, 'record-shop': recordShop }
