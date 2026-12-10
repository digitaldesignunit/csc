'use client'

/**
 * The logo of the home page (release 0.6.4.8, item f): the two dice with the
 * name to their right in two lines of real text (Inter, as the rest of the
 * site), as one heading. When the page opens the two dice play their drop-in
 * and one hop once, then stay still in the logo pose. The animation is the accepted element of the design system, used
 * unchanged: `<csc-dice-loader variant="pair">`, frozen at its own rest pose
 * (`rest()`) by its `t` attribute after that time.
 *
 * The box of the dice has its size from the first paint and stays empty until
 * the drop-in can start, so the still dice are not painted first and then
 * taken away (no layout shift). The still dice (the static file of `CscLogo`,
 * same box) show instead when the element has not started 1.5 s after the
 * page opened, when its file fails to load, with `prefers-reduced-motion`
 * (the element is not used at all: it would pulse) and without JavaScript.
 * The last two need no script: the rules in `globals.css` (`[data-home-dice]`)
 * show the still dice at once under `prefers-reduced-motion` and in a
 * `<noscript>` (`StillDiceNoscript`, outside the heading), and after 1.5 s in
 * any case unless the element is playing (so also when the page never
 * hydrates; an inline script would need the nonce). That 1.5 s is the one
 * clock: it runs from the first paint in CSS, and before the element starts
 * the component looks at what the CSS has done, so a page that hydrates late
 * never takes the still dice away to drop them in. The element is not a loading
 * state: it is hidden from assistive technology and has no status role; the
 * heading's name is its text.
 *
 * The dice are sized in `em`, so they follow the font size of this element
 * (`text-base` on a phone, `text-xl` from `sm`). The element's drawing area is
 * larger than the logo (284 x 319 units against 243 x 250, the hops go above
 * the dice), so it is placed over the static dice with the same scale and
 * overflows their box without taking space.
 */
import { createElement, useEffect, useRef, useState, type CSSProperties } from 'react'
import CscLogo from '@/components/brand/CscLogo'

const DICE_H = 4.8                   // em: the height of the dice
const DICE_W = (DICE_H * 243) / 250  // the file is 243 x 250 units
const UNIT = DICE_H / 250            // em per unit of the file
const AREA = { x: -106, y: -223, w: 284 } // the element's viewBox (x, y, width), in the same units as the file
const FILE = { x: -86, y: -158 }          // the file's viewBox origin

/** The element of the design system: `rest()` is the time of its rest pose, `elapsed` its own clock in ms. */
type DiceElement = HTMLElement & { rest?: () => number; elapsed?: number }

const FREEZE_EARLY = 250 // ms before `rest()`: the dice stand still from the end of the first hop, long before this
const GAP = 0.9          // em: between the dice and the name, about one letter of the heading

// wait: the box is empty (server render, until the element is ready); play: the element draws;
// still: the static dice
type Phase = 'wait' | 'play' | 'still'

/** The still dice are shown when the visible one of the two files (light or dark) has been made visible. */
function stillShown(box: HTMLElement | null): boolean {
  const img = Array.from(box?.querySelectorAll('img') ?? []).find((i) => i.offsetParent !== null)
  return Boolean(img) && getComputedStyle(img as HTMLImageElement).visibility === 'visible'
}

/** For the page without JavaScript: the still dice (and the tagline of the home page) at once. Put it beside the heading, not in it (its text would be part of the heading's text). */
export function StillDiceNoscript() {
  return <noscript><style>{'[data-home-dice] img, [data-home-tagline][data-phase] { visibility: visible; animation: none; }'}</style></noscript>
}

export default function HomeLogo() {
  const [phase, setPhase] = useState<Phase>('wait')
  const playing = phase === 'play'
  const box = useRef<HTMLSpanElement | null>(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || stillShown(box.current)) {
      setPhase('still')
      return
    }
    let cancelled = false
    // too late is as good as never: when the CSS has already shown the still dice (1.5 s after the first
    // paint), the dice do not drop in on a page that has been standing for seconds
    import('@/lib/vendor/csc-dice-loader.js')
      .then(() => { if (!cancelled) setPhase(stillShown(box.current) ? 'still' : 'play') })
      .catch(() => { if (!cancelled) setPhase('still') }) // a failed chunk load leaves the still dice
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!playing) return
    const node = box.current?.querySelector<DiceElement>('csc-dice-loader')
    if (!node) return
    // After the drop-in and one hop, show the rest pose of the element for good. The element runs on its
    // own clock (`elapsed`, advanced each frame), so that clock is watched, not a timer of ours: a late
    // frame cannot let the second hop begin. The pose at `rest()` is the logo pose, and the dice already
    // stand in it for the last 700 ms before that, so freezing a little early shows the same picture.
    const rest = node.rest?.() ?? 2679
    const freeze = () => node.setAttribute('t', String(rest))
    if (typeof node.elapsed !== 'number') { // not the element we know: fall back to a plain timer
      const timer = window.setTimeout(freeze, rest - FREEZE_EARLY)
      return () => window.clearTimeout(timer)
    }
    let frame = 0
    const watch = () => {
      if ((node.elapsed ?? 0) >= rest - FREEZE_EARLY) return freeze()
      frame = requestAnimationFrame(watch)
    }
    frame = requestAnimationFrame(watch)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  const area: CSSProperties = {
    position: 'absolute',
    left: `${(AREA.x - FILE.x) * UNIT}em`,
    top: `${(AREA.y - FILE.y) * UNIT}em`,
    '--size': `${AREA.w * UNIT}em`,
  } as CSSProperties

  return (
    <span className="flex items-center text-base sm:text-xl" style={{ gap: `${GAP}em` }}>
      <span ref={box} data-home-dice data-phase={phase} className="relative block shrink-0" style={{ width: `${DICE_W}em`, height: `${DICE_H}em` }}>
        <CscLogo variant="dice" style={{ height: `${DICE_H}em` }} />
        {playing
          ? createElement('csc-dice-loader', {
              variant: 'pair',
              role: 'presentation',
              'aria-hidden': 'true',
              'aria-label': '',
              style: area,
            })
          : null}
      </span>
      {/* the name in two lines, real text in the font of the site; it is the name of the heading */}
      <span className="text-2xl font-bold leading-tight sm:text-3xl">
        <span className="block">Catalog of </span>
        <span className="block">Second Chances</span>
      </span>
    </span>
  )
}
