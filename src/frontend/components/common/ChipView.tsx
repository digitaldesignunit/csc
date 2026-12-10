import { cn } from '@/lib/utils'
import type { Chip, ChipTone } from '@/lib/componentDetail'

export const CHIP_TONE: Record<ChipTone, string> = {
  neutral: 'border-border bg-muted text-foreground',
  // good and info are read-only information: the teal pill (decision 8.208)
  good: 'border-transparent bg-info text-info-foreground',
  info: 'border-transparent bg-info text-info-foreground',
  warn: 'border-transparent bg-warn text-warn-foreground',
  bad: 'border-transparent bg-bad text-bad-foreground',
}

/** A small status chip: the tone says how it matters, the title explains it. */
export default function ChipView({ chip, href, className }: { chip: Chip; href?: string; className?: string }) {
  const classes = cn('inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium', CHIP_TONE[chip.tone], className)
  return href ? (
    <a href={href} title={chip.title} className={cn(classes, 'hover:underline')}>{chip.label}</a>
  ) : (
    <span title={chip.title} className={classes}>{chip.label}</span>
  )
}
