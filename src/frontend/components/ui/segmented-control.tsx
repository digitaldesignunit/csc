'use client'

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'

/**
 * A segmented control (one choice of a few). The chosen segment has the accent
 * fill (pink in light, blue in dark) and a bold label; it has no underline. The
 * label is also the group's accessible name. `onCanvas` is the form that sits on
 * the 3D viewer canvas: a rounded pill that follows the light or dark theme.
 */
export function SegmentedControl({ label, value, onValueChange, options, onCanvas = false, className }: {
  label: string
  value: string
  onValueChange: (value: string) => void
  options: { value: string; label: string }[]
  onCanvas?: boolean
  className?: string
}) {
  return (
    <ToggleGroup type="single" variant="outline" size="sm" spacing={0} value={value} aria-label={label}
      onValueChange={(next) => { if (next) onValueChange(next) }}
      className={cn(
        'h-9 sm:h-8 max-w-full overflow-hidden rounded-[var(--ds-r-ctl)]',
        !onCanvas && 'w-full sm:w-auto',
        onCanvas && 'rounded-full border border-[var(--ds-glass-border)] bg-[var(--ds-glass-bg)] text-[var(--ds-glass-text)] shadow-[var(--ds-glass-shadow)] backdrop-blur-sm',
        className,
      )}>
      {options.map((option) => (
        <ToggleGroupItem key={option.value} value={option.value} aria-label={option.label}
          className={cn(
            'h-9 sm:h-8 min-w-0 flex-1 px-2 ds-t-small leading-none sm:flex-none sm:px-3',
            onCanvas
              ? 'rounded-none border-[var(--ds-glass-border)] bg-transparent text-[var(--ds-glass-text)] hover:bg-[var(--ds-glass-hover)] hover:text-[var(--ds-glass-text)] data-[state=on]:bg-[var(--ds-accent)] data-[state=on]:text-[var(--ds-on-accent)]'
              : 'bg-transparent',
          )}>
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
