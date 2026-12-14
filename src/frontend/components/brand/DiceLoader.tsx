'use client'

/**
 * The CSC dice loader (release 0.6.4.8, item f): the tumbling die of
 * `design-system/loader`, the custom element `<csc-dice-loader variant="tumble">`.
 * The wrapper is a status region with the accessible name "Loading"; with
 * `prefers-reduced-motion` it shows the die at rest with a slow fade, and it
 * takes its colours from the `--csc-*` variables (`app/globals.css`, per colour
 * scheme, light and dark). Use it for a whole page or a whole panel that waits, not inside a
 * button or a table row (those keep their small spinners).
 *
 * The element is defined on the client only, by importing its file as a module
 * of the app: the Content-Security-Policy (`'strict-dynamic'`) would not run a
 * `<script src>` that has no nonce, and a bundled chunk is loaded by Next with
 * it. Until the module has run, the wrapper holds the space.
 */
import { createElement, useEffect, type CSSProperties } from 'react'
import { cn } from '@/lib/utils'

// the viewBox of the tumble loader is 173 x 215 (width x height)
const RATIO = 215 / 173

export default function DiceLoader({
  size = 96,
  label = 'Loading',
  className,
}: {
  /** Width in px; the height follows. */
  size?: number
  /** The accessible name. */
  label?: string
  className?: string
}) {
  useEffect(() => {
    // a failed chunk load (a deploy while the tab is open) leaves the box empty, nothing more
    import('@/lib/vendor/csc-dice-loader.js').catch(() => {})
  }, [])
  const box: CSSProperties = { width: size, height: Math.round(size * RATIO) }
  return (
    // the wrapper is the status region and has its box from the first paint, so
    // nothing differs between the server markup and the element's upgrade
    <span role="status" aria-label={label} className={cn('inline-block shrink-0', className)} style={box}>
      {createElement('csc-dice-loader', {
        variant: 'tumble',
        'aria-hidden': 'true',
        style: { '--size': `${size}px` } as CSSProperties,
      })}
    </span>
  )
}

/** A centred loader for a page or panel that is still waiting. */
export function LoadingBlock({
  label,
  size = 88,
  className,
}: {
  /** A line under the die, and its accessible name; default "Loading". */
  label?: string
  size?: number
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-2 py-10 text-sm text-muted-foreground', className)}>
      <DiceLoader size={size} label={label ?? 'Loading'} />
      {label ? <p aria-hidden>{label}</p> : null}
    </div>
  )
}
