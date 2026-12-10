'use client'

/**
 * The viewer controls on the canvas (decision 8.208 c), following the theme:
 * light pills with ink text on the light canvas, dark pills on the dark one. The
 * active segment and the open Overlay button use the action colour. From 640 px:
 * the detail switches bottom left, orientation and Overlay top right beside the
 * viewer's own buttons, Overlay opening as a side sheet over the canvas. Below
 * 640 px: one "View" button that opens a bottom sheet with all of it.
 */
import { useId, useState } from 'react'
import { SlidersHorizontal, X } from 'lucide-react'

import type { ViewerControlParts } from '@/components/components/ComponentViewer'
import { Button } from '@/components/ui/button'
import Help from '@/components/ui/help'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { SegmentedControl } from '@/components/ui/segmented-control'

const GLASS_BUTTON =
  'h-8 gap-1.5 rounded-full border border-[var(--ds-glass-border)] bg-[var(--ds-glass-bg)] px-3 ds-t-small text-[var(--ds-glass-text)] shadow-[var(--ds-glass-shadow)] backdrop-blur-sm hover:bg-[var(--ds-glass-hover)] hover:text-[var(--ds-glass-text)] aria-expanded:border-transparent aria-expanded:bg-[var(--ds-accent)] aria-expanded:text-[var(--ds-on-accent)] aria-expanded:hover:bg-[var(--ds-accent)] aria-expanded:hover:text-[var(--ds-on-accent)]'

function GlassGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="ds-t-caption rounded-full border border-[var(--ds-glass-border)] bg-[var(--ds-glass-bg)] px-2 py-1 font-medium text-[var(--ds-glass-text)] shadow-[var(--ds-glass-shadow)] backdrop-blur-sm" aria-hidden>{label}</span>
      {children}
    </div>
  )
}

export default function ComponentViewerControls({ parts }: { parts: ViewerControlParts }) {
  const [sideOpen, setSideOpen] = useState(false)
  const sideId = useId()
  const hasAnything = parts.mesh || parts.pointCloud || parts.orientation || parts.overlay

  if (!hasAnything) return null
  return (
    <>
      {/* from 640 px: pills on the canvas */}
      <div className="pointer-events-none absolute bottom-2 left-2 right-2 z-10 hidden flex-wrap items-center gap-2 sm:flex">
        {parts.mesh && (
          <div className="pointer-events-auto"><GlassGroup label="Mesh">
            <SegmentedControl onCanvas label="Mesh" value={parts.mesh.value} onValueChange={parts.mesh.onValueChange} options={parts.mesh.options} />
          </GlassGroup></div>
        )}
        {parts.pointCloud && (
          <div className="pointer-events-auto"><GlassGroup label="Point cloud">
            <SegmentedControl onCanvas label="Point cloud" value={parts.pointCloud.value} onValueChange={parts.pointCloud.onValueChange} options={parts.pointCloud.options} />
          </GlassGroup></div>
        )}
      </div>
      <div className="pointer-events-none absolute right-12 top-2 z-10 hidden items-center gap-2 sm:flex">
        {parts.orientation && (
          <div className="pointer-events-auto flex items-center gap-1">
            <SegmentedControl onCanvas label="Orientation" value={parts.orientation.value}
              onValueChange={parts.orientation.onValueChange} options={parts.orientation.options} />
            <span className="rounded-full border border-[var(--ds-glass-border)] bg-[var(--ds-glass-bg)] text-[var(--ds-glass-text)] shadow-[var(--ds-glass-shadow)] backdrop-blur-sm [&_button]:text-[var(--ds-glass-text)]">
              <Help label="Orientation" text={parts.orientation.help} />
            </span>
          </div>
        )}
        {parts.overlay && (
          <Button type="button" variant="ghost" className={`pointer-events-auto ${GLASS_BUTTON}`}
            aria-expanded={sideOpen} aria-controls={sideId} onClick={() => setSideOpen((value) => !value)}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden />Overlay
          </Button>
        )}
      </div>
      {parts.overlay && sideOpen && (
        <div id={sideId} role="region" aria-label="Overlay and display"
          className="absolute bottom-14 right-2 top-12 z-20 hidden w-72 flex-col overflow-hidden rounded-[var(--ds-r-card)] border border-[var(--ds-border)] bg-popover text-popover-foreground shadow-lg sm:flex">
          <div className="flex items-center justify-between border-b border-[var(--ds-border)] px-3 py-2">
            <p className="ds-t-small font-semibold">Overlay and display</p>
            <Button type="button" variant="ghost" size="icon-xs" className="h-7 w-7" aria-label="Close overlay panel"
              onClick={() => setSideOpen(false)}><X className="h-4 w-4" aria-hidden /></Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">{parts.overlay}</div>
        </div>
      )}

      {/* below 640 px: one View button and a bottom sheet */}
      <div className="absolute bottom-2 left-2 z-10 sm:hidden">
        <Sheet>
          <SheetTrigger asChild>
            <Button type="button" variant="ghost" className={`h-11 px-4 ${GLASS_BUTTON}`}>
              <SlidersHorizontal className="h-4 w-4" aria-hidden />View
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[85dvh] gap-0 overflow-y-auto rounded-t-2xl p-0">
            <SheetHeader className="border-b border-[var(--ds-border)] p-4">
              <SheetTitle className="ds-t-h2">View</SheetTitle>
              <SheetDescription className="ds-t-small">Detail, orientation and overlays of the viewer.</SheetDescription>
            </SheetHeader>
            <div className="space-y-4 p-4">
              {parts.mesh && (
                <div className="space-y-1.5"><p className="ds-t-small font-semibold">Mesh</p>
                  <SegmentedControl label="Mesh" value={parts.mesh.value} onValueChange={parts.mesh.onValueChange} options={parts.mesh.options} className="w-full" /></div>
              )}
              {parts.pointCloud && (
                <div className="space-y-1.5"><p className="ds-t-small font-semibold">Point cloud</p>
                  <SegmentedControl label="Point cloud" value={parts.pointCloud.value} onValueChange={parts.pointCloud.onValueChange} options={parts.pointCloud.options} className="w-full" /></div>
              )}
              {parts.orientation && (
                <div className="space-y-1.5"><p className="ds-t-small flex items-center gap-1 font-semibold">Orientation <Help label="Orientation" text={parts.orientation.help} /></p>
                  <SegmentedControl label="Orientation" value={parts.orientation.value} onValueChange={parts.orientation.onValueChange} options={parts.orientation.options} className="w-full" /></div>
              )}
              {parts.overlay && (
                <div className="space-y-1.5 border-t border-[var(--ds-border)] pt-4"><p className="ds-t-small font-semibold">Overlay and display</p>
                  {parts.overlay}</div>
              )}
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </>
  )
}
