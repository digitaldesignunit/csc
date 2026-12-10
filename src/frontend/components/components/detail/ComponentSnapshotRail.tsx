'use client'

/**
 * The snapshot rail (decision 8.208 d): the only snapshot element of the page. v0 ... vN
 * as small markers on a thin line, the one on screen filled in the action
 * colour, the date and the state in a tooltip on hover or focus. No inner
 * scroll at any width: the rail measures itself and shows as many markers as
 * fit. When not all fit, the rest collapse into one "+N" marker per gap that
 * opens Details; the first, the last, the one on screen and the current one are
 * always shown. The marker states stay on the markers that are shown:
 *   - awaiting moderation: dashed marker with a clock;
 *   - corrected or withdrawn: hollow marker, struck through;
 *   - geometry failed: a warning triangle.
 * A state that sits on a hidden marker is still named in the caption. The
 * caption sits at the right of the markers, in the longest of three forms that
 * leaves every marker its room: "v1 . 14.04.2026 . current . 1 awaiting
 * moderation", then without the date, then "v1 . current . 1 awaiting" (the
 * short forms carry the full text for screen readers and as a title). Only
 * when even the short form does not fit does it go to a second line. "Details" opens, in place under the rail, the
 * snapshot rows.
 */
import { useId, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, Clock, TriangleAlert } from 'lucide-react'

import type { SnapshotSummaryItem } from '@/generated/SnapshotModels'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { pickVisible } from '@/lib/snapshotRailPick'
import ComponentSnapshotRows from './ComponentSnapshotRows'
import { snapshotRows } from './snapshotRows'

type RowRef = { id: string; current: boolean }

// widths in px used to decide how many markers fit (a marker with its connector)
const SLOT = 56
const SLOT_PHONE = 56
const PAD = 24            // the horizontal padding of the rail
const GAP = 12
const LABEL = 70          // "Snapshots"
const DETAILS = 78        // the Details button
const LABEL_MIN_WIDTH = 420

type CaptionForm = 'full' | 'nodate' | 'short'
const CAPTION_FORMS: CaptionForm[] = ['full', 'nodate', 'short']

function stateNotes(row: SnapshotSummaryItem): string[] {
  const notes: string[] = []
  if (row.status === 'pending' && !row.is_current) notes.push('Awaiting moderation; the current snapshot stays until this one is published.')
  if (row.status === 'withdrawn') notes.push('Withdrawn.')
  if (row.status === 'rejected') notes.push('Rejected in moderation.')
  if (row.superseded_by) notes.push('Corrected by a later snapshot.')
  if (row.geometry_failed) notes.push('The geometry of this snapshot could not be processed.')
  return notes
}

