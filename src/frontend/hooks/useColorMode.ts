'use client'

import { useTheme } from 'next-themes'

import type { ColorMode } from '@/lib/mapColors'

/** Light or dark as the page shows it: the choice, with "System" resolved. */
export function useColorMode(): ColorMode {
  return useTheme().resolvedTheme === 'dark' ? 'dark' : 'light'
}
