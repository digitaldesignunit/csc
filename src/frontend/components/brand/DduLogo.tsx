/**
 * The mark of the Digital Design Unit (DDU), black or white by theme: the
 * sidebar header and the footer. 500 x 159 px files; set the height, the width
 * follows. The display classes come last in `cn()`, so a caller cannot show
 * both files at once.
 */
import { cn, resolveStatic } from '@/lib/utils'

export default function DduLogo({ alt = '', className }: { alt?: string; className?: string }) {
  const common = { width: 500, height: 159, alt, draggable: false } as const
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img {...common} src={resolveStatic('/logo/ddu_logo_black.png')} className={cn('w-auto max-w-none object-contain', className, 'dark:hidden')} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img {...common} src={resolveStatic('/logo/ddu_logo_white.png')} className={cn('w-auto max-w-none object-contain', className, 'hidden dark:inline-block')} />
    </>
  )
}
