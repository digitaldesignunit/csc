'use client'

/**
 * The two sentences under the heading of the home page (release 0.6.4.8, items 34 to 40). The first line is typed
 * character by character when the page is opened, while its word "thing" rotates through a few building words and
 * then settles on "thing" again; once the first line is complete, the second line fades in as a whole.
 *
 * The text is the maintainer's: "every thing" is two words on purpose. The final text is what the server
 * renders, what a screen reader reads (once: the animated copy is `aria-hidden`) and what stays on the page.
 * The animation is a courtesy of the first visit in a browser tab: later visits in the same tab, and
 * `prefers-reduced-motion`, show the final text at once, without the rotation.
 *
 * Each sentence is two parts that do not break inside (`whitespace-nowrap`), with a normal space between: "We
 * believe that every thing" + "deserves a second chance.", and "Find, record, inspect and reuse" + "building
 * components in your designs.". The width of the paragraph decides (a container query, so an open sidebar counts).
 * From 37rem (592 px, the paragraph of a 640 px window) each sentence is one row in the same size; the longest
 * rows need 524 px (with "component") and 587 px. Below it a `<br>` always breaks each sentence between its parts,
 * and the first sentence is larger than the second (22 to 16 px): its two parts are equally long, and at this ratio
 * the longest row of both sentences ends at the same edge. On a narrow phone the sizes follow the width (`cqi`):
 * "We believe that every component" is 15.8 em and "building components in your designs." 17.7 em wide, so 6.2cqi
 * and 5.6cqi always fit. So the breaks do not depend on the word on show, and nothing jumps while the word rotates.
 * The same classes are used by the typed copy, the invisible reserved copy and the final text.
 *
 * While the first line is typed, its whole final text is laid out and the characters not typed yet are
 * `invisible`, and the second line is there with opacity 0, so the lines do not re-wrap and the height of the
 * paragraph is the final one from the first paint. Only the rotating word changes the width of its line; its box
 * follows the width with a short transition. An invisible copy with the longest word ("component") shares the grid
 * cell of the text as a guard: the paragraph is as high as the highest of them (with the fixed breaks above, both
 * are the same height at every width).
 *
 * Before the script runs the text is hidden by `globals.css` (`[data-home-tagline]`) so the final text is not
 * painted and then taken away; the rules show it at once in a `<noscript>` (`StillDiceNoscript`), under
 * `prefers-reduced-motion`, and after 1.5 s in any case. That 1.5 s is the one clock: when the page hydrates
 * after it, the text has been shown by CSS and is left alone (same rule as `HomeLogo`). No inline script
 * (CSP), no package.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

const A = 'We believe that every '
const WORD = 'thing'
const B = 'deserves a second chance.' // the second part of the first line, after a space
const C = 'Find, record, inspect and reuse'
const D = 'building components in your designs.' // the second part of the second line, after a space
const WORDS = ['thing', 'component', 'beam', 'slab', 'column', 'rubble', 'stone', 'wall', 'panel', 'truss']
const LONGEST = WORDS.reduce((a, w) => (w.length > a.length ? w : a), WORD)

const TYPE_MS = 35      // per character of the first line
const LINE2_MS = 600    // fade in of the second line, from the moment the first line is complete
const SHOW_MS = 520     // per rotating word: fade in, hold, fade out (400 in item 34)
const FADE_MS = 130     // each fade of the rotating word
const HOLD_MS = SHOW_MS - 2 * FADE_MS // a word complete on show: "thing" for this long, then its first fade out
const SETTLE_MS = 1200  // the rotation stops this long after the second line is in
const SEEN = 'csc-home-tagline-seen' // sessionStorage: the animation ran to the end in this tab

const SLOT_START = A.length
const SLOT_END = SLOT_START + WORD.length
const LINE1 = SLOT_END + 1 + B.length // characters of the first line (the space between the parts included)

type Phase = 'wait' | 'type' | 'done'

/** The typed and the not yet typed part of a text that starts at position `start` of the first line. */
function split(text: string, start: number, n: number): [string, string] {
  const k = Math.max(0, Math.min(text.length, n - start))
  return [text.slice(0, k), text.slice(k)]
}

/** A random word of the list, never the one before it. */
function nextWord(prev: string): string {
  const rest = WORDS.filter((w) => w !== prev)
  return rest[Math.floor(Math.random() * rest.length)]
}

// The two sentences and the break between the parts of each (see above); `@min-[37rem]` is the width of the paragraph
const SENTENCE1 = 'block text-[min(1.375rem,6.2cqi)] leading-[1.3] @min-[37rem]:text-lg @min-[37rem]:leading-7'
const SENTENCE2 = 'mt-1.5 block text-[min(1rem,5.6cqi)] leading-normal @min-[37rem]:mt-0 @min-[37rem]:text-lg @min-[37rem]:leading-7'
const PART = 'whitespace-nowrap'
const BREAK = <br className="@min-[37rem]:hidden" />
const LINE2 = <><span className={PART}>{C}</span>{' '}{BREAK}<span className={PART}>{D}</span></>

function text(word: string) {
  return (
    <>
      <span className={SENTENCE1}>
        <span className={PART}>{A}{word}</span>{' '}{BREAK}<span className={PART}>{B}</span>
      </span>{' '}
      <span className={SENTENCE2}>{LINE2}</span>
    </>
  )
}
const FINAL = text(WORD)
const CELL = { gridArea: '1 / 1' } as const