export default function ComponentSnapshotRail({ snapshots, activeSnapshotId, viewingVersion, hrefFor }: {
  snapshots: SnapshotSummaryItem[]
  activeSnapshotId: string
  viewingVersion: number
  hrefFor: (row: RowRef) => string
}) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const navRef = useRef<HTMLElement | null>(null)
  const captionRefs = useRef<(HTMLSpanElement | null)[]>([])
  const [width, setWidth] = useState(0)
  const [captionWidths, setCaptionWidths] = useState<number[]>([0, 0, 0])
  const rows = snapshotRows(snapshots, activeSnapshotId).reverse() // oldest first
  const byId = new Map(snapshots.map((row) => [row._id, row]))
  const viewing = rows.find((row) => row.viewing)
  const pendingCount = snapshots.filter((row) => row.status === 'pending' && !row.is_current).length

  useLayoutEffect(() => {
    const node = navRef.current
    if (!node) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(node)
    setWidth(node.clientWidth)
    return () => observer.disconnect()
  }, [])
  const showLabel = width === 0 || width >= LABEL_MIN_WIDTH
  const captionKey = `${viewing?.version}|${viewing?.date}|${viewing?.current}|${pendingCount}|${showLabel}`
  useLayoutEffect(() => {
    setCaptionWidths(CAPTION_FORMS.map((_, index) => captionRefs.current[index]?.offsetWidth ?? 0))
  }, [captionKey])

  if (rows.length === 0) {
    return <p className="ds-t-small ds-muted px-1">Snapshot v{viewingVersion}</p>
  }

  const phone = width > 0 && width < 560
  const slot = phone ? SLOT_PHONE : SLOT
  const fixed = PAD + (showLabel ? LABEL + GAP : 0) + DETAILS + GAP
  const needed = rows.length * slot
  // the caption goes beside the markers, in the longest form that leaves every marker its room
  const fitting = width === 0
    ? 0
    : CAPTION_FORMS.findIndex((_, index) => width - fixed - (captionWidths[index] + GAP) >= needed)
  const captionInline = width === 0 || fitting >= 0
  const inlineForm: CaptionForm = CAPTION_FORMS[Math.max(0, fitting)]
  // on a second line: the longest form that fits that line, else the short one (which may wrap)
  const lineFit = CAPTION_FORMS.findIndex((_, index) => captionWidths[index] <= width - PAD)
  const lineForm: CaptionForm = CAPTION_FORMS[lineFit >= 0 ? lineFit : CAPTION_FORMS.length - 1]
  const space = width - fixed - (captionInline && width > 0 ? captionWidths[CAPTION_FORMS.indexOf(inlineForm)] + GAP : 0)
  const slots = width === 0 ? rows.length : Math.max(1, Math.floor(space / slot))

  const required = [0, rows.length - 1, rows.findIndex((row) => row.viewing), rows.findIndex((row) => row.current)]
  const visible = pickVisible(rows.length, required, Math.max(0, rows.findIndex((row) => row.viewing)), slots)

  const captionFor = (form: CaptionForm) => {
    const body = (
      <>
        {!showLabel && <span className="font-semibold text-[var(--ds-text)]">Snapshots </span>}
        {viewing ? <>v{viewing.version}{form === 'full' ? <> &middot; {viewing.date}</> : null}{viewing.current ? <> &middot; <span className="font-semibold text-[var(--ds-text)]">current</span></> : null}</> : null}
        {pendingCount > 0 && (
          <>{viewing ? <> &middot; </> : null}<span className="font-semibold text-[var(--ds-warn-text)]">{pendingCount} awaiting{form === 'short' ? '' : ' moderation'}</span></>
        )}
      </>
    )
    if (form === 'full') return body
    // a short form: the full text for screen readers and as a title
    const fullText = `${viewing ? `Snapshot v${viewing.version}, ${viewing.date}${viewing.current ? ', current' : ''}` : ''}${pendingCount > 0 ? `${viewing ? '; ' : ''}${pendingCount} awaiting moderation` : ''}`
    return (
      <span title={fullText}>
        <span aria-hidden>{body}</span>
        <span className="sr-only">{fullText}</span>
      </span>
    )
  }

  const items: React.ReactNode[] = []
  rows.forEach((row, index) => {
    if (!visible.has(index)) {
      if (index > 0 && !visible.has(index - 1)) return // the gap already has its marker
      let end = index
      while (end + 1 < rows.length && !visible.has(end + 1)) end += 1
      const hidden = rows.slice(index, end + 1)
      const hiddenNotes = hidden.flatMap((hiddenRow) => {
        const source = byId.get(hiddenRow.id)
        return source ? stateNotes(source).map((note) => `v${hiddenRow.version}: ${note}`) : []
      })
      items.push(
        <li key={`gap-${index}`} className="flex items-center">
          {index > 0 && <span className="mx-0.5 h-px w-3 shrink-0 bg-[var(--ds-border)] sm:w-5" aria-hidden />}
          <Tooltip>
            <TooltipTrigger asChild>
              <button type="button" aria-expanded={open} aria-controls={panelId}
                aria-label={`${hidden.length} more snapshot${hidden.length > 1 ? 's' : ''} (v${hidden[0].version}${hidden.length > 1 ? ` to v${hidden[hidden.length - 1].version}` : ''}); open the details`}
                onClick={() => setOpen(true)}
                className="ds-t-caption inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full border border-dashed border-[var(--ds-control-border)] px-1.5 font-semibold hover:bg-[var(--ds-sunken)] max-sm:h-9 max-sm:min-w-9">
                +{hidden.length}
              </button>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-64">
              <p>{hidden.length} more: v{hidden[0].version}{hidden.length > 1 ? ` to v${hidden[hidden.length - 1].version}` : ''}. Open Details to list them.</p>
              {hiddenNotes.map((note) => <p key={note}>{note}</p>)}
            </TooltipContent>
          </Tooltip>
        </li>,
      )
      return
    }
    const source = byId.get(row.id)
    const notes = source ? stateNotes(source) : []
    const pending = !!source && source.status === 'pending' && !source.is_current
    const hollow = !!source && (source.status === 'withdrawn' || source.status === 'rejected' || !!source.superseded_by)
    const failed = !!source?.geometry_failed
    items.push(
      <li key={row.id} className="flex items-center">
        {index > 0 && <span className="mx-0.5 h-px w-3 shrink-0 bg-[var(--ds-border)] sm:w-5" aria-hidden />}
        <Tooltip>
          <TooltipTrigger asChild>
            <Link href={hrefFor(row)}
              aria-current={row.viewing ? 'true' : undefined}
              aria-label={`Snapshot v${row.version}, ${row.date}${row.current ? ', current' : ''}${notes.length ? `. ${notes.join(' ')}` : ''}`}
              className={cn(
                'ds-t-caption inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-1 rounded-full border px-1.5 font-semibold max-sm:h-9 max-sm:min-w-9',
                row.viewing
                  ? 'border-transparent bg-[var(--ds-accent)] text-[var(--ds-on-accent)]'
                  : 'border-[var(--ds-control-border)] hover:bg-[var(--ds-sunken)]',
                pending && 'border-dashed',
                hollow && !row.viewing && 'bg-transparent text-[var(--ds-text-muted)]',
                hollow && 'line-through decoration-2',
              )}>
              {pending && <Clock className="h-3 w-3" aria-hidden />}
              v{row.version}
              {failed && <TriangleAlert className="h-3 w-3 text-[var(--ds-warn-text)]" aria-hidden />}
            </Link>
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-64">
            <p>v{row.version}, {row.date}{row.current ? ', current' : ''}{row.status !== 'published' ? `, ${row.status}` : ''}</p>
            {notes.map((note) => <p key={note}>{note}</p>)}
          </TooltipContent>
        </Tooltip>
      </li>,
    )
  })

  return (
    <div className="rounded-[var(--ds-r-ctl)] bg-card">
      <nav ref={navRef} aria-label="Snapshots" className="relative flex h-10 items-center gap-3 px-3 max-sm:h-11">
        {showLabel && <span className="ds-t-small shrink-0 font-semibold">Snapshots</span>}
        <ol className="flex min-w-0 flex-1 items-center overflow-hidden py-1">{items}</ol>
        {captionInline && <span className="ds-t-small ds-muted shrink-0 whitespace-nowrap">{captionFor(inlineForm)}</span>}
        <Button type="button" variant="ghost" aria-expanded={open} aria-controls={panelId}
          className="ds-t-small h-8 shrink-0 gap-1 px-2 max-sm:h-9"
          onClick={() => setOpen((value) => !value)}>
          Details
          <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} aria-hidden />
        </Button>
        {/* the caption, set unseen at its natural width, to decide where it goes */}
        {CAPTION_FORMS.map((form, index) => (
          <span key={form} ref={(node) => { captionRefs.current[index] = node }} aria-hidden
            className="ds-t-small pointer-events-none invisible absolute left-0 top-0 whitespace-nowrap">{captionFor(form)}</span>
        ))}
      </nav>
      {!captionInline && (
        <p className="ds-t-small ds-muted px-3 pb-2">{captionFor(lineForm)}</p>
      )}
      {open && (
        <div id={panelId} role="region" aria-label="Snapshot details" className="border-t border-[var(--ds-border)] p-3">
          <ComponentSnapshotRows snapshots={snapshots} activeSnapshotId={activeSnapshotId}
            hrefFor={(row) => hrefFor({ id: row._id, current: row.is_current })} />
        </div>
      )}
    </div>
  )
}
