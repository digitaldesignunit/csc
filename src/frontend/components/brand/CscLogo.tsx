/**
 * The CSC logo in one place (release 0.6.4.8, item f). Every use of the mark
 * on the site goes through this component, so a change of logo is a change of
 * this file and of `public/logo/`. The files come from the design system
 * (`design-system/`) through `scripts/build-logo-assets.mjs`. The name is not
 * part of these files: on the site it is real text in the site's font (Inter),
 * set by the place that shows the logo.
 *
 *  - `dice`: the two-dice logo (sidebar header, home page)
 *  - `cube`: the simple logo, one die (collapsed sidebar, sign-in page)
 *
 * Four files, a light and a dark one for each colour scheme (decision 8.209),
 * are all in the markup and three are hidden by CSS (the `dark` class of
 * next-themes, `data-scheme` of <html>), so there is no flash and no wait for
 * the theme. The display classes come last in `cn()`: a caller cannot show two
 * files.
 */
import type { CSSProperties } from 'react'
import { cn, resolveStatic } from '@/lib/utils'

export type CscLogoVariant = 'dice' | 'cube'

/** The size of each file in its own units (the viewBox), for the aspect ratio. */
const SIZE: Record<CscLogoVariant, { width: number; height: number }> = {
  dice: { width: 243, height: 250 },
  cube: { width: 161, height: 175 },
}

/** Each file and the classes that show it: DDU light, DDU dark, CSC light, CSC dark. */
const FILES = [
  { file: 'ddu-light', show: 'dark:hidden csc:hidden' },
  { file: 'ddu-dark', show: 'hidden dark:block csc:hidden' },
  { file: 'light', show: 'hidden csc:block csc:dark:hidden' },
  { file: 'dark', show: 'hidden csc:dark:block' },
]

export default function CscLogo({
  variant,
  alt = '',
  className,
  style,
}: {
  variant: CscLogoVariant
  /** Empty when the name is written next to the logo; the name when it stands alone. */
  alt?: string
  /** Set the height (`h-16`); the width follows. */
  className?: string
  /** For a size that is not a class (the home page sizes its logo in em). */
  style?: CSSProperties
}) {
  const { width, height } = SIZE[variant]
  const common = { width, height, alt, draggable: false } as const
  return (
    <>
      {FILES.map(({ file, show }) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={file} {...common} src={resolveStatic(`/logo/csc-${variant}-${file}.svg`)} style={style} className={cn('w-auto max-w-none', className, show)} />
      ))}
    </>
  )
}