export default function HomeTagline() {
  const [phase, setPhase] = useState<Phase>('wait')
  const [n, setN] = useState(0)             // characters of the first line typed
  const [line2, setLine2] = useState(false) // the second line is faded in
  const [word, setWord] = useState(WORD)
  const [shown, setShown] = useState(true)
  const [width, setWidth] = useState<number | undefined>(undefined)
  const box = useRef<HTMLParagraphElement | null>(null)
  const wordBox = useRef<HTMLSpanElement | null>(null)

  // Before the first paint of the client: the final text at once, or the start of the animation
  useLayoutEffect(() => {
    // CSS has shown the text already (1.5 s after the first paint, or under reduced motion): leave it alone
    if (box.current && getComputedStyle(box.current).visibility === 'visible') {
      setPhase('done')
      return
    }
    let seen = false
    try { seen = window.sessionStorage.getItem(SEEN) === '1' } catch { /* storage blocked: animate */ }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setPhase(reduced || seen ? 'done' : 'type')
  }, [])

  useEffect(() => {
    if (phase !== 'type') return
    const timers = new Set<number>()
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => { timers.delete(id); fn() }, ms)
      timers.add(id)
    }
    let cancelled = false
    let settleAt: number | null = null // when the rotation may stop (known once the first line is complete)
    let rotating = false
    let current = WORD

    const finish = () => {
      try { window.sessionStorage.setItem(SEEN, '1') } catch { /* storage blocked */ }
      setPhase('done')
    }
    const step = () => {
      if (cancelled) return
      if (settleAt !== null && Date.now() >= settleAt) {
        // settle on "thing": the word on show has just faded out, so "thing" fades in whether or not it is the same word
        current = WORD
        setWord(WORD)
        setShown(true)
        later(finish, FADE_MS)
        return
      }
      current = nextWord(current)
      setWord(current)
      setShown(true)
      later(() => setShown(false), SHOW_MS - FADE_MS)
      later(step, SHOW_MS)
    }
    const startRotation = () => {
      rotating = true
      // "thing" is on show complete (its box is made with opacity 1) for one hold, then it fades out and the next follows
      later(() => {
        setShown(false)
        later(step, FADE_MS)
      }, HOLD_MS)
    }

    // The characters follow the clock, not the number of ticks: a busy page (the 3D background draws in the
    // same thread) delays ticks, and the typing then jumps ahead instead of running late.
    const startedAt = performance.now()
    const clock = window.setInterval(() => {
      const i = Math.min(LINE1, Math.floor((performance.now() - startedAt) / TYPE_MS) + 1)
      setN(i)
      if (i >= SLOT_END && !rotating) startRotation()
      if (i >= LINE1) {
        window.clearInterval(clock)
        setLine2(true)
        settleAt = Date.now() + LINE2_MS + SETTLE_MS
      }
    }, TYPE_MS)

    return () => {
      cancelled = true
      window.clearInterval(clock)
      timers.forEach((id) => window.clearTimeout(id))
    }
  }, [phase])

  // The box of the rotating word takes the width of the word that is in it (measured, then transitioned)
  useLayoutEffect(() => {
    if (phase === 'type' && n >= SLOT_END && wordBox.current) setWidth(wordBox.current.offsetWidth)
  }, [phase, n >= SLOT_END, word]) // eslint-disable-line react-hooks/exhaustive-deps

  const [aV, aH] = split(A, 0, n)
  const [bV, bH] = split(B, SLOT_END + 1, n)
  const typedWord = Math.max(0, n - SLOT_START)

  return (
    <p ref={box} className="@container text-muted-foreground" data-home-tagline data-phase={phase}>
      {phase === 'done' ? FINAL : (
        <span className="grid">
          <span aria-hidden="true" className="invisible" style={CELL}>{text(LONGEST)}</span>
          {phase === 'wait' ? <span style={CELL}>{FINAL}</span> : (
            <span style={CELL}>
              <span className="sr-only">{FINAL}</span>
              <span aria-hidden="true">
                <span className={SENTENCE1}>
                  <span className={PART}>
                    {aV}<span className="invisible">{aH}</span>
                    {n < SLOT_END ? (
                      <>{WORD.slice(0, typedWord)}<span className="invisible">{WORD.slice(typedWord)}</span></>
                    ) : (
                      <span
                        className="inline-block whitespace-nowrap"
                        style={{ width, transition: `width ${FADE_MS}ms ease-out` }}
                      >
                        <span
                          ref={wordBox}
                          className="inline-block"
                          style={{ opacity: shown ? 1 : 0, transition: `opacity ${FADE_MS}ms ease-out` }}
                        >
                          {word}
                        </span>
                      </span>
                    )}
                  </span>{' '}{BREAK}
                  <span className={PART}>{bV}<span className="invisible">{bH}</span></span>
                </span>
                <span className={SENTENCE2} style={{ opacity: line2 ? 1 : 0, transition: `opacity ${LINE2_MS}ms ease-out` }}>
                  {LINE2}
                </span>
              </span>
            </span>
          )}
        </span>
      )}
    </p>
  )
}
